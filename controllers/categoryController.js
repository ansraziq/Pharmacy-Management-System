import Category from '../models/Category.js';
import Medicine from '../models/Medicine.js';
import { AppError } from '../middleware/errorMiddleware.js';

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * POST /api/categories
 */
export const createCategory = async (req, res, next) => {
  try {
    const { name, description = '', status = 'active' } = req.body;

    if (!name || !String(name).trim()) {
      throw new AppError('Category name is required.', 400);
    }

    const trimmedName = String(name).trim();
    const duplicate = await Category.findOne({
      name: { $regex: new RegExp(`^${escapeRegex(trimmedName)}$`, 'i') },
    });

    if (duplicate) {
      throw new AppError(`Category "${trimmedName}" already exists.`, 409);
    }

    const category = await Category.create({
      name: trimmedName,
      description: String(description || '').trim(),
      status,
    });

    return res.status(201).json({
      success: true,
      message: 'Category created successfully',
      data: category,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/categories
 */
export const getCategories = async (req, res, next) => {
  try {
    const { search, status } = req.query;
    const filter = {};

    if (search && String(search).trim()) {
      const regex = new RegExp(escapeRegex(String(search).trim()), 'i');
      filter.$or = [{ name: regex }, { description: regex }];
    }

    if (status && ['active', 'inactive'].includes(status)) {
      filter.status = status;
    }

    const categories = await Category.find(filter).sort({ name: 1 });

    return res.status(200).json({
      success: true,
      message: 'Categories retrieved successfully',
      count: categories.length,
      data: categories,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/categories/:id
 */
export const getCategoryById = async (req, res, next) => {
  try {
    const category = await Category.findById(req.params.id);
    if (!category) {
      throw new AppError('Category not found.', 404);
    }

    return res.status(200).json({
      success: true,
      message: 'Category retrieved successfully',
      data: category,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * PUT /api/categories/:id
 */
export const updateCategory = async (req, res, next) => {
  try {
    const category = await Category.findById(req.params.id);
    if (!category) {
      throw new AppError('Category not found.', 404);
    }

    const { name, description, status } = req.body;

    if (name !== undefined) {
      const trimmedName = String(name).trim();
      if (!trimmedName) {
        throw new AppError('Category name cannot be empty.', 400);
      }
      const duplicate = await Category.findOne({
        _id: { $ne: category._id },
        name: { $regex: new RegExp(`^${escapeRegex(trimmedName)}$`, 'i') },
      });
      if (duplicate) {
        throw new AppError(`Category "${trimmedName}" already exists.`, 409);
      }
      category.name = trimmedName;
    }

    if (description !== undefined) {
      category.description = String(description).trim();
    }

    if (status !== undefined) {
      if (!['active', 'inactive'].includes(status)) {
        throw new AppError('Status must be either "active" or "inactive".', 400);
      }
      category.status = status;
    }

    await category.save();

    return res.status(200).json({
      success: true,
      message: 'Category updated successfully',
      data: category,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * DELETE /api/categories/:id
 * Prevents deleting categories that are still linked to medicines.
 */
export const deleteCategory = async (req, res, next) => {
  try {
    const category = await Category.findById(req.params.id);
    if (!category) {
      throw new AppError('Category not found.', 404);
    }

    const linkedMedicineCount = await Medicine.countDocuments({ category: category._id });
    if (linkedMedicineCount > 0) {
      throw new AppError(
        `Cannot delete category "${category.name}" because ${linkedMedicineCount} medicine(s) are associated with it.`,
        409
      );
    }

    await category.deleteOne();

    return res.status(200).json({
      success: true,
      message: 'Category deleted successfully',
      data: { id: category._id },
    });
  } catch (error) {
    return next(error);
  }
};
