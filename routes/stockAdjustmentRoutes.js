import { Router } from 'express';
import {
  createStockAdjustment,
  getStockAdjustments,
} from '../controllers/stockAdjustmentController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = Router();

router.use(protect);
router.route('/').post(createStockAdjustment).get(getStockAdjustments);

export default router;
