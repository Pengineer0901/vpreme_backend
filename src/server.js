import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import connectDB from './config/database.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import productRoutes from './routes/productRoutes.js';
import authRoutes from './routes/authRoutes.js';
import marketplaceRoutes from './routes/marketplaceRoutes.js';
import referralRoutes from './routes/referralRoutes.js';
import promptEngineRoutes from './routes/promptEngineRoutes.js';
import privacyRoutes from './routes/privacyRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import amazonSimulationRoutes from './routes/amazonSimulationRoutes.js';
import exportRoutes from './routes/exportRoutes.js';

dotenv.config();

const app = express();

connectDB();

app.use(helmet());
app.use(compression());
app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:5173',
  credentials: true
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

if (process.env.NODE_ENV === 'development') {
  app.use(morgan('dev'));
}

const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'),
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100'),
  message: 'Too many requests from this IP, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
});

app.use('/api/', limiter);

app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'VPREME Price Tracker API',
    version: '1.0.0',
    amazonAssociateTag: process.env.AMAZON_ASSOCIATE_TAG || '0999-22',
    endpoints: {
      auth: {
        register: 'POST /api/auth/register',
        login: 'POST /api/auth/login',
        getMe: 'GET /api/auth/me (requires auth)'
      },
      products: {
        getAll: 'GET /api/products',
        getFeatured: 'GET /api/products/featured',
        getTracked: 'GET /api/products/tracked?user_id=guest',
        trackFromUrl: 'POST /api/products/track',
        untrack: 'DELETE /api/products/:id/untrack',
        getById: 'GET /api/products/:id',
        getPriceHistory: 'GET /api/products/:id/price-history'
      }
    }
  });
});

app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    status: 'OK',
    timestamp: new Date().toISOString(),
    amazonAssociateTag: process.env.AMAZON_ASSOCIATE_TAG || '0999-22'
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/products', productRoutes);
app.use('/api/marketplaces', marketplaceRoutes);
app.use('/api/referrals', referralRoutes);
app.use('/api/prompt-engine', promptEngineRoutes);
app.use('/api/privacy', privacyRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/amazon', amazonSimulationRoutes);
app.use('/api/export', exportRoutes);

app.post('/api/contact', async (req, res) => {
  try {
    const { name, email, subject, message, userId } = req.body;

    if (!name || !email || !message) {
      return res.status(400).json({
        success: false,
        message: 'Name, email, and message are required'
      });
    }

    const mongoose = await import('mongoose');
    const ContactSubmission = mongoose.default.model('ContactSubmission', new mongoose.default.Schema({
      user_id: String,
      name: { type: String, required: true },
      email: { type: String, required: true },
      subject: String,
      message: { type: String, required: true },
    }, { timestamps: true }));

    await ContactSubmission.create({
      user_id: userId,
      name,
      email,
      subject: subject || 'No subject',
      message,
    });

    res.json({
      success: true,
      message: 'Contact form submitted successfully'
    });
  } catch (error) {
    console.error('Contact form error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to submit contact form'
    });
  }
});

app.use(notFound);
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`🔗 Amazon Associate Tag: ${process.env.AMAZON_ASSOCIATE_TAG || '0999-22'}`);
  console.log(`🌐 Environment: ${process.env.NODE_ENV || 'development'}`);
});

export default app;
