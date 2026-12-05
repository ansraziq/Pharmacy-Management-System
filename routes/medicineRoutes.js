import { Router } from 'express';
import {
  createMedicine,
  getMedicines,
  getMedicineById,
  updateMedicine,
  deleteMedicine,
} from '../controllers/medicineController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = Router();

router.use(protect);
router.route('/').post(createMedicine).get(getMedicines);
router.route('/:id').get(getMedicineById).put(updateMedicine).delete(deleteMedicine);

export default router;
