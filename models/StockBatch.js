import mongoose from 'mongoose';

const stockBatchSchema = new mongoose.Schema(
  {
    medicine: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Medicine',
      required: [true, 'Medicine is required'],
    },
    supplier: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Supplier',
      default: null,
    },
    purchase: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Purchase',
      default: null,
    },
    sourceType: {
      type: String,
      enum: ['purchase', 'opening_stock'],
      default: 'purchase',
    },
    batchNumber: {
      type: String,
      required: [true, 'Batch number is required'],
      trim: true,
    },
    expiryDate: {
      type: Date,
      required: [true, 'Expiry date is required'],
    },
    purchasePrice: {
      type: Number,
      required: [true, 'Purchase price per base unit is required'],
      min: [0, 'Purchase price cannot be negative'],
    },
    salePrice: {
      type: Number,
      required: [true, 'Sale price per base unit is required'],
      min: [0, 'Sale price cannot be negative'],
    },
    baseUnit: {
      type: String,
      required: [true, 'Base unit is required'],
      trim: true,
      lowercase: true,
    },
    initialQuantity: {
      type: Number,
      required: [true, 'Initial quantity is required'],
      min: [1, 'Initial quantity must be at least 1'],
    },
    remainingQuantity: {
      type: Number,
      required: [true, 'Remaining quantity is required'],
      min: [0, 'Remaining quantity cannot be negative'],
    },
    status: {
      type: String,
      enum: ['active', 'depleted', 'expired', 'inactive'],
      default: 'active',
    },
  },
  {
    timestamps: true,
  }
);

// Optimized index for FEFO queries (medicine + earliest expiry + positive stock)
stockBatchSchema.index({ medicine: 1, expiryDate: 1, remainingQuantity: 1 });
stockBatchSchema.index({ batchNumber: 1 });
stockBatchSchema.index({ expiryDate: 1, status: 1 });

const StockBatch = mongoose.model('StockBatch', stockBatchSchema);

export default StockBatch;
