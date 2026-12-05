import mongoose from 'mongoose';

const settingSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: 'default',
      unique: true,
      immutable: true,
    },
    pharmacyName: {
      type: String,
      required: [true, 'Pharmacy name is required'],
      trim: true,
      maxlength: [150, 'Pharmacy name cannot exceed 150 characters'],
      default: 'MedCore Pharmacy',
    },
    phone: {
      type: String,
      trim: true,
      maxlength: [40, 'Phone number cannot exceed 40 characters'],
      default: '+92-300-0000000',
    },
    address: {
      type: String,
      trim: true,
      maxlength: [300, 'Address cannot exceed 300 characters'],
      default: 'Main Boulevard, Lahore, Pakistan',
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: 'contact@medcorepharmacy.local',
    },
    currency: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [10, 'Currency code cannot exceed 10 characters'],
      default: 'PKR',
    },
    invoiceFooter: {
      type: String,
      trim: true,
      maxlength: [400, 'Invoice footer cannot exceed 400 characters'],
      default: 'Thank you for choosing our pharmacy. Get well soon!',
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

const Setting = mongoose.model('Setting', settingSchema);

export default Setting;
