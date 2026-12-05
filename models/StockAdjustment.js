import mongoose from 'mongoose';

const stockAdjustmentSchema = new mongoose.Schema(
  {
    medicine: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Medicine',
      required: [true, 'Medicine is required'],
    },
    stockBatch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StockBatch',
      required: [true, 'Stock batch is required'],
    },
    adjustmentType: {
      type: String,
      enum: ['increase', 'decrease'],
      required: [true, 'Adjustment type must be increase or decrease'],
    },
    quantity: {
      type: Number,
      required: [true, 'Adjustment quantity is required'],
      min: [1, 'Adjustment quantity must be at least 1'],
    },
    previousQuantity: {
      type: Number,
      required: true,
      min: [0, 'Previous quantity cannot be negative'],
    },
    newQuantity: {
      type: Number,
      required: true,
      min: [0, 'New quantity cannot be negative'],
    },
    reason: {
      type: String,
      required: [true, 'Adjustment reason is required'],
      trim: true,
      minlength: [3, 'Reason must be at least 3 characters'],
      maxlength: [300, 'Reason cannot exceed 300 characters'],
    },
    adjustmentDate: {
      type: Date,
      required: true,
      default: Date.now,
    },
    adjustedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

stockAdjustmentSchema.index({ medicine: 1, adjustmentDate: -1 });
stockAdjustmentSchema.index({ stockBatch: 1, adjustmentDate: -1 });

const StockAdjustment = mongoose.model('StockAdjustment', stockAdjustmentSchema);

export default StockAdjustment;
