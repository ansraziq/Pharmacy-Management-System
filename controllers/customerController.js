import Customer from '../models/Customer.js';
import Sale from '../models/Sale.js';
import { AppError } from '../middleware/errorMiddleware.js';

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * POST /api/customers
 */
export const createCustomer = async (req, res, next) => {
  try {
    const { name, phone = '', email = '', address = '', status = 'active' } = req.body;

    if (!name || !String(name).trim()) {
      throw new AppError('Customer name is required.', 400);
    }

    const customer = await Customer.create({
      name: String(name).trim(),
      phone: String(phone || '').trim(),
      email: String(email || '').trim().toLowerCase(),
      address: String(address || '').trim(),
      status,
    });

    return res.status(201).json({
      success: true,
      message: 'Customer created successfully',
      data: customer,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/customers
 */
export const getCustomers = async (req, res, next) => {
  try {
    const { search, status } = req.query;
    const filter = {};

    if (search && String(search).trim()) {
      const regex = new RegExp(escapeRegex(String(search).trim()), 'i');
      filter.$or = [{ name: regex }, { phone: regex }, { email: regex }];
    }

    if (status && ['active', 'inactive'].includes(status)) {
      filter.status = status;
    }

    const customers = await Customer.find(filter).sort({ name: 1 });

    return res.status(200).json({
      success: true,
      message: 'Customers retrieved successfully',
      count: customers.length,
      data: customers,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/customers/:id
 */
export const getCustomerById = async (req, res, next) => {
  try {
    const customer = await Customer.findById(req.params.id);
    if (!customer) {
      throw new AppError('Customer not found.', 404);
    }

    return res.status(200).json({
      success: true,
      message: 'Customer retrieved successfully',
      data: customer,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * PUT /api/customers/:id
 */
export const updateCustomer = async (req, res, next) => {
  try {
    const customer = await Customer.findById(req.params.id);
    if (!customer) {
      throw new AppError('Customer not found.', 404);
    }

    const { name, phone, email, address, status } = req.body;

    if (name !== undefined) customer.name = String(name).trim();
    if (phone !== undefined) customer.phone = String(phone).trim();
    if (email !== undefined) customer.email = String(email).trim().toLowerCase();
    if (address !== undefined) customer.address = String(address).trim();
    if (status !== undefined) {
      if (!['active', 'inactive'].includes(status)) {
        throw new AppError('Status must be either "active" or "inactive".', 400);
      }
      customer.status = status;
    }

    await customer.save();

    return res.status(200).json({
      success: true,
      message: 'Customer updated successfully',
      data: customer,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * DELETE /api/customers/:id
 */
export const deleteCustomer = async (req, res, next) => {
  try {
    const customer = await Customer.findById(req.params.id);
    if (!customer) {
      throw new AppError('Customer not found.', 404);
    }

    const hasSales = await Sale.exists({ customer: customer._id });
    if (hasSales) {
      customer.status = 'inactive';
      await customer.save();
      return res.status(200).json({
        success: true,
        message: 'Customer deactivated because sales history exists',
        data: customer,
      });
    }

    await customer.deleteOne();

    return res.status(200).json({
      success: true,
      message: 'Customer deleted successfully',
      data: { id: customer._id },
    });
  } catch (error) {
    return next(error);
  }
};
