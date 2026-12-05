import mongoose from 'mongoose';
import Purchase from '../models/Purchase.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { createPurchaseRecord } from '../services/purchaseService.js';

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * POST /api/purchases
 */
export const createPurchase = async (req, res, next) => {
  try {
    const purchase = await createPurchaseRecord(req.body, req.user?._id);

    return res.status(201).json({
      success: true,
      message: 'Purchase recorded and stock batches created successfully',
      data: purchase,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/purchases
 * Supports ?supplier=, ?invoiceNumber=, ?paymentStatus=, ?startDate=, ?endDate=
 */
export const getPurchases = async (req, res, next) => {
  try {
    const { supplier, invoiceNumber, paymentStatus, startDate, endDate } = req.query;
    const filter = {};

    if (supplier) {
      if (!mongoose.Types.ObjectId.isValid(supplier)) {
        throw new AppError('Invalid supplier ID filter.', 400);
      }
      filter.supplier = supplier;
    }

    if (invoiceNumber && String(invoiceNumber).trim()) {
      filter.invoiceNumber = new RegExp(escapeRegex(String(invoiceNumber).trim()), 'i');
    }

    if (paymentStatus && ['paid', 'partial', 'unpaid'].includes(paymentStatus)) {
      filter.paymentStatus = paymentStatus;
    }

    if (startDate || endDate) {
      filter.invoiceDate = {};
      if (startDate) {
        const start = new Date(startDate);
        if (Number.isNaN(start.getTime())) throw new AppError('Invalid startDate.', 400);
        filter.invoiceDate.$gte = start;
      }
      if (endDate) {
        const end = new Date(endDate);
        if (Number.isNaN(end.getTime())) throw new AppError('Invalid endDate.', 400);
        end.setHours(23, 59, 59, 999);
        filter.invoiceDate.$lte = end;
      }
    }

    const purchases = await Purchase.find(filter)
      .populate('supplier', 'name contactPerson phone')
      .populate('items.medicine', 'name genericName baseUnit')
      .populate('createdBy', 'name email')
      .sort({ invoiceDate: -1, createdAt: -1 });

    return res.status(200).json({
      success: true,
      message: 'Purchases retrieved successfully',
      count: purchases.length,
      data: purchases,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/purchases/:id
 */
export const getPurchaseById = async (req, res, next) => {
  try {
    const purchase = await Purchase.findById(req.params.id)
      .populate('supplier', 'name contactPerson phone email address')
      .populate('items.medicine', 'name genericName baseUnit barcode')
      .populate('items.stockBatch', 'batchNumber expiryDate remainingQuantity status')
      .populate('createdBy', 'name email');

    if (!purchase) {
      throw new AppError('Purchase record not found.', 404);
    }

    return res.status(200).json({
      success: true,
      message: 'Purchase retrieved successfully',
      data: purchase,
    });
  } catch (error) {
    return next(error);
  }
};
