import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { seedDemoUsers } from './src/utils/seedData.js';

dotenv.config();

const runSeed = async () => {
  try {
    console.log('🌱 Starting seed process...\n');

    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/vpreme');
    console.log('✅ Connected to MongoDB\n');

    await seedDemoUsers();

    console.log('✅ Seed process completed successfully!\n');
    process.exit(0);
  } catch (error) {
    console.error('❌ Seed process failed:', error);
    process.exit(1);
  }
};

runSeed();
