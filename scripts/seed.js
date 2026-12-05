import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { connectDB } from '../config/connection.js';
import User from '../models/User.js';
import Category from '../models/Category.js';
import Medicine from '../models/Medicine.js';
import Supplier from '../models/Supplier.js';
import Customer from '../models/Customer.js';
import Setting from '../models/Setting.js';
import { createPurchaseRecord } from '../services/purchaseService.js';
import { createOpeningStockBatch } from '../services/inventoryService.js';

dotenv.config();

const seedDatabase = async () => {
  await connectDB();

  console.log('Seeding Pharmacy Management System sample data...');

  // 1. Default Settings
  await Setting.findOneAndUpdate(
    { key: 'default' },
    {
      $setOnInsert: {
        key: 'default',
        pharmacyName: 'MedCore Pharmacy',
        phone: '+92-300-1234567',
        address: 'Main Boulevard, Gulberg, Lahore',
        email: 'care@medcorepharmacy.local',
        currency: 'PKR',
        invoiceFooter: 'Thank you for visiting MedCore Pharmacy. Wishing you good health!',
      },
    },
    { upsert: true, new: true }
  );

  // 2. Initial Admin (only if none exists)
  let admin = await User.findOne({ role: 'admin' });
  if (!admin) {
    admin = await User.create({
      name: 'Pharmacy Admin',
      email: 'admin@pharmacy.local',
      password: 'Admin@12345',
      role: 'admin',
      status: 'active',
    });
    console.log('Created sample admin: admin@pharmacy.local / Admin@12345');
  } else {
    console.log(`Admin already exists (${admin.email}), skipping admin creation.`);
  }

  // 3. Categories
  const categoryNames = [
    { name: 'Analgesics', description: 'Pain relief and fever management medicines' },
    { name: 'Antibiotics', description: 'Prescription antibacterial medications' },
    { name: 'Vitamins & Supplements', description: 'Daily vitamins, minerals, and immunity support' },
    { name: 'Gastrointestinal', description: 'Acidity, antacids, and digestive care' },
  ];

  const categories = {};
  for (const cat of categoryNames) {
    let doc = await Category.findOne({ name: cat.name });
    if (!doc) {
      doc = await Category.create(cat);
    }
    categories[cat.name] = doc;
  }

  // 4. Medicines
  const sampleMedicines = [
    {
      name: 'Panadol 500mg',
      genericName: 'Paracetamol',
      category: categories['Analgesics']._id,
      manufacturer: 'GSK',
      barcode: '8901001000011',
      baseUnit: 'tablet',
      salePrice: 5,
      reorderLevel: 30,
      shelfLocation: 'Rack A-1',
      description: 'Oral analgesic and antipyretic 500mg tablet',
    },
    {
      name: 'Brufen 400mg',
      genericName: 'Ibuprofen',
      category: categories['Analgesics']._id,
      manufacturer: 'Abbott',
      barcode: '8901001000028',
      baseUnit: 'tablet',
      salePrice: 12,
      reorderLevel: 25,
      shelfLocation: 'Rack A-2',
      description: 'NSAID anti-inflammatory 400mg tablet',
    },
    {
      name: 'Augmentin 625mg',
      genericName: 'Amoxicillin + Clavulanic Acid',
      category: categories['Antibiotics']._id,
      manufacturer: 'GSK',
      barcode: '8901001000035',
      baseUnit: 'tablet',
      salePrice: 45,
      reorderLevel: 20,
      shelfLocation: 'Rack B-1',
      description: 'Broad-spectrum antibiotic',
    },
    {
      name: 'Risek 20mg',
      genericName: 'Omeprazole',
      category: categories['Gastrointestinal']._id,
      manufacturer: 'Getz Pharma',
      barcode: '8901001000042',
      baseUnit: 'capsule',
      salePrice: 22,
      reorderLevel: 20,
      shelfLocation: 'Rack C-1',
      description: 'Proton pump inhibitor for acid reflux',
    },
    {
      name: 'Surbex Z',
      genericName: 'Vitamin B-Complex + Zinc',
      category: categories['Vitamins & Supplements']._id,
      manufacturer: 'Abbott',
      barcode: '8901001000059',
      baseUnit: 'tablet',
      salePrice: 18,
      reorderLevel: 25,
      shelfLocation: 'Rack D-1',
      description: 'Multivitamin and zinc supplement',
    },
  ];

  const medicines = {};
  for (const med of sampleMedicines) {
    let doc = await Medicine.findOne({ barcode: med.barcode });
    if (!doc) {
      doc = await Medicine.create(med);
    }
    medicines[med.name] = doc;
  }

  // 5. Suppliers
  let supplier = await Supplier.findOne({ name: 'MedLine Distributors' });
  if (!supplier) {
    supplier = await Supplier.create({
      name: 'MedLine Distributors',
      contactPerson: 'Ahmed Raza',
      phone: '+92-300-1122334',
      email: 'orders@medline.local',
      address: 'Industrial Estate, Lahore',
    });
  }

  // 6. Customers
  const existingCustomer = await Customer.findOne({ name: 'Ayesha Siddiqui' });
  if (!existingCustomer) {
    await Customer.create({
      name: 'Ayesha Siddiqui',
      phone: '+92-321-4455667',
      email: 'ayesha@example.com',
      address: 'Model Town, Lahore',
    });
  }

  // 7. Sample Purchase & Opening Stock (only if no batches exist for Panadol yet)
  const existingStockCount = await mongoose.model('StockBatch').countDocuments();
  if (existingStockCount === 0) {
    await createPurchaseRecord(
      {
        supplier: supplier._id,
        paidAmount: 2000,
        paymentMethod: 'cash',
        notes: 'Initial seeded stock purchase',
        items: [
          {
            medicine: medicines['Panadol 500mg']._id,
            purchaseQuantity: 10,
            purchaseUnit: 'strip',
            conversionFactor: 10,
            batchNumber: 'PAN-2027-A',
            expiryDate: '2027-06-30',
            purchasePrice: 35,
            salePrice: 5,
          },
          {
            medicine: medicines['Augmentin 625mg']._id,
            purchaseQuantity: 10,
            purchaseUnit: 'strip',
            conversionFactor: 6,
            batchNumber: 'AUG-2027-A',
            expiryDate: '2027-04-30',
            purchasePrice: 210,
            salePrice: 45,
          },
        ],
      },
      admin._id
    );

    await createOpeningStockBatch({
      medicine: medicines['Risek 20mg']._id,
      batchNumber: 'RSK-OPEN-01',
      expiryDate: '2027-09-30',
      purchasePrice: 16,
      salePrice: 22,
      quantity: 40,
    });

    await createOpeningStockBatch({
      medicine: medicines['Surbex Z']._id,
      batchNumber: 'SBX-OPEN-01',
      expiryDate: '2027-11-30',
      purchasePrice: 13,
      salePrice: 18,
      quantity: 15, // Intentionally below reorderLevel (25) to demonstrate low-stock alert
    });

    console.log('Seeded initial purchase and opening stock batches.');
  }

  console.log('Sample data seeding completed successfully.');
  await mongoose.disconnect();
};

seedDatabase().catch((error) => {
  console.error('Seed script failed:', error.message);
  process.exit(1);
});
