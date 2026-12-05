import mongoose from 'mongoose';
import StockBatch from '../models/StockBatch.js';
import Medicine from '../models/Medicine.js';
import { AppError } from '../middleware/errorMiddleware.js';
import {
  createOpeningStockBatch,
  getExpiringBatches,
} from '../services/inventoryService.js';

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * GET /api/stock-batches
 * Supports ?search=, ?medicine=, ?status=, ?sourceType=, ?inStockOnly=true
 */
export const getStockBatches = async (req, res, next) => {
  try {
    const { search, medicine, status, sourceType, inStockOnly } = req.query;
    const filter = {};

    if (medicine) {
      if (!mongoose.Types.ObjectId.isValid(medicine)) {
        throw new AppError('Invalid medicine ID filter.', 400);
      }
      filter.medicine = medicine;
    }

    if (status && ['active', 'depleted', 'expired', 'inactive'].includes(status)) {
      filter.status = status;
    }

    if (sourceType && ['purchase', 'opening_stock'].includes(sourceType)) {
      filter.sourceType = sourceType;
    }

    if (inStockOnly === 'true') {
      filter.remainingQuantity = { $gt: 0 };
    }

    if (search && String(search).trim()) {
      const regex = new RegExp(escapeRegex(String(search).trim()), 'i');
      const matchedMedicines = await Medicine.find({
        $or: [{ name: regex }, { genericName: regex }, { barcode: regex }],
      }).select('_id');

      const medIds = matchedMedicines.map((m) => m._id);
      filter.$or = [{ batchNumber: regex }, { medicine: { $in: medIds } }];
    }

    const batches = await StockBatch.find(filter)
      .populate('medicine', 'name genericName baseUnit barcode')
      .populate('supplier', 'name phone')
      .populate('purchase', 'invoiceNumber invoiceDate')
      .sort({ expiryDate: 1 });

    return res.status(200).json({
      success: true,
      message: 'Stock batches retrieved successfully',
      count: batches.length,
      data: batches,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/stock-batches/:id
 */
export const getStockBatchById = async (req, res, next) => {
  try {
    const batch = await StockBatch.findById(req.params.id)
      .populate('medicine', 'name genericName baseUnit barcode reorderLevel')
      .populate('supplier', 'name contactPerson phone')
      .populate('purchase', 'invoiceNumber invoiceDate totalAmount');

    if (!batch) {
      throw new AppError('Stock batch not found.', 404);
    }

    return res.status(200).json({
      success: true,
      message: 'Stock batch retrieved successfully',
      data: batch,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * POST /api/stock-batches/opening-stock
 * Adds opening stock directly as a StockBatch without creating a Purchase invoice or supplier payable.
 */
export const addOpeningStock = async (req, res, next) => {
  try {
    const batch = await createOpeningStockBatch(req.body);

    return res.status(201).json({
      success: true,
      message: 'Opening stock batch created successfully',
      data: batch,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/stock-batches/expiring
 * Supports ?days=30&includeExpired=false
 */
export const getExpiringStockBatches = async (req, res, next) => {
  try {
    const days = Math.max(1, Number(req.query.days) || 30);
    const includeExpired = req.query.includeExpired === 'true';

    const batches = await getExpiringBatches({ days, includeExpired });

    return res.status(200).json({
      success: true,
      message: `Expiring stock batches within ${days} day(s) retrieved successfully`,
      count: batches.length,
      data: batches,
    });
  } catch (error) {
    return next(error);
  }
};
