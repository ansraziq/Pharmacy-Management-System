import mongoose from 'mongoose';
import StockAdjustment from '../models/StockAdjustment.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { adjustBatchStock } from '../services/inventoryService.js';

/**
 * POST /api/stock-adjustments
 */
export const createStockAdjustment = async (req, res, next) => {
  try {
    const { adjustment } = await adjustBatchStock(req.body, req.user?._id);

    return res.status(201).json({
      success: true,
      message: 'Stock adjustment recorded successfully',
      data: adjustment,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/stock-adjustments
 * Supports ?medicine=, ?stockBatch=, ?adjustmentType=, ?startDate=, ?endDate=
 */
export const getStockAdjustments = async (req, res, next) => {
  try {
    const { medicine, stockBatch, adjustmentType, startDate, endDate } = req.query;
    const filter = {};

    if (medicine) {
      if (!mongoose.Types.ObjectId.isValid(medicine)) {
        throw new AppError('Invalid medicine ID filter.', 400);
      }
      filter.medicine = medicine;
    }

    if (stockBatch) {
      if (!mongoose.Types.ObjectId.isValid(stockBatch)) {
        throw new AppError('Invalid stockBatch ID filter.', 400);
      }
      filter.stockBatch = stockBatch;
    }

    if (adjustmentType && ['increase', 'decrease'].includes(adjustmentType)) {
      filter.adjustmentType = adjustmentType;
    }

    if (startDate || endDate) {
      filter.adjustmentDate = {};
      if (startDate) {
        const start = new Date(startDate);
        if (Number.isNaN(start.getTime())) throw new AppError('Invalid startDate.', 400);
        filter.adjustmentDate.$gte = start;
      }
      if (endDate) {
        const end = new Date(endDate);
        if (Number.isNaN(end.getTime())) throw new AppError('Invalid endDate.', 400);
        end.setHours(23, 59, 59, 999);
        filter.adjustmentDate.$lte = end;
      }
    }

    const adjustments = await StockAdjustment.find(filter)
      .populate('medicine', 'name genericName baseUnit')
      .populate('stockBatch', 'batchNumber expiryDate remainingQuantity status')
      .populate('adjustedBy', 'name email')
      .sort({ adjustmentDate: -1, createdAt: -1 });

    return res.status(200).json({
      success: true,
      message: 'Stock adjustments retrieved successfully',
      count: adjustments.length,
      data: adjustments,
    });
  } catch (error) {
    return next(error);
  }
};
