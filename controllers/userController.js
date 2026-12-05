import User from '../models/User.js';
import { AppError } from '../middleware/errorMiddleware.js';

const ALLOWED_ROLES = ['admin', 'pharmacist', 'staff', 'cashier'];
const ALLOWED_STATUSES = ['active', 'inactive'];

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const sanitizeUser = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  status: user.status,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

/**
 * GET /api/users
 * Lists all registered users (excluding password hashes) with optional search, role, and status filters.
 */
export const getUsers = async (req, res, next) => {
  try {
    const { search, role, status } = req.query;
    const filter = {};

    if (search && String(search).trim()) {
      const regex = new RegExp(escapeRegex(String(search).trim()), 'i');
      filter.$or = [{ name: regex }, { email: regex }];
    }

    if (role && ALLOWED_ROLES.includes(String(role).toLowerCase())) {
      filter.role = String(role).toLowerCase();
    }

    if (status && ALLOWED_STATUSES.includes(String(status).toLowerCase())) {
      filter.status = String(status).toLowerCase();
    }

    const users = await User.find(filter)
      .select('-password')
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      message: 'Users retrieved successfully',
      count: users.length,
      data: users.map(sanitizeUser),
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * GET /api/users/:id
 * Returns a single user without password hash.
 */
export const getUserById = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id).select('-password');
    if (!user) {
      throw new AppError('User not found.', 404);
    }

    return res.status(200).json({
      success: true,
      message: 'User retrieved successfully',
      data: sanitizeUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * POST /api/users
 * Creates a new user account (Admin only). Prevents duplicate emails and hashes password via User model.
 */
export const createUser = async (req, res, next) => {
  try {
    const { name, email, password, role = 'staff', status = 'active' } = req.body;

    if (!name || !String(name).trim()) {
      throw new AppError('Full name is required.', 400);
    }
    if (!email || !String(email).trim()) {
      throw new AppError('Email address is required.', 400);
    }
    if (!password || String(password).length < 6) {
      throw new AppError('Password is required and must be at least 6 characters long.', 400);
    }

    const normalizedRole = String(role).trim().toLowerCase();
    if (!ALLOWED_ROLES.includes(normalizedRole)) {
      throw new AppError(`Invalid role. Allowed roles: ${ALLOWED_ROLES.join(', ')}.`, 400);
    }

    const normalizedStatus = String(status).trim().toLowerCase();
    if (!ALLOWED_STATUSES.includes(normalizedStatus)) {
      throw new AppError('Status must be either "active" or "inactive".', 400);
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await User.exists({ email: normalizedEmail });
    if (existing) {
      throw new AppError(`A user with email "${normalizedEmail}" already exists.`, 409);
    }

    const user = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      password: String(password),
      role: normalizedRole,
      status: normalizedStatus,
    });

    return res.status(201).json({
      success: true,
      message: 'User created successfully',
      data: sanitizeUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * PUT /api/users/:id
 * Updates an existing user (Admin only). Password is updated and re-hashed only if provided.
 */
export const updateUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id).select('+password');
    if (!user) {
      throw new AppError('User not found.', 404);
    }

    const { name, email, password, role, status } = req.body;
    const isSelf = req.user && String(req.user._id) === String(user._id);

    if (name !== undefined) {
      if (!String(name).trim()) {
        throw new AppError('Full name cannot be empty.', 400);
      }
      user.name = String(name).trim();
    }

    if (email !== undefined) {
      const normalizedEmail = String(email).trim().toLowerCase();
      if (!normalizedEmail) {
        throw new AppError('Email address cannot be empty.', 400);
      }
      const duplicate = await User.exists({
        _id: { $ne: user._id },
        email: normalizedEmail,
      });
      if (duplicate) {
        throw new AppError(`Email "${normalizedEmail}" is already registered to another user.`, 409);
      }
      user.email = normalizedEmail;
    }

    if (role !== undefined) {
      const normalizedRole = String(role).trim().toLowerCase();
      if (!ALLOWED_ROLES.includes(normalizedRole)) {
        throw new AppError(`Invalid role. Allowed roles: ${ALLOWED_ROLES.join(', ')}.`, 400);
      }
      if (isSelf && normalizedRole !== 'admin') {
        throw new AppError('You cannot remove your own admin role while logged in.', 400);
      }
      user.role = normalizedRole;
    }

    if (status !== undefined) {
      const normalizedStatus = String(status).trim().toLowerCase();
      if (!ALLOWED_STATUSES.includes(normalizedStatus)) {
        throw new AppError('Status must be either "active" or "inactive".', 400);
      }
      if (isSelf && normalizedStatus !== 'active') {
        throw new AppError('You cannot deactivate your own account while logged in.', 400);
      }
      user.status = normalizedStatus;
    }

    if (password !== undefined && String(password).trim() !== '') {
      if (String(password).length < 6) {
        throw new AppError('Password must be at least 6 characters long.', 400);
      }
      user.password = String(password);
    }

    await user.save();

    return res.status(200).json({
      success: true,
      message: 'User updated successfully',
      data: sanitizeUser(user),
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * DELETE /api/users/:id
 * Deletes a user (Admin only). Prevents deleting own account or the last active admin.
 */
export const deleteUser = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id).select('-password');
    if (!user) {
      throw new AppError('User not found.', 404);
    }

    if (req.user && String(req.user._id) === String(user._id)) {
      throw new AppError('You cannot delete your own currently logged-in account.', 400);
    }

    if (user.role === 'admin' && user.status === 'active') {
      const activeAdminCount = await User.countDocuments({ role: 'admin', status: 'active' });
      if (activeAdminCount <= 1) {
        throw new AppError('Cannot delete the last active admin account.', 400);
      }
    }

    await user.deleteOne();

    return res.status(200).json({
      success: true,
      message: 'User deleted successfully',
      data: { id: user._id },
    });
  } catch (error) {
    return next(error);
  }
};
