import express from 'express';
import { getAllMarketplaces, getEnabledMarketplaces } from '../config/marketplaces.js';

const router = express.Router();

router.get('/', (req, res) => {
  const marketplaces = getAllMarketplaces();
  res.json({
    success: true,
    data: { marketplaces }
  });
});

router.get('/enabled', (req, res) => {
  const marketplaces = getEnabledMarketplaces();
  res.json({
    success: true,
    data: { marketplaces }
  });
});

export default router;
