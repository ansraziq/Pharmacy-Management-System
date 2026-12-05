import { Router } from 'express';
import {
  createSupplier,
  getSuppliers,
  getSupplierById,
  updateSupplier,
  deleteSupplier,
} from '../controllers/supplierController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = Router();

router.use(protect);
router.route('/').post(createSupplier).get(getSuppliers);
router.route('/:id').get(getSupplierById).put(updateSupplier).delete(deleteSupplier);

export default router;
