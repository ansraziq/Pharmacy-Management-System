import mongoose from 'mongoose';
import Sale from '../models/Sale.js';
import Medicine from '../models/Medicine.js';
import Customer from '../models/Customer.js';
import StockBatch from '../models/StockBatch.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { generateUniqueInvoiceNumber } from '../utils/generateInvoice.js';
import {
  calculateLineTotal,
  calculateSaleTotals,
  convertToBaseUnits,
  roundCurrency,
} from '../utils/calculateTotals.js';
import { selectFefoBatches } from './inventoryService.js';

/**
 * Creates a pharmacy POS sale using FEFO (First Expiry, First Out) batch allocation,
 * backend-authoritative pricing and totals, and atomic non-negative stock deductions.
 *
 * @param {object} payload
 * @param {string|mongoose.Types.ObjectId} userId
 * @returns {Promise<object>}
 */
export const createSaleRecord = async (payload, userId) => {
  const {
    customer: customerId,
    customerName,
    items,
    discount = 0,
    paidAmount,
    paymentMethod = 'cash',
    saleDate,
    notes = '',
  } = payload;

  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError('Sale must contain at least one medicine item.', 400);
  }

  // 1. Resolve customer or walk-in customer
  let resolvedCustomerId = null;
  let resolvedCustomerName = customerName ? String(customerName).trim() : 'Walk-in Customer';
  let isWalkIn = true;

  if (customerId) {
    if (!mongoose.Types.ObjectId.isValid(customerId)) {
      throw new AppError('Invalid customer ID.', 400);
    }
    const customer = await Customer.findById(customerId);
    if (!customer) {
      throw new AppError('Customer not found.', 404);
    }
    resolvedCustomerId = customer._id;
    resolvedCustomerName = customer.name;
    isWalkIn = false;
  }

  const parsedSaleDate = saleDate ? new Date(saleDate) : new Date();
  if (Number.isNaN(parsedSaleDate.getTime())) {
    throw new AppError('Invalid saleDate provided.', 400);
  }

  // 2. Resolve each cart item by medicine ID or barcode and consolidate duplicates
  const consolidatedMap = new Map();

  for (let idx = 0; idx < items.length; idx += 1) {
    const raw = items[idx];
    let medicine = null;

    if (raw.medicine) {
      if (!mongoose.Types.ObjectId.isValid(raw.medicine)) {
        throw new AppError(`Invalid medicine ID at item #${idx + 1}.`, 400);
      }
      medicine = await Medicine.findById(raw.medicine);
    } else if (raw.barcode && String(raw.barcode).trim()) {
      medicine = await Medicine.findOne({ barcode: String(raw.barcode).trim() });
    } else {
      throw new AppError(`Item #${idx + 1} must provide either medicine ID or barcode.`, 400);
    }

    if (!medicine) {
      throw new AppError(`Medicine not found at item #${idx + 1}.`, 404);
    }
    if (medicine.status !== 'active') {
      throw new AppError(`Medicine "${medicine.name}" is inactive and cannot be sold.`, 400);
    }

    const baseQty = convertToBaseUnits(raw.quantity, raw.conversionFactor ?? 1);
    const key = String(medicine._id);

    if (consolidatedMap.has(key)) {
      consolidatedMap.get(key).quantity += baseQty;
    } else {
      consolidatedMap.set(key, {
        medicine,
        quantity: baseQty,
      });
    }
  }

  // 3. Select FEFO eligible batches for every medicine and calculate backend totals
  const now = new Date();
  const saleItems = [];
  const plannedDeductions = [];

  for (const { medicine, quantity } of consolidatedMap.values()) {
    const candidateBatches = await StockBatch.find({
      medicine: medicine._id,
      status: 'active',
      remainingQuantity: { $gt: 0 },
      expiryDate: { $gt: now },
    }).sort({ expiryDate: 1, createdAt: 1 });

    const { allocations } = selectFefoBatches(candidateBatches, quantity, now);

    // Backend-authoritative pricing: use batch salePrice (falling back to medicine.salePrice)
    let itemLineTotal = 0;
    const batchAllocations = [];

    for (const { batch, quantityDeducted } of allocations) {
      const unitPrice = roundCurrency(
        batch.salePrice !== undefined ? batch.salePrice : medicine.salePrice
      );
      const allocTotal = calculateLineTotal(quantityDeducted, unitPrice);
      itemLineTotal = roundCurrency(itemLineTotal + allocTotal);

      batchAllocations.push({
        stockBatch: batch._id,
        batchNumber: batch.batchNumber,
        expiryDate: batch.expiryDate,
        quantityDeducted,
        unitCost: roundCurrency(batch.purchasePrice),
        unitPrice,
      });

      plannedDeductions.push({
        batchId: batch._id,
        quantityDeducted,
      });
    }

    const effectiveUnitPrice = roundCurrency(itemLineTotal / quantity);

    saleItems.push({
      medicine: medicine._id,
      medicineName: medicine.name,
      barcode: medicine.barcode || '',
      quantity,
      unitPrice: effectiveUnitPrice,
      lineTotal: itemLineTotal,
      batchAllocations,
    });
  }

  // 4. Calculate financial totals on backend (never trust frontend totals)
  const subtotalPreview = roundCurrency(
    saleItems.reduce((sum, item) => sum + item.lineTotal, 0)
  );
  const grandTotalPreview = roundCurrency(subtotalPreview - roundCurrency(discount));
  const resolvedPaidAmount =
    paidAmount !== undefined && paidAmount !== null ? Number(paidAmount) : grandTotalPreview;

  const totals = calculateSaleTotals(saleItems, discount, resolvedPaidAmount);

  // 5. Atomically deduct batch quantities (guarded against negative stock)
  const appliedDeductions = [];
  try {
    for (const deduction of plannedDeductions) {
      const updatedBatch = await StockBatch.findOneAndUpdate(
        {
          _id: deduction.batchId,
          status: 'active',
          remainingQuantity: { $gte: deduction.quantityDeducted },
          expiryDate: { $gt: now },
        },
        {
          $inc: { remainingQuantity: -deduction.quantityDeducted },
        },
        { new: true }
      );

      if (!updatedBatch) {
        throw new AppError(
          'Stock changed concurrently or became insufficient. Please retry the sale.',
          409
        );
      }

      appliedDeductions.push(deduction);

      if (updatedBatch.remainingQuantity === 0) {
        updatedBatch.status = 'depleted';
        await updatedBatch.save();
      }
    }

    // 6. Generate unique invoice number and persist sale record
    const invoiceNumber = await generateUniqueInvoiceNumber(Sale, 'SAL', parsedSaleDate);

    const sale = await Sale.create({
      invoiceNumber,
      saleDate: parsedSaleDate,
      customer: resolvedCustomerId,
      customerName: resolvedCustomerName,
      isWalkIn,
      items: saleItems,
      subtotal: totals.subtotal,
      discount: totals.discount,
      grandTotal: totals.grandTotal,
      paidAmount: totals.paidAmount,
      dueAmount: totals.dueAmount,
      changeAmount: totals.changeAmount,
      paymentMethod,
      paymentStatus: totals.paymentStatus,
      notes: String(notes || '').trim(),
      soldBy: userId || null,
    });

    return Sale.findById(sale._id)
      .populate('customer', 'name phone email')
      .populate('items.medicine', 'name genericName baseUnit barcode')
      .populate('soldBy', 'name email');
  } catch (error) {
    // Roll back any applied stock deductions if saving the sale or a later batch fails
    for (const deduction of appliedDeductions) {
      await StockBatch.updateOne(
        { _id: deduction.batchId },
        {
          $inc: { remainingQuantity: deduction.quantityDeducted },
          $set: { status: 'active' },
        }
      );
    }
    throw error;
  }
};
