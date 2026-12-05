import { Router } from 'express';
import {
  getStockBatches,
  getStockBatchById,
  addOpeningStock,
  getExpiringStockBatches,
} from '../controllers/stockBatchController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = Router();

router.use(protect);
router.get('/', getStockBatches);
router.post('/opening-stock', addOpeningStock);
router.get('/expiring', getExpiringStockBatches);
router.get('/:id', getStockBatchById);

export default router;
