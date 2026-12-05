import Medicine from '../models/Medicine.js';
import Category from '../models/Category.js';
import Supplier from '../models/Supplier.js';
import Sale from '../models/Sale.js';
import Purchase from '../models/Purchase.js';
import StockBatch from '../models/StockBatch.js';
import { getAvailableStockMap, getExpiringBatches } from '../services/inventoryService.js';
import { roundCurrency } from '../utils/calculateTotals.js';

/**
 * GET /api/dashboard/summary
 * Aggregates real-time pharmacy statistics directly from MongoDB collections.
 */
export const getDashboardSummary = async (req, res, next) => {
  try {
    const expiringDays = Math.max(1, Number(req.query.expiringDays) || 30);
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    const [
      totalMedicines,
      totalCategories,
      totalSuppliers,
      todaysSalesAgg,
      totalStockAgg,
      expiredStockAgg,
      activeMedicines,
      expiringBatches,
      recentSales,
      recentPurchases,
    ] = await Promise.all([
      Medicine.countDocuments({ status: 'active' }),
      Category.countDocuments({ status: 'active' }),
      Supplier.countDocuments({ status: 'active' }),
      Sale.aggregate([
        {
          $match: {
            saleDate: { $gte: startOfToday, $lte: endOfToday },
          },
        },
        {
          $group: {
            _id: null,
            count: { $sum: 1 },
            totalAmount: { $sum: '$grandTotal' },
            totalPaid: { $sum: '$paidAmount' },
            totalDue: { $sum: '$dueAmount' },
          },
        },
      ]),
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
            totalQuantity: { $sum: '$remainingQuantity' },
          },
        },
      ]),
      StockBatch.aggregate([
        {
          $match: {
            remainingQuantity: { $gt: 0 },
            expiryDate: { $lte: now },
          },
        },
        {
          $group: {
            _id: null,
            expiredBatchesCount: { $sum: 1 },
            expiredUnits: { $sum: '$remainingQuantity' },
          },
        },
      ]),
      Medicine.find({ status: 'active' })
        .select('name genericName baseUnit reorderLevel salePrice barcode')
        .populate('category', 'name')
        .lean(),
      getExpiringBatches({ days: expiringDays, includeExpired: false }),
      Sale.find({})
        .select('invoiceNumber customerName saleDate grandTotal paidAmount dueAmount paymentStatus paymentMethod')
        .sort({ saleDate: -1, createdAt: -1 })
        .limit(5)
        .lean(),
      Purchase.find({})
        .select('invoiceNumber invoiceDate totalAmount paidAmount remainingAmount paymentStatus supplier')
        .populate('supplier', 'name')
        .sort({ invoiceDate: -1, createdAt: -1 })
        .limit(5)
        .lean(),
    ]);

    const stockMap = await getAvailableStockMap(activeMedicines.map((m) => m._id));

    const lowStockMedicines = activeMedicines
      .map((med) => {
        const availableStock = stockMap.get(String(med._id)) || 0;
        return {
          ...med,
          availableStock,
        };
      })
      .filter((med) => med.availableStock <= med.reorderLevel)
      .sort((a, b) => a.availableStock - b.availableStock);

    const salesToday = todaysSalesAgg[0] || {
      count: 0,
      totalAmount: 0,
      totalPaid: 0,
      totalDue: 0,
    };

    const totalStockQuantity = totalStockAgg[0]?.totalQuantity || 0;
    const expiredStats = expiredStockAgg[0] || {
      expiredBatchesCount: 0,
      expiredUnits: 0,
    };

    return res.status(200).json({
      success: true,
      message: 'Dashboard summary retrieved successfully',
      data: {
        totalMedicines,
        totalCategories,
        totalSuppliers,
        todaysSales: {
          count: salesToday.count,
          totalAmount: roundCurrency(salesToday.totalAmount),
          totalPaid: roundCurrency(salesToday.totalPaid),
          totalDue: roundCurrency(salesToday.totalDue),
        },
        totalStockQuantity,
        lowStockCount: lowStockMedicines.length,
        lowStockMedicines,
        expiredBatchesCount: expiredStats.expiredBatchesCount,
        expiredStockUnits: expiredStats.expiredUnits,
        expiringBatchesCount: expiringBatches.length,
        expiringWithinDays: expiringDays,
        expiringBatches,
        recentSales,
        recentPurchases,
      },
    });
  } catch (error) {
    return next(error);
  }
};
