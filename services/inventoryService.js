import mongoose from 'mongoose';
import Medicine from '../models/Medicine.js';
import Supplier from '../models/Supplier.js';
import StockBatch from '../models/StockBatch.js';
import StockAdjustment from '../models/StockAdjustment.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { convertToBaseUnits, roundCurrency } from '../utils/calculateTotals.js';
import { selectFefoBatches } from '../utils/fefoSelector.js';

export { selectFefoBatches };

/**
 * Calculates available non-expired stock grouped by medicine ID from StockBatch records.
 * @param {Array<string|mongoose.Types.ObjectId>} medicineIds
 * @returns {Promise<Map<string, number>>}
 */
export const getAvailableStockMap = async (medicineIds = []) => {
  const now = new Date();
  const matchStage = {
    status: 'active',
    remainingQuantity: { $gt: 0 },
    expiryDate: { $gt: now },
  };

  if (Array.isArray(medicineIds) && medicineIds.length > 0) {
    matchStage.medicine = {
      $in: medicineIds.map((id) => new mongoose.Types.ObjectId(id)),
    };
  }

  const rows = await StockBatch.aggregate([
    { $match: matchStage },
    {
      $group: {
        _id: '$medicine',
        availableStock: { $sum: '$remainingQuantity' },
      },
    },
  ]);

  const stockMap = new Map();
  for (const row of rows) {
    stockMap.set(String(row._id), row.availableStock);
  }
  return stockMap;
};

/**
 * Gets available non-expired stock for a single medicine.
 * @param {string|mongoose.Types.ObjectId} medicineId
 * @returns {Promise<number>}
 */
export const getAvailableStockForMedicine = async (medicineId) => {
  const map = await getAvailableStockMap([medicineId]);
  return map.get(String(medicineId)) || 0;
};

/**
 * Creates an opening stock batch without creating a Purchase invoice or supplier payable.
 * @param {object} payload
 * @returns {Promise<object>}
 */
export const createOpeningStockBatch = async (payload) => {
  const {
    medicine: medicineId,
    supplier: supplierId,
    batchNumber,
    expiryDate,
    purchasePrice,
    salePrice,
    quantity,
    conversionFactor = 1,
  } = payload;

  if (!medicineId || !mongoose.Types.ObjectId.isValid(medicineId)) {
    throw new AppError('A valid medicine ID is required.', 400);
  }

  const medicine = await Medicine.findById(medicineId);
  if (!medicine) {
    throw new AppError('Medicine not found.', 404);
  }

  if (supplierId) {
    if (!mongoose.Types.ObjectId.isValid(supplierId)) {
      throw new AppError('Invalid supplier ID.', 400);
    }
    const supplier = await Supplier.findById(supplierId);
    if (!supplier) {
      throw new AppError('Supplier not found.', 404);
    }
  }

  if (!batchNumber || !String(batchNumber).trim()) {
    throw new AppError('Batch number is required.', 400);
  }

  const parsedExpiry = new Date(expiryDate);
  if (Number.isNaN(parsedExpiry.getTime())) {
    throw new AppError('A valid expiry date is required.', 400);
  }
  if (parsedExpiry <= new Date()) {
    throw new AppError('Expiry date must be in the future for opening stock.', 400);
  }

  const baseQuantity = convertToBaseUnits(quantity, conversionFactor);
  const unitPurchasePrice = roundCurrency(
    Number(purchasePrice ?? 0) / Number(conversionFactor || 1)
  );
  const unitSalePrice = roundCurrency(
    salePrice !== undefined ? Number(salePrice) : Number(medicine.salePrice)
  );

  if (unitPurchasePrice < 0 || unitSalePrice < 0) {
    throw new AppError('Purchase price and sale price cannot be negative.', 400);
  }

  const batch = await StockBatch.create({
    medicine: medicine._id,
    supplier: supplierId || null,
    purchase: null, // Opening stock NEVER creates a purchase invoice
    sourceType: 'opening_stock',
    batchNumber: String(batchNumber).trim(),
    expiryDate: parsedExpiry,
    purchasePrice: unitPurchasePrice,
    salePrice: unitSalePrice,
    baseUnit: medicine.baseUnit,
    initialQuantity: baseQuantity,
    remainingQuantity: baseQuantity,
    status: 'active',
  });

  return batch.populate([
    { path: 'medicine', select: 'name genericName baseUnit barcode' },
    { path: 'supplier', select: 'name phone' },
  ]);
};

