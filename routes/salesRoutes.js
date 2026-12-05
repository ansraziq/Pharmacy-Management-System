import { Router } from 'express';
import {
  createSale,
  getSales,
  getSaleById,
} from '../controllers/salesController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = Router();

router.use(protect);
router.route('/').post(createSale).get(getSales);
router.get('/:id', getSaleById);

export default router;
