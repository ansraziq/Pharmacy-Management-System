import Sale from '../models/Sale.js';
import Purchase from '../models/Purchase.js';
import Medicine from '../models/Medicine.js';
import StockBatch from '../models/StockBatch.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { getAvailableStockMap, getExpiringBatches } from '../services/inventoryService.js';
import { roundCurrency } from '../utils/calculateTotals.js';

const buildDateRangeFilter = (startDate, endDate) => {
  if (!startDate && !endDate) return null;
  const range = {};
  if (startDate) {
    const start = new Date(startDate);
    if (Number.isNaN(start.getTime())) throw new AppError('Invalid startDate parameter.', 400);
    range.$gte = start;
  }
  if (endDate) {
    const end = new Date(endDate);
    if (Number.isNaN(end.getTime())) throw new AppError('Invalid endDate parameter.', 400);
    end.setHours(23, 59, 59, 999);
    range.$lte = end;
  }
  return range;
};

/**
 * GET /api/reports/sales
 * Supports ?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 */
export const getSalesReport = async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;
    const filter = {};
    const dateRange = buildDateRangeFilter(startDate, endDate);
    if (dateRange) {
      filter.saleDate = dateRange;
    }

    const sales = await Sale.find(filter)
      .populate('customer', 'name phone')
      .populate('soldBy', 'name email')
      .sort({ saleDate: -1 })
      .lean();

    const summary = sales.reduce(
      (acc, sale) => {
        acc.totalSalesCount += 1;
        acc.totalSubtotal += Number(sale.subtotal || 0);
        acc.totalDiscount += Number(sale.discount || 0);
        acc.totalRevenue += Number(sale.grandTotal || 0);
        acc.totalPaid += Number(sale.paidAmount || 0);
        acc.totalDue += Number(sale.dueAmount || 0);
        return acc;
      },
      {
        totalSalesCount: 0,
        totalSubtotal: 0,
        totalDiscount: 0,
        totalRevenue: 0,
        totalPaid: 0,
        totalDue: 0,
      }
    );

    return res.status(200).json({
      success: true,
      message: 'Sales report generated successfully',
      data: {
        filters: { startDate: startDate || null, endDate: endDate || null },
        summary: {
          totalSalesCount: summary.totalSalesCount,
          totalSubtotal: roundCurrency(summary.totalSubtotal),
          totalDiscount: roundCurrency(summary.totalDiscount),
          totalRevenue: roundCurrency(summary.totalRevenue),
          totalPaid: roundCurrency(summary.totalPaid),
          totalDue: roundCurrency(summary.totalDue),
        },
        sales,
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/reports/purchases
 * Supports ?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 */
export const getPurchasesReport = async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;
    const filter = {};
    const dateRange = buildDateRangeFilter(startDate, endDate);
    if (dateRange) {
      filter.invoiceDate = dateRange;
    }

    const purchases = await Purchase.find(filter)
      .populate('supplier', 'name contactPerson phone')
      .populate('createdBy', 'name email')
      .sort({ invoiceDate: -1 })
      .lean();

    const summary = purchases.reduce(
      (acc, purchase) => {
        acc.totalPurchasesCount += 1;
        acc.totalAmount += Number(purchase.totalAmount || 0);
        acc.totalPaid += Number(purchase.paidAmount || 0);
        acc.totalRemaining += Number(purchase.remainingAmount || 0);
        return acc;
      },
      {
        totalPurchasesCount: 0,
        totalAmount: 0,
        totalPaid: 0,
        totalRemaining: 0,
      }
    );

    return res.status(200).json({
      success: true,
      message: 'Purchase report generated successfully',
      data: {
        filters: { startDate: startDate || null, endDate: endDate || null },
        summary: {
          totalPurchasesCount: summary.totalPurchasesCount,
          totalAmount: roundCurrency(summary.totalAmount),
          totalPaid: roundCurrency(summary.totalPaid),
          totalRemaining: roundCurrency(summary.totalRemaining),
        },
        purchases,
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/reports/stock
 * Supports ?expiringDays=30
 * Returns stock levels by medicine, low-stock items, expired batches, and expiring batches.
 */
export const getStockReport = async (req, res, next) => {
  try {
    const expiringDays = Math.max(1, Number(req.query.expiringDays) || 30);
    const now = new Date();

    const [medicines, expiringBatches, expiredBatches, stockValuationAgg] = await Promise.all([
      Medicine.find({ status: 'active' })
        .populate('category', 'name')
        .sort({ name: 1 })
        .lean(),
      getExpiringBatches({ days: expiringDays, includeExpired: false }),
      StockBatch.find({
        remainingQuantity: { $gt: 0 },
        expiryDate: { $lte: now },
      })
        .populate('medicine', 'name genericName baseUnit barcode')
        .populate('supplier', 'name phone')
        .sort({ expiryDate: 1 })
        .lean(),
      StockBatch.aggregate([
        {
          $match: {
            status: 'active',
            remainingQuantity: { $gt: 0 },
            expiryDate: { $gt: now },
          },
        },
        {
          $group: {
            _id: null,
            totalUnits: { $sum: '$remainingQuantity' },
            totalCostValue: {
              $sum: { $multiply: ['$remainingQuantity', '$purchasePrice'] },
            },
            totalRetailValue: {
              $sum: { $multiply: ['$remainingQuantity', '$salePrice'] },
            },
          },
        },
      ]),
    ]);

    const stockMap = await getAvailableStockMap(medicines.map((m) => m._id));

    const medicineStockList = medicines.map((med) => {
      const availableStock = stockMap.get(String(med._id)) || 0;
      return {
        id: med._id,
        name: med.name,
        genericName: med.genericName,
        category: med.category?.name || '',
        baseUnit: med.baseUnit,
        salePrice: med.salePrice,
        reorderLevel: med.reorderLevel,
        availableStock,
        isLowStock: availableStock <= med.reorderLevel,
      };
    });

    const lowStockMedicines = medicineStockList.filter((m) => m.isLowStock);
    const valuation = stockValuationAgg[0] || {
      totalUnits: 0,
      totalCostValue: 0,
      totalRetailValue: 0,
    };

    return res.status(200).json({
      success: true,
      message: 'Stock report generated successfully',
      data: {
        summary: {
          totalActiveMedicines: medicineStockList.length,
          totalAvailableUnits: valuation.totalUnits,
          totalCostValue: roundCurrency(valuation.totalCostValue),
          totalRetailValue: roundCurrency(valuation.totalRetailValue),
          lowStockCount: lowStockMedicines.length,
          expiringBatchesCount: expiringBatches.length,
          expiredBatchesCount: expiredBatches.length,
          expiringWithinDays: expiringDays,
        },
        lowStockMedicines,
        expiringBatches,
        expiredBatches,
        medicines: medicineStockList,
      },
    });
  } catch (error) {
    return next(error);
  }
};
