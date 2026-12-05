import { Router } from 'express';
import {
  createPurchase,
  getPurchases,
  getPurchaseById,
} from '../controllers/purchaseController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = Router();

router.use(protect);
router.route('/').post(createPurchase).get(getPurchases);
router.get('/:id', getPurchaseById);

export default router;
