import { Router } from 'express';
import {
  getSalesReport,
  getPurchasesReport,
  getStockReport,
} from '../controllers/reportController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = Router();

router.use(protect);
router.get('/sales', getSalesReport);
router.get('/purchases', getPurchasesReport);
router.get('/stock', getStockReport);

export default router;
