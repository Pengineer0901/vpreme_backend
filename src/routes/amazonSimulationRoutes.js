import express from 'express';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { isSimulationMode } from '../utils/safetyMode.js';
import { logAction } from '../utils/privacy.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();

const loadSimulatedProducts = async () => {
  try {
    const dataPath = path.join(__dirname, '../data/simulatedAmazonProducts.json');
    const data = await fs.readFile(dataPath, 'utf-8');
    return JSON.parse(data);
  } catch (error) {
    console.error('Error loading simulated products:', error);
    return [];
  }
};

router.get('/status', async (req, res) => {
  try {
    const simulationMode = isSimulationMode();

    res.json({
      success: true,
      data: {
        simulationMode,
        message: simulationMode
          ? 'Amazon API credentials not configured. Running in simulation mode.'
          : 'Amazon API credentials configured. Live mode active.',
        affiliateTags: {
          AU: process.env.AMAZON_AFFILIATE_TAG_AU,
          US: process.env.AMAZON_AFFILIATE_TAG_US,
          UK: process.env.AMAZON_AFFILIATE_TAG_UK,
          CA: process.env.AMAZON_AFFILIATE_TAG_CA,
          FR: process.env.AMAZON_AFFILIATE_TAG_FR,
          IT: process.env.AMAZON_AFFILIATE_TAG_IT,
          AE: process.env.AMAZON_AFFILIATE_TAG_AE
        }
      }
    });
  } catch (error) {
    console.error('Status error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get Amazon status'
    });
  }
});

router.get('/search', async (req, res) => {
  try {
    const { query, category, minPrice, maxPrice, page = 1, limit = 20 } = req.query;

    const simulationMode = isSimulationMode();

    if (simulationMode) {
      let products = await loadSimulatedProducts();

      if (query) {
        const searchTerm = query.toLowerCase();
        products = products.filter(
          (p) =>
            p.title.toLowerCase().includes(searchTerm) ||
            p.description.toLowerCase().includes(searchTerm) ||
            p.category.toLowerCase().includes(searchTerm)
        );
      }

      if (category) {
        products = products.filter((p) => p.category === category);
      }

      if (minPrice) {
        products = products.filter((p) => p.price >= parseFloat(minPrice));
      }

      if (maxPrice) {
        products = products.filter((p) => p.price <= parseFloat(maxPrice));
      }

      const startIndex = (parseInt(page) - 1) * parseInt(limit);
      const endIndex = startIndex + parseInt(limit);
      const paginatedProducts = products.slice(startIndex, endIndex);

      await logAction(req.userId || 'anonymous', 'amazon_search', 'system', {
        query,
        simulationMode: true,
        resultsCount: paginatedProducts.length
      });

      res.json({
        success: true,
        simulationMode: true,
        data: {
          products: paginatedProducts,
          pagination: {
            page: parseInt(page),
            limit: parseInt(limit),
            total: products.length,
            pages: Math.ceil(products.length / parseInt(limit))
          },
          notice: 'This is simulated Amazon data. Add your Amazon API credentials to use live data.'
        }
      });
    } else {
      res.json({
        success: false,
        message: 'Live Amazon API not yet implemented. Please use simulation mode.'
      });
    }
  } catch (error) {
    console.error('Search error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to search products'
    });
  }
});

router.get('/product/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const simulationMode = isSimulationMode();

    if (simulationMode) {
      const products = await loadSimulatedProducts();
      const product = products.find((p) => p.id === id || p.asin === id);

      if (!product) {
        return res.status(404).json({
          success: false,
          message: 'Product not found'
        });
      }

      await logAction(req.userId || 'anonymous', 'amazon_product_view', 'system', {
        productId: id,
        simulationMode: true
      });

      res.json({
        success: true,
        simulationMode: true,
        data: {
          product,
          notice: 'This is simulated Amazon data. Add your Amazon API credentials to use live data.'
        }
      });
    } else {
      res.json({
        success: false,
        message: 'Live Amazon API not yet implemented. Please use simulation mode.'
      });
    }
  } catch (error) {
    console.error('Product detail error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get product details'
    });
  }
});

router.get('/categories', async (req, res) => {
  try {
    const products = await loadSimulatedProducts();
    const categories = [...new Set(products.map((p) => p.category))];

    res.json({
      success: true,
      data: { categories }
    });
  } catch (error) {
    console.error('Categories error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get categories'
    });
  }
});

export default router;
