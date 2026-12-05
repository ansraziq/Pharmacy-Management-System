import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

const DEFAULT_MONGO_URI = 'mongodb://127.0.0.1:27017/pharmacy_management';

/**
 * Establishes a reusable Mongoose connection to the local MongoDB instance.
 * @returns {Promise<typeof mongoose>}
 */
export const connectDB = async () => {
  const mongoUri = process.env.MONGO_URI || DEFAULT_MONGO_URI;

  try {
    mongoose.set('strictQuery', true);
    const conn = await mongoose.connect(mongoUri);
    console.log(`MongoDB connected successfully: ${conn.connection.host}/${conn.connection.name}`);
    return conn;
  } catch (error) {
    console.error(`MongoDB connection failed: ${error.message}`);
    process.exit(1);
  }
};

export default connectDB;
