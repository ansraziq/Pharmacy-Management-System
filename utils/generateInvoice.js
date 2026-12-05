import crypto from 'crypto';

/**
 * Formats a Date object as YYYYMMDD in UTC.
 * @param {Date} date
 * @returns {string}
 */
export const formatDateStamp = (date = new Date()) => {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}${month}${day}`;
};

/**
 * Generates a unique-looking invoice number such as PUR-20261129-A1B2C3 or SAL-20261129-9F4E2D.
 * @param {string} prefix - e.g. 'PUR' or 'SAL'
 * @param {Date} date
 * @returns {string}
 */
export const generateInvoiceNumber = (prefix = 'INV', date = new Date()) => {
  const cleanPrefix = String(prefix).trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'INV';
  const dateStamp = formatDateStamp(date);
  const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${cleanPrefix}-${dateStamp}-${randomSuffix}`;
};

/**
 * Generates an invoice number verified not to collide with existing documents in a Mongoose model.
 * @param {import('mongoose').Model} Model
 * @param {string} prefix
 * @param {Date} date
 * @returns {Promise<string>}
 */
export const generateUniqueInvoiceNumber = async (Model, prefix = 'INV', date = new Date()) => {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const candidate = generateInvoiceNumber(prefix, date);
    const existing = await Model.exists({ invoiceNumber: candidate });
    if (!existing) {
      return candidate;
    }
  }
  const fallback = `${String(prefix).toUpperCase()}-${Date.now()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  return fallback;
};

export default generateInvoiceNumber;
