import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { setupAdmin, login, getMe } from '../controllers/authController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = Router();

// Strict rate limiting on authentication endpoints to mitigate brute-force attacks
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many login attempts from this IP. Please try again after 15 minutes.',
  },
});

router.post('/setup-admin', loginLimiter, setupAdmin);
router.post('/login', loginLimiter, login);
router.get('/me', protect, getMe);

export default router;
