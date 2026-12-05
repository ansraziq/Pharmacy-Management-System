import Setting from '../models/Setting.js';
import { AppError } from '../middleware/errorMiddleware.js';

/**
 * GET /api/settings
 * Returns the pharmacy settings document, initializing defaults if not yet saved.
 */
export const getSettings = async (req, res, next) => {
  try {
    let settings = await Setting.findOne({ key: 'default' });
    if (!settings) {
      settings = await Setting.create({ key: 'default' });
    }

    return res.status(200).json({
      success: true,
      message: 'Pharmacy settings retrieved successfully',
      data: settings,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * PUT /api/settings
 * Updates pharmacy settings in MongoDB.
 */
export const updateSettings = async (req, res, next) => {
  try {
    const {
      pharmacyName,
      phone,
      address,
      email,
      currency,
      invoiceFooter,
    } = req.body;

    if (pharmacyName !== undefined && !String(pharmacyName).trim()) {
      throw new AppError('Pharmacy name cannot be empty.', 400);
    }

    let settings = await Setting.findOne({ key: 'default' });
    if (!settings) {
      settings = new Setting({ key: 'default' });
    }

    if (pharmacyName !== undefined) settings.pharmacyName = String(pharmacyName).trim();
    if (phone !== undefined) settings.phone = String(phone).trim();
    if (address !== undefined) settings.address = String(address).trim();
    if (email !== undefined) settings.email = String(email).trim().toLowerCase();
    if (currency !== undefined) settings.currency = String(currency).trim().toUpperCase() || 'PKR';
    if (invoiceFooter !== undefined) settings.invoiceFooter = String(invoiceFooter).trim();
    settings.updatedBy = req.user?._id || null;

    await settings.save();

    return res.status(200).json({
      success: true,
      message: 'Pharmacy settings updated successfully',
      data: settings,
    });
  } catch (error) {
    return next(error);
  }
};
