import { AppError } from '../middleware/errorMiddleware.js';

/**
 * Pure FEFO (First Expiry, First Out) batch selection algorithm.
 * Excludes expired, inactive, or depleted batches and allocates earliest-expiring batches first.
 *
 * @param {Array<{ _id?: any, batchNumber: string, expiryDate: Date|string, remainingQuantity: number, status?: string, purchasePrice?: number, salePrice?: number, createdAt?: Date|string }>} batches
 * @param {number} requestedQuantity
 * @param {Date} referenceDate
 * @returns {{ allocations: Array<{ batch: object, quantityDeducted: number }>, totalAvailable: number }}
 */
export const selectFefoBatches = (batches, requestedQuantity, referenceDate = new Date()) => {
  const qtyNeeded = Number(requestedQuantity);
  if (!Number.isFinite(qtyNeeded) || qtyNeeded <= 0) {
    throw new AppError('Requested quantity must be greater than zero.', 400);
  }

  const nowMs = referenceDate.getTime();

  const eligibleBatches = (batches || [])
    .filter((batch) => {
      const expiryMs = new Date(batch.expiryDate).getTime();
      const isNotExpired = Number.isFinite(expiryMs) && expiryMs > nowMs;
      const isActive = !batch.status || batch.status === 'active';
      const hasStock = Number(batch.remainingQuantity) > 0;
      return isNotExpired && isActive && hasStock;
    })
    .sort((a, b) => {
      const expDiff = new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime();
      if (expDiff !== 0) return expDiff;
      const createdA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const createdB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return createdA - createdB;
    });

  const totalAvailable = eligibleBatches.reduce(
    (sum, batch) => sum + Number(batch.remainingQuantity),
    0
  );

  if (totalAvailable < qtyNeeded) {
    throw new AppError(
      `Insufficient non-expired stock. Requested: ${qtyNeeded}, Available: ${totalAvailable}.`,
      400
    );
  }

  let remainingToAllocate = qtyNeeded;
  const allocations = [];

  for (const batch of eligibleBatches) {
    if (remainingToAllocate <= 0) break;
    const deduct = Math.min(Number(batch.remainingQuantity), remainingToAllocate);
    allocations.push({
      batch,
      quantityDeducted: deduct,
    });
    remainingToAllocate -= deduct;
  }

  return { allocations, totalAvailable };
};

export default selectFefoBatches;
