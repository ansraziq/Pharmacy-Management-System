import mongoose from 'mongoose';

const medicineSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Medicine name is required'],
      trim: true,
      minlength: [2, 'Medicine name must be at least 2 characters'],
      maxlength: [150, 'Medicine name cannot exceed 150 characters'],
    },
    genericName: {
      type: String,
      required: [true, 'Generic name is required'],
      trim: true,
      maxlength: [150, 'Generic name cannot exceed 150 characters'],
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Category',
      required: [true, 'Category is required'],
    },
    manufacturer: {
      type: String,
      trim: true,
      maxlength: [150, 'Manufacturer cannot exceed 150 characters'],
      default: '',
    },
    barcode: {
      type: String,
      trim: true,
      maxlength: [100, 'Barcode cannot exceed 100 characters'],
      default: undefined,
    },
    baseUnit: {
      type: String,
      required: [true, 'Base unit is required'],
      trim: true,
      lowercase: true,
      default: 'tablet',
    },
    salePrice: {
      type: Number,
      required: [true, 'Sale price is required'],
      min: [0, 'Sale price cannot be negative'],
    },
    reorderLevel: {
      type: Number,
      min: [0, 'Reorder level cannot be negative'],
      default: 10,
    },
    shelfLocation: {
      type: String,
      trim: true,
      maxlength: [100, 'Shelf location cannot exceed 100 characters'],
      default: '',
    },
    description: {
      type: String,
      trim: true,
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
      default: '',
    },
    status: {
      type: String,
      enum: ['active', 'inactive'],
      default: 'active',
    },
  },
  {
    timestamps: true,
  }
);

medicineSchema.index({ name: 1 });
medicineSchema.index({ genericName: 1 });
medicineSchema.index({ category: 1, status: 1 });
medicineSchema.index({ barcode: 1 }, { unique: true, sparse: true });

const Medicine = mongoose.model('Medicine', medicineSchema);

export default Medicine;
