import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { AppError } from '../middleware/errorMiddleware.js';

const signToken = (user) => {
  if (!process.env.JWT_SECRET) {
    throw new AppError('Server configuration error: JWT_SECRET is not set.', 500);
  }
  return jwt.sign(
    { id: user._id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '1d' }
  );
};

/**
 * POST /api/auth/setup-admin
 * Creates the initial admin account. Blocked once an admin already exists.
 */
export const setupAdmin = async (req, res, next) => {
  try {
    const existingAdmin = await User.exists({ role: 'admin' });
    if (existingAdmin) {
      throw new AppError(
        'Initial admin account is already configured. Unrestricted admin registration is disabled.',
        403
      );
    }

    const { name, email, password } = req.body;
    if (!name || !email || !password) {
      throw new AppError('Name, email, and password are required.', 400);
    }

    if (String(password).length < 6) {
      throw new AppError('Password must be at least 6 characters long.', 400);
    }

    const admin = await User.create({
      name: String(name).trim(),
      email: String(email).trim().toLowerCase(),
      password: String(password),
      role: 'admin',
      status: 'active',
    });

    const token = signToken(admin);

    return res.status(201).json({
      success: true,
      message: 'Initial admin account created successfully',
      data: {
        token,
        user: {
          id: admin._id,
          name: admin.name,
          email: admin.email,
          role: admin.role,
          status: admin.status,
        },
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * POST /api/auth/login
 * Authenticates an existing user and returns a signed JWT token.
 */
export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      throw new AppError('Email and password are required.', 400);
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select('+password');

    if (!user) {
      throw new AppError('Invalid email or password.', 401);
    }

    if (user.status !== 'active') {
      throw new AppError('This user account is inactive.', 403);
    }

    const isMatch = await user.comparePassword(String(password));
    if (!isMatch) {
      throw new AppError('Invalid email or password.', 401);
    }

    const token = signToken(user);

    return res.status(200).json({
      success: true,
      message: 'Login successful',
      data: {
        token,
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          status: user.status,
        },
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/auth/me
 * Returns the authenticated user's profile.
 */
export const getMe = async (req, res, next) => {
  try {
    return res.status(200).json({
      success: true,
      message: 'Authenticated user retrieved successfully',
      data: {
        id: req.user._id,
        name: req.user.name,
        email: req.user.email,
        role: req.user.role,
        status: req.user.status,
        createdAt: req.user.createdAt,
      },
    });
  } catch (error) {
    return next(error);
  }
};
