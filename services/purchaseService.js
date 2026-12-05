import mongoose from 'mongoose';
import Purchase from '../models/Purchase.js';
import Supplier from '../models/Supplier.js';
import Medicine from '../models/Medicine.js';
import StockBatch from '../models/StockBatch.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { generateUniqueInvoiceNumber } from '../utils/generateInvoice.js';
import {
  calculateLineTotal,
  calculatePurchaseTotals,
  convertToBaseUnits,
  roundCurrency,
} from '../utils/calculateTotals.js';

/**
 * Validates and saves a multi-item purchase, generates a unique invoice number,
 * and creates corresponding StockBatch records automatically.
 *
 * @param {object} payload
 * @param {string|mongoose.Types.ObjectId} userId
 * @returns {Promise<object>}
 */
export const createPurchaseRecord = async (payload, userId) => {
  const {
    supplier: supplierId,
    invoiceNumber: providedInvoiceNumber,
    invoiceDate,
    items,
    paidAmount = 0,
    paymentMethod = 'cash',
    paymentDate,
    notes = '',
  } = payload;

  // 1. Validate supplier
  if (!supplierId || !mongoose.Types.ObjectId.isValid(supplierId)) {
    throw new AppError('A valid supplier ID is required.', 400);
  }

  const supplier = await Supplier.findById(supplierId);
  if (!supplier) {
    throw new AppError('Supplier not found.', 404);
  }
  if (supplier.status !== 'active') {
    throw new AppError('Cannot create a purchase for an inactive supplier.', 400);
  }

  // 2. Validate items array
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError('Purchase must include at least one medicine item.', 400);
  }

  const parsedInvoiceDate = invoiceDate ? new Date(invoiceDate) : new Date();
  if (Number.isNaN(parsedInvoiceDate.getTime())) {
    throw new AppError('Invalid invoiceDate provided.', 400);
  }

  // 3. Validate or generate unique invoice number
  let invoiceNumber;
  if (providedInvoiceNumber && String(providedInvoiceNumber).trim()) {
    invoiceNumber = String(providedInvoiceNumber).trim().toUpperCase();
    const existingInvoice = await Purchase.exists({ invoiceNumber });
    if (existingInvoice) {
      throw new AppError(`Purchase invoice number "${invoiceNumber}" already exists.`, 409);
    }
  } else {
    invoiceNumber = await generateUniqueInvoiceNumber(Purchase, 'PUR', parsedInvoiceDate);
  }

  // 4. Validate medicines and compute normalized line items on the backend
  const medicineIds = items.map((item) => item.medicine);
  for (const id of medicineIds) {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Each purchase item must reference a valid medicine ID.', 400);
    }
  }

  const medicines = await Medicine.find({ _id: { $in: medicineIds } });
  const medicineMap = new Map(medicines.map((med) => [String(med._id), med]));

  const normalizedItems = [];
  const now = new Date();

  for (let idx = 0; idx < items.length; idx += 1) {
    const raw = items[idx];
    const medicine = medicineMap.get(String(raw.medicine));

    if (!medicine) {
      throw new AppError(`Medicine not found for item #${idx + 1}.`, 404);
    }
    if (medicine.status !== 'active') {
      throw new AppError(`Medicine "${medicine.name}" is inactive and cannot be purchased.`, 400);
    }

    const purchaseQuantity = Number(raw.purchaseQuantity);
    if (!Number.isFinite(purchaseQuantity) || purchaseQuantity <= 0) {
      throw new AppError(`Invalid purchaseQuantity for "${medicine.name}".`, 400);
    }

    const conversionFactor = Number(raw.conversionFactor ?? 1);
    if (!Number.isFinite(conversionFactor) || conversionFactor < 1) {
      throw new AppError(`Invalid conversionFactor for "${medicine.name}".`, 400);
    }

    const baseQuantity = convertToBaseUnits(purchaseQuantity, conversionFactor);

    if (!raw.batchNumber || !String(raw.batchNumber).trim()) {
      throw new AppError(`Batch number is required for "${medicine.name}".`, 400);
    }

    const parsedExpiry = new Date(raw.expiryDate);
    if (Number.isNaN(parsedExpiry.getTime())) {
      throw new AppError(`Invalid expiryDate for "${medicine.name}".`, 400);
    }
    if (parsedExpiry <= now) {
      throw new AppError(`Expiry date for "${medicine.name}" must be in the future.`, 400);
    }

    const purchasePrice = roundCurrency(raw.purchasePrice);
    if (purchasePrice < 0) {
      throw new AppError(`Purchase price cannot be negative for "${medicine.name}".`, 400);
    }

    const unitPurchaseCost = roundCurrency(purchasePrice / conversionFactor);
    const salePrice = roundCurrency(
      raw.salePrice !== undefined ? raw.salePrice : medicine.salePrice
    );
    if (salePrice < 0) {
      throw new AppError(`Sale price cannot be negative for "${medicine.name}".`, 400);
    }

    const lineTotal = calculateLineTotal(purchaseQuantity, purchasePrice);

    normalizedItems.push({
      medicine: medicine._id,
      baseUnit: medicine.baseUnit,
      purchaseQuantity,
      purchaseUnit: String(raw.purchaseUnit || medicine.baseUnit).trim().toLowerCase(),
      conversionFactor,
      baseQuantity,
      batchNumber: String(raw.batchNumber).trim(),
      expiryDate: parsedExpiry,
      purchasePrice,
      unitPurchaseCost,
      salePrice,
      lineTotal,
      stockBatch: null,
    });
  }

  // 5. Calculate purchase totals on backend
  const totals = calculatePurchaseTotals(normalizedItems, paidAmount);

  // 6. Save purchase document
  const purchase = await Purchase.create({
    supplier: supplier._id,
    invoiceNumber,
    invoiceDate: parsedInvoiceDate,
    items: normalizedItems.map(({ baseUnit, ...itemFields }) => itemFields),
    totalAmount: totals.totalAmount,
    paidAmount: totals.paidAmount,
    remainingAmount: totals.remainingAmount,
    paymentStatus: totals.paymentStatus,
    paymentMethod,
    paymentDate: paymentDate ? new Date(paymentDate) : parsedInvoiceDate,
    notes: String(notes || '').trim(),
    createdBy: userId || null,
  });

  // 7. Create StockBatch records and link them back to purchase items
  const createdBatchIds = [];
  try {
    for (let idx = 0; idx < normalizedItems.length; idx += 1) {
      const item = normalizedItems[idx];
      const batch = await StockBatch.create({
        medicine: item.medicine,
        supplier: supplier._id,
        purchase: purchase._id,
        sourceType: 'purchase',
        batchNumber: item.batchNumber,
        expiryDate: item.expiryDate,
        purchasePrice: item.unitPurchaseCost,
        salePrice: item.salePrice,
        baseUnit: item.baseUnit,
        initialQuantity: item.baseQuantity,
        remainingQuantity: item.baseQuantity,
        status: 'active',
      });

      createdBatchIds.push(batch._id);
      purchase.items[idx].stockBatch = batch._id;
    }

    await purchase.save();
  } catch (error) {
    // Roll back created batches and purchase on partial failure
    if (createdBatchIds.length > 0) {
      await StockBatch.deleteMany({ _id: { $in: createdBatchIds } });
    }
    await Purchase.deleteOne({ _id: purchase._id });
    throw error;
  }

  return Purchase.findById(purchase._id)
    .populate('supplier', 'name contactPerson phone email')
    .populate('items.medicine', 'name genericName baseUnit barcode')
    .populate('items.stockBatch', 'batchNumber expiryDate remainingQuantity status')
    .populate('createdBy', 'name email');
};
