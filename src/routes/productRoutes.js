import express from 'express';
import {
  getAllProducts,
  getProductById,
  getFeaturedProducts,
  trackProductFromUrl,
  getTrackedProducts,
  untrackProduct,
  getPriceHistory,
  simulateTrackProduct,
  getPriceAlerts
} from '../controllers/productController.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

router.get('/', getAllProducts);
// router.get('/featured', getFeaturedProducts);
router.get('/tracked', protect, getTrackedProducts);
router.get('/alerts', protect, getPriceAlerts);
router.post('/track', protect,trackProductFromUrl);
router.delete('/:id/untrack',protect, untrackProduct);
router.get('/:id',protect, getProductById);
router.get('/:id/price-history',protect, getPriceHistory);
//For price track simulation with Json files
router.post('/simulate-track',protect, simulateTrackProduct);

export default router;
