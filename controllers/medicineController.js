import mongoose from 'mongoose';
import Medicine from '../models/Medicine.js';
import Category from '../models/Category.js';
import StockBatch from '../models/StockBatch.js';
import { AppError } from '../middleware/errorMiddleware.js';
import {
  getAvailableStockMap,
  getAvailableStockForMedicine,
} from '../services/inventoryService.js';

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * POST /api/medicines
 */
export const createMedicine = async (req, res, next) => {
  try {
    const {
      name,
      genericName,
      category,
      manufacturer = '',
      barcode,
      baseUnit = 'tablet',
      salePrice,
      reorderLevel = 10,
      shelfLocation = '',
      description = '',
      status = 'active',
    } = req.body;

    if (!name || !String(name).trim()) {
      throw new AppError('Medicine name is required.', 400);
    }
    if (!genericName || !String(genericName).trim()) {
      throw new AppError('Generic name is required.', 400);
    }
    if (!category || !mongoose.Types.ObjectId.isValid(category)) {
      throw new AppError('A valid category ID is required.', 400);
    }
    if (salePrice === undefined || Number(salePrice) < 0 || Number.isNaN(Number(salePrice))) {
      throw new AppError('A valid non-negative salePrice is required.', 400);
    }

    const categoryDoc = await Category.findById(category);
    if (!categoryDoc) {
      throw new AppError('Referenced category not found.', 404);
    }

    const cleanedBarcode = barcode && String(barcode).trim() ? String(barcode).trim() : undefined;
    if (cleanedBarcode) {
      const existingBarcode = await Medicine.exists({ barcode: cleanedBarcode });
      if (existingBarcode) {
        throw new AppError(`Barcode "${cleanedBarcode}" is already assigned to another medicine.`, 409);
      }
    }

    const medicine = await Medicine.create({
      name: String(name).trim(),
      genericName: String(genericName).trim(),
      category: categoryDoc._id,
      manufacturer: String(manufacturer || '').trim(),
      barcode: cleanedBarcode,
      baseUnit: String(baseUnit).trim().toLowerCase(),
      salePrice: Number(salePrice),
      reorderLevel: Number(reorderLevel ?? 10),
      shelfLocation: String(shelfLocation || '').trim(),
      description: String(description || '').trim(),
      status,
    });

    await medicine.populate('category', 'name status');

    return res.status(201).json({
      success: true,
      message: 'Medicine created successfully',
      data: {
        ...medicine.toObject(),
        availableStock: 0,
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/medicines
 * Supports ?search=, ?barcode=, ?category=, ?status=
 * Calculates live availableStock from StockBatch records.
 */
export const getMedicines = async (req, res, next) => {
  try {
    const { search, barcode, category, status } = req.query;
    const filter = {};

    if (search && String(search).trim()) {
      const regex = new RegExp(escapeRegex(String(search).trim()), 'i');
      filter.$or = [
        { name: regex },
        { genericName: regex },
        { manufacturer: regex },
        { barcode: regex },
      ];
    }

    if (barcode && String(barcode).trim()) {
      filter.barcode = String(barcode).trim();
    }

    if (category) {
      if (!mongoose.Types.ObjectId.isValid(category)) {
        throw new AppError('Invalid category ID filter.', 400);
      }
      filter.category = category;
    }

    if (status && ['active', 'inactive'].includes(status)) {
      filter.status = status;
    }

    const medicines = await Medicine.find(filter)
      .populate('category', 'name status')
      .sort({ name: 1 })
      .lean();

    const stockMap = await getAvailableStockMap(medicines.map((m) => m._id));

    const enriched = medicines.map((med) => {
      const availableStock = stockMap.get(String(med._id)) || 0;
      return {
        ...med,
        availableStock,
        isLowStock: availableStock <= med.reorderLevel,
      };
    });

    return res.status(200).json({
      success: true,
      message: 'Medicines retrieved successfully',
      count: enriched.length,
      data: enriched,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/medicines/:id
 */
export const getMedicineById = async (req, res, next) => {
  try {
    const medicine = await Medicine.findById(req.params.id)
      .populate('category', 'name status')
      .lean();

    if (!medicine) {
      throw new AppError('Medicine not found.', 404);
    }

    const [availableStock, activeBatches] = await Promise.all([
      getAvailableStockForMedicine(medicine._id),
      StockBatch.find({
        medicine: medicine._id,
        status: 'active',
        remainingQuantity: { $gt: 0 },
        expiryDate: { $gt: new Date() },
      })
        .select('batchNumber expiryDate remainingQuantity purchasePrice salePrice sourceType')
        .sort({ expiryDate: 1 })
        .lean(),
    ]);

    return res.status(200).json({
      success: true,
      message: 'Medicine retrieved successfully',
      data: {
        ...medicine,
        availableStock,
        isLowStock: availableStock <= medicine.reorderLevel,
        activeBatches,
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * PUT /api/medicines/:id
 */
export const updateMedicine = async (req, res, next) => {
  try {
    const medicine = await Medicine.findById(req.params.id);
    if (!medicine) {
      throw new AppError('Medicine not found.', 404);
    }

    const {
      name,
      genericName,
      category,
      manufacturer,
      barcode,
      baseUnit,
      salePrice,
      reorderLevel,
      shelfLocation,
      description,
      status,
    } = req.body;

    if (category !== undefined) {
      if (!mongoose.Types.ObjectId.isValid(category)) {
        throw new AppError('Invalid category ID.', 400);
      }
      const categoryExists = await Category.exists({ _id: category });
      if (!categoryExists) {
        throw new AppError('Referenced category not found.', 404);
      }
      medicine.category = category;
    }

    if (barcode !== undefined) {
      const cleanedBarcode = barcode && String(barcode).trim() ? String(barcode).trim() : undefined;
      if (cleanedBarcode) {
        const duplicate = await Medicine.exists({
          _id: { $ne: medicine._id },
          barcode: cleanedBarcode,
        });
        if (duplicate) {
          throw new AppError(`Barcode "${cleanedBarcode}" is already in use.`, 409);
        }
      }
      medicine.barcode = cleanedBarcode;
    }

    if (name !== undefined) medicine.name = String(name).trim();
    if (genericName !== undefined) medicine.genericName = String(genericName).trim();
    if (manufacturer !== undefined) medicine.manufacturer = String(manufacturer).trim();
    if (baseUnit !== undefined) medicine.baseUnit = String(baseUnit).trim().toLowerCase();
    if (salePrice !== undefined) {
      if (Number(salePrice) < 0 || Number.isNaN(Number(salePrice))) {
        throw new AppError('Sale price must be a non-negative number.', 400);
      }
      medicine.salePrice = Number(salePrice);
    }
    if (reorderLevel !== undefined) {
      if (Number(reorderLevel) < 0 || Number.isNaN(Number(reorderLevel))) {
        throw new AppError('Reorder level must be a non-negative number.', 400);
      }
      medicine.reorderLevel = Number(reorderLevel);
    }
    if (shelfLocation !== undefined) medicine.shelfLocation = String(shelfLocation).trim();
    if (description !== undefined) medicine.description = String(description).trim();
    if (status !== undefined) {
      if (!['active', 'inactive'].includes(status)) {
        throw new AppError('Status must be either "active" or "inactive".', 400);
      }
      medicine.status = status;
    }

    await medicine.save();
    await medicine.populate('category', 'name status');
    const availableStock = await getAvailableStockForMedicine(medicine._id);

    return res.status(200).json({
      success: true,
      message: 'Medicine updated successfully',
      data: {
        ...medicine.toObject(),
        availableStock,
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * DELETE /api/medicines/:id
 * Soft-deactivates the medicine if stock batches exist; hard-deletes otherwise.
 */
export const deleteMedicine = async (req, res, next) => {
  try {
    const medicine = await Medicine.findById(req.params.id);
    if (!medicine) {
      throw new AppError('Medicine not found.', 404);
    }

    const hasBatches = await StockBatch.exists({ medicine: medicine._id });
    if (hasBatches) {
      medicine.status = 'inactive';
      await medicine.save();
      return res.status(200).json({
        success: true,
        message: 'Medicine deactivated because stock history exists',
        data: medicine,
      });
    }

    await medicine.deleteOne();
    return res.status(200).json({
      success: true,
      message: 'Medicine deleted successfully',
      data: { id: medicine._id },
    });
  } catch (error) {
    return next(error);
  }
};
