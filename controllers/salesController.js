import mongoose from 'mongoose';
import Sale from '../models/Sale.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { createSaleRecord } from '../services/salesService.js';

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * POST /api/sales
 */
export const createSale = async (req, res, next) => {
  try {
    const sale = await createSaleRecord(req.body, req.user?._id);

    return res.status(201).json({
      success: true,
      message: 'Sale completed successfully',
      data: sale,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/sales
 * Supports ?customer=, ?invoiceNumber=, ?paymentStatus=, ?startDate=, ?endDate=
 */
export const getSales = async (req, res, next) => {
  try {
    const { customer, invoiceNumber, paymentStatus, startDate, endDate } = req.query;
    const filter = {};

    if (customer) {
      if (!mongoose.Types.ObjectId.isValid(customer)) {
        throw new AppError('Invalid customer ID filter.', 400);
      }
      filter.customer = customer;
    }

    if (invoiceNumber && String(invoiceNumber).trim()) {
      filter.invoiceNumber = new RegExp(escapeRegex(String(invoiceNumber).trim()), 'i');
    }

    if (paymentStatus && ['paid', 'partial', 'unpaid'].includes(paymentStatus)) {
      filter.paymentStatus = paymentStatus;
    }

    if (startDate || endDate) {
      filter.saleDate = {};
      if (startDate) {
        const start = new Date(startDate);
        if (Number.isNaN(start.getTime())) throw new AppError('Invalid startDate.', 400);
        filter.saleDate.$gte = start;
      }
      if (endDate) {
        const end = new Date(endDate);
        if (Number.isNaN(end.getTime())) throw new AppError('Invalid endDate.', 400);
        end.setHours(23, 59, 59, 999);
        filter.saleDate.$lte = end;
      }
    }

    const sales = await Sale.find(filter)
      .populate('customer', 'name phone')
      .populate('soldBy', 'name email')
      .sort({ saleDate: -1, createdAt: -1 });

    return res.status(200).json({
      success: true,
      message: 'Sales retrieved successfully',
      count: sales.length,
      data: sales,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/sales/:id
 */
export const getSaleById = async (req, res, next) => {
  try {
    const sale = await Sale.findById(req.params.id)
      .populate('customer', 'name phone email address')
      .populate('items.medicine', 'name genericName baseUnit barcode')
      .populate('soldBy', 'name email');

    if (!sale) {
      throw new AppError('Sale record not found.', 404);
    }

    return res.status(200).json({
      success: true,
      message: 'Sale retrieved successfully',
      data: sale,
    });
  } catch (error) {
    return next(error);
  }
};
