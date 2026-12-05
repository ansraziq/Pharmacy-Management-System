import mongoose from 'mongoose';

const purchaseItemSchema = new mongoose.Schema(
  {
    medicine: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Medicine',
      required: [true, 'Medicine is required'],
    },
    purchaseQuantity: {
      type: Number,
      required: [true, 'Purchase quantity is required'],
      min: [1, 'Purchase quantity must be at least 1'],
    },
    purchaseUnit: {
      type: String,
      required: [true, 'Purchase unit is required'],
      trim: true,
      lowercase: true,
    },
    conversionFactor: {
      type: Number,
      required: true,
      min: [1, 'Conversion factor must be at least 1'],
      default: 1,
    },
    baseQuantity: {
      type: Number,
      required: true,
      min: [1, 'Base quantity must be at least 1'],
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
      required: [true, 'Purchase price is required'],
      min: [0, 'Purchase price cannot be negative'],
    },
    unitPurchaseCost: {
      type: Number,
      required: true,
      min: [0, 'Unit purchase cost cannot be negative'],
    },
    salePrice: {
      type: Number,
      required: [true, 'Sale price is required'],
      min: [0, 'Sale price cannot be negative'],
    },
    lineTotal: {
      type: Number,
      required: true,
      min: [0, 'Line total cannot be negative'],
    },
    stockBatch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StockBatch',
      default: null,
    },
  },
  { _id: false }
);

const purchaseSchema = new mongoose.Schema(
  {
    supplier: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Supplier',
      required: [true, 'Supplier is required'],
    },
    invoiceNumber: {
      type: String,
      required: [true, 'Invoice number is required'],
      unique: true,
      trim: true,
      uppercase: true,
    },
    invoiceDate: {
      type: Date,
      required: [true, 'Invoice date is required'],
      default: Date.now,
    },
    items: {
      type: [purchaseItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Purchase must include at least one medicine item',
      },
    },
    totalAmount: {
      type: Number,
      required: true,
      min: [0, 'Total amount cannot be negative'],
    },
    paidAmount: {
      type: Number,
      required: true,
      min: [0, 'Paid amount cannot be negative'],
      default: 0,
    },
    remainingAmount: {
      type: Number,
      required: true,
      min: [0, 'Remaining amount cannot be negative'],
      default: 0,
    },
    paymentStatus: {
      type: String,
      enum: ['paid', 'partial', 'unpaid'],
      default: 'unpaid',
    },
    paymentMethod: {
      type: String,
      enum: ['cash', 'bank_transfer', 'cheque', 'credit', 'card'],
      default: 'cash',
    },
    paymentDate: {
      type: Date,
      default: Date.now,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [500, 'Notes cannot exceed 500 characters'],
      default: '',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

purchaseSchema.index({ invoiceNumber: 1 }, { unique: true });
purchaseSchema.index({ supplier: 1, invoiceDate: -1 });
purchaseSchema.index({ invoiceDate: -1 });

const Purchase = mongoose.model('Purchase', purchaseSchema);

export default Purchase;