/**
 * Increases or decreases stock on a specific batch while preventing negative inventory.
 * @param {object} payload
 * @param {string|mongoose.Types.ObjectId} userId
 * @returns {Promise<{ adjustment: object, batch: object }>}
 */
export const adjustBatchStock = async (payload, userId) => {
  const {
    medicine: medicineId,
    stockBatch: stockBatchId,
    adjustmentType,
    quantity,
    reason,
    adjustmentDate,
  } = payload;

  if (!medicineId || !mongoose.Types.ObjectId.isValid(medicineId)) {
    throw new AppError('A valid medicine ID is required.', 400);
  }
  if (!stockBatchId || !mongoose.Types.ObjectId.isValid(stockBatchId)) {
    throw new AppError('A valid stockBatch ID is required.', 400);
  }
  if (!['increase', 'decrease'].includes(adjustmentType)) {
    throw new AppError('adjustmentType must be either "increase" or "decrease".', 400);
  }

  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty <= 0) {
    throw new AppError('Adjustment quantity must be a positive integer in base units.', 400);
  }

  if (!reason || String(reason).trim().length < 3) {
    throw new AppError('Adjustment reason is required (minimum 3 characters).', 400);
  }

  const batch = await StockBatch.findById(stockBatchId);
  if (!batch) {
    throw new AppError('Stock batch not found.', 404);
  }

  if (String(batch.medicine) !== String(medicineId)) {
    throw new AppError('Selected stock batch does not belong to the specified medicine.', 400);
  }

  const previousQuantity = batch.remainingQuantity;
  let newQuantity;

  if (adjustmentType === 'decrease') {
    if (previousQuantity < qty) {
      throw new AppError(
        `Cannot decrease stock by ${qty}. Current batch remaining quantity is ${previousQuantity}. Negative inventory is not allowed.`,
        400
      );
    }
    newQuantity = previousQuantity - qty;
  } else {
    newQuantity = previousQuantity + qty;
  }

  batch.remainingQuantity = newQuantity;
  if (newQuantity === 0) {
    batch.status = 'depleted';
  } else if (batch.expiryDate <= new Date()) {
    batch.status = 'expired';
  } else {
    batch.status = 'active';
  }

  await batch.save();

  const adjustment = await StockAdjustment.create({
    medicine: medicineId,
    stockBatch: stockBatchId,
    adjustmentType,
    quantity: qty,
    previousQuantity,
    newQuantity,
    reason: String(reason).trim(),
    adjustmentDate: adjustmentDate ? new Date(adjustmentDate) : new Date(),
    adjustedBy: userId || null,
  });

  const populatedAdjustment = await StockAdjustment.findById(adjustment._id)
    .populate('medicine', 'name genericName baseUnit')
    .populate('stockBatch', 'batchNumber expiryDate remainingQuantity status')
    .populate('adjustedBy', 'name email');

  return {
    adjustment: populatedAdjustment,
    batch,
  };
};

/**
 * Retrieves batches expiring within a threshold window (and optionally already expired).
 * @param {{ days?: number, includeExpired?: boolean }} options
 */
export const getExpiringBatches = async ({ days = 30, includeExpired = false } = {}) => {
  const numericDays = Math.max(1, Number(days) || 30);
  const now = new Date();
  const thresholdDate = new Date(now.getTime() + numericDays * 24 * 60 * 60 * 1000);

  const filter = {
    remainingQuantity: { $gt: 0 },
    expiryDate: includeExpired
      ? { $lte: thresholdDate }
      : { $gt: now, $lte: thresholdDate },
  };

  return StockBatch.find(filter)
    .populate('medicine', 'name genericName baseUnit barcode')
    .populate('supplier', 'name phone')
    .sort({ expiryDate: 1 });
};
