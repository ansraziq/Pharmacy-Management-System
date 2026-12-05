/**
 * Rounds a number to 2 decimal places for monetary precision.
 * @param {number} value
 * @returns {number}
 */
export const roundCurrency = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw new Error('Invalid numeric value provided for currency calculation.');
  }
  return Math.round((num + Number.EPSILON) * 100) / 100;
};

/**
 * Converts a quantity in a purchase or sale unit into base inventory units.
 * @param {number} quantity
 * @param {number} conversionFactor
 * @returns {number}
 */
export const convertToBaseUnits = (quantity, conversionFactor = 1) => {
  const qty = Number(quantity);
  const factor = Number(conversionFactor);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Quantity must be a positive number.');
  }
  if (!Number.isFinite(factor) || factor <= 0) {
    throw new Error('Conversion factor must be a positive number.');
  }
  return Math.round(qty * factor);
};

/**
 * Calculates line total for a single item (quantity * unitPrice).
 * @param {number} quantity
 * @param {number} unitPrice
 * @returns {number}
 */
export const calculateLineTotal = (quantity, unitPrice) => {
  const qty = Number(quantity);
  const price = Number(unitPrice);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Item quantity must be greater than zero.');
  }
  if (!Number.isFinite(price) || price < 0) {
    throw new Error('Item unit price cannot be negative.');
  }
  return roundCurrency(qty * price);
};

/**
 * Calculates total, paid, remaining amount, and payment status for a purchase.
 * @param {Array<{ lineTotal: number }>} items
 * @param {number} paidAmount
 * @returns {{ totalAmount: number, paidAmount: number, remainingAmount: number, paymentStatus: string }}
 */
export const calculatePurchaseTotals = (items, paidAmount = 0) => {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Purchase must contain at least one item.');
  }

  const totalAmount = roundCurrency(
    items.reduce((sum, item) => sum + Number(item.lineTotal || 0), 0)
  );
  const paid = roundCurrency(paidAmount);

  if (paid < 0) {
    throw new Error('Paid amount cannot be negative.');
  }
  if (paid > totalAmount) {
    throw new Error('Paid amount cannot exceed total purchase amount.');
  }

  const remainingAmount = roundCurrency(totalAmount - paid);
  let paymentStatus = 'unpaid';
  if (remainingAmount === 0 && totalAmount > 0) {
    paymentStatus = 'paid';
  } else if (paid > 0 && remainingAmount > 0) {
    paymentStatus = 'partial';
  }

  return {
    totalAmount,
    paidAmount: paid,
    remainingAmount,
    paymentStatus,
  };
};

/**
 * Calculates subtotal, discount, grand total, paid, due amount, and payment status for a sale.
 * @param {Array<{ lineTotal: number }>} items
 * @param {number} discountAmount
 * @param {number} paidAmount
 * @returns {{ subtotal: number, discount: number, grandTotal: number, paidAmount: number, dueAmount: number, changeAmount: number, paymentStatus: string }}
 */
export const calculateSaleTotals = (items, discountAmount = 0, paidAmount = 0) => {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Sale must contain at least one item.');
  }

  const subtotal = roundCurrency(
    items.reduce((sum, item) => sum + Number(item.lineTotal || 0), 0)
  );
  const discount = roundCurrency(discountAmount);

  if (discount < 0) {
    throw new Error('Discount cannot be negative.');
  }
  if (discount > subtotal) {
    throw new Error('Discount cannot exceed subtotal.');
  }

  const grandTotal = roundCurrency(subtotal - discount);
  const rawPaid = roundCurrency(paidAmount);

  if (rawPaid < 0) {
    throw new Error('Paid amount cannot be negative.');
  }

  const effectivePaid = rawPaid > grandTotal ? grandTotal : rawPaid;
  const changeAmount = rawPaid > grandTotal ? roundCurrency(rawPaid - grandTotal) : 0;
  const dueAmount = roundCurrency(grandTotal - effectivePaid);

  let paymentStatus = 'unpaid';
  if (dueAmount === 0) {
    paymentStatus = 'paid';
  } else if (effectivePaid > 0 && dueAmount > 0) {
    paymentStatus = 'partial';
  }

  return {
    subtotal,
    discount,
    grandTotal,
    paidAmount: effectivePaid,
    dueAmount,
    changeAmount,
    paymentStatus,
  };
};
