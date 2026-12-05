import Supplier from '../models/Supplier.js';
import Purchase from '../models/Purchase.js';
import { AppError } from '../middleware/errorMiddleware.js';

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * POST /api/suppliers
 */
export const createSupplier = async (req, res, next) => {
  try {
    const {
      name,
      contactPerson = '',
      phone,
      email = '',
      address = '',
      status = 'active',
    } = req.body;

    if (!name || !String(name).trim()) {
      throw new AppError('Supplier name is required.', 400);
    }
    if (!phone || !String(phone).trim()) {
      throw new AppError('Supplier phone number is required.', 400);
    }

    const supplier = await Supplier.create({
      name: String(name).trim(),
      contactPerson: String(contactPerson || '').trim(),
      phone: String(phone).trim(),
      email: String(email || '').trim().toLowerCase(),
      address: String(address || '').trim(),
      status,
    });

    return res.status(201).json({
      success: true,
      message: 'Supplier created successfully',
      data: supplier,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/suppliers
 */
export const getSuppliers = async (req, res, next) => {
  try {
    const { search, status } = req.query;
    const filter = {};

    if (search && String(search).trim()) {
      const regex = new RegExp(escapeRegex(String(search).trim()), 'i');
      filter.$or = [{ name: regex }, { contactPerson: regex }, { phone: regex }, { email: regex }];
    }

    if (status && ['active', 'inactive'].includes(status)) {
      filter.status = status;
    }

    const suppliers = await Supplier.find(filter).sort({ name: 1 });

    return res.status(200).json({
      success: true,
      message: 'Suppliers retrieved successfully',
      count: suppliers.length,
      data: suppliers,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/suppliers/:id
 */
export const getSupplierById = async (req, res, next) => {
  try {
    const supplier = await Supplier.findById(req.params.id);
    if (!supplier) {
      throw new AppError('Supplier not found.', 404);
    }

    return res.status(200).json({
      success: true,
      message: 'Supplier retrieved successfully',
      data: supplier,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * PUT /api/suppliers/:id
 */
export const updateSupplier = async (req, res, next) => {
  try {
    const supplier = await Supplier.findById(req.params.id);
    if (!supplier) {
      throw new AppError('Supplier not found.', 404);
    }

    const { name, contactPerson, phone, email, address, status } = req.body;

    if (name !== undefined) supplier.name = String(name).trim();
    if (contactPerson !== undefined) supplier.contactPerson = String(contactPerson).trim();
    if (phone !== undefined) supplier.phone = String(phone).trim();
    if (email !== undefined) supplier.email = String(email).trim().toLowerCase();
    if (address !== undefined) supplier.address = String(address).trim();
    if (status !== undefined) {
      if (!['active', 'inactive'].includes(status)) {
        throw new AppError('Status must be either "active" or "inactive".', 400);
      }
      supplier.status = status;
    }

    await supplier.save();

    return res.status(200).json({
      success: true,
      message: 'Supplier updated successfully',
      data: supplier,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * DELETE /api/suppliers/:id
 */
export const deleteSupplier = async (req, res, next) => {
  try {
    const supplier = await Supplier.findById(req.params.id);
    if (!supplier) {
      throw new AppError('Supplier not found.', 404);
    }

    const hasPurchases = await Purchase.exists({ supplier: supplier._id });
    if (hasPurchases) {
      supplier.status = 'inactive';
      await supplier.save();
      return res.status(200).json({
        success: true,
        message: 'Supplier deactivated because purchase records exist',
        data: supplier,
      });
    }

    await supplier.deleteOne();

    return res.status(200).json({
      success: true,
      message: 'Supplier deleted successfully',
      data: { id: supplier._id },
    });
  } catch (error) {
    return next(error);
  }
};
