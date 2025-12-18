import Product from '../models/Product.js';
import TrackedProduct from '../models/TrackedProduct.js';
import { extractAsinFromUrl, generateAffiliateUrl, isSearchUrl, isValidAmazonUrl } from '../utils/affiliateLinks.js';
import affiliateService from '../services/affiliateService.js';
import { getMarketplace, DEFAULT_MARKETPLACE } from '../config/marketplaces.js';
import path from 'path';
import fs from 'fs';

// For simulation, Please remove later
const simulatedFilePath = path.resolve('./src/data/simulatedAmazonProducts.json');
const simulatedProducts = JSON.parse(fs.readFileSync(simulatedFilePath, 'utf-8'));
//

export const simulateTrackProduct = async (req, res, next) => {
  try {
    const { url } = req.body;
    const user_id = req.userId;

    if (!url) {
      return res.status(400).json({ success: false, message: 'Amazon URL is required' });
    }

    // Fix: Use {10} for standard 10-char ASINs
    const asinMatch = url.match(/\/dp\/([A-Z0-9]{11})/i);
    if (!asinMatch) {
      return res.status(400).json({ success: false, message: 'Invalid Amazon URL format' });
    }

    const asin = asinMatch[1];
    const simulatedProduct = simulatedProducts.find(p => p.asin === asin);

    if (!simulatedProduct) {
      return res.status(404).json({
        success: false,
        message: `Product not found for ASIN: ${asin}`,
        hint: 'Try: B08XAMPLE01, B08XAMPLE02, etc.'
      });
    }

    // Step 1: Create or update Product in database (same as real flow)
    let product = await Product.findOne({ asin });

    if (!product) {
      const affiliateUrl = generateAffiliateUrl ? generateAffiliateUrl(asin) : `https://amazon.com/dp/${asin}?tag=yourtag`;

      product = await Product.create({
        asin: simulatedProduct.asin,
        title: simulatedProduct.title,
        thumbnail_url: simulatedProduct.image,
        current_price: simulatedProduct.price,
        original_price: simulatedProduct.originalPrice,
        currency: simulatedProduct.currency,
        rating: simulatedProduct.rating,
        reviewCount: simulatedProduct.reviewCount,
        description: simulatedProduct.description,
        brand: simulatedProduct.brand,
        category: simulatedProduct.category,
        features: simulatedProduct.features,
        amazon_url: `https://www.amazon.com/dp/${asin}`,
        affiliate_url: affiliateUrl,
        price_history: simulatedProduct.priceHistory.map(h => ({
          price: h.price,
          timestamp: new Date(h.date)
        })),
        is_active: true,
        marketplace: simulatedProduct.marketplace
      });
    } else {
      // Update existing product with latest simulated data
      await Product.findByIdAndUpdate(product._id, {
        current_price: simulatedProduct.price,
        title: simulatedProduct.title,
        thumbnail_url: simulatedProduct.image,
        price_history: simulatedProduct.priceHistory.map(h => ({
          price: h.price,
          timestamp: new Date(h.date)
        })),
        // ... other fields
      });
      product = await Product.findOne({ asin });
    }

    // Step 2: Handle tracking (exact same logic as real trackProductFromUrl)
    const existingTracking = await TrackedProduct.findOne({
      user_id,
      product_id: product._id
    });

    if (existingTracking && existingTracking.is_active) {
      return res.json({
        success: true,
        message: 'Already tracking this product',
        data: { product, tracked: true }
      });
    }

    if (existingTracking) {
      // Reactivate existing tracking
      existingTracking.is_active = true;
      existingTracking.price_when_tracked = product.current_price;
      existingTracking.lowest_price_since_tracking = product.current_price;
      await existingTracking.save();
    } else {
      // Create new tracking
      await TrackedProduct.create({
        user_id,
        product_id: product._id,
        price_when_tracked: product.current_price,
        lowest_price_since_tracking: product.current_price
      });
    }

    res.status(201).json({
      success: true,
      message: 'Product tracked successfully (simulation)',
      data: { product, tracked: true }
    });

  } catch (error) {
    next(error);
  }
};

export const getPriceAlerts = async (req, res, next) => {
  try {
    const user_id = req.userId;
    const tracked = await TrackedProduct.find({
      user_id,
      is_active: true,
    })
      .populate('product_id')
      .sort('-updatedAt')
      .lean();

    const products = tracked
      .filter(tp => tp.product_id)
      .map(tp => {
        const p = tp.product_id;

        // ✅ Better change detection: vs LAST price_history entry (not when_tracked)
        const history = p.price_history || [];
        const current = p.current_price;
        const previousPrice = history.length > 0 ? history[history.length - 1].price : (tp.price_when_tracked || current);

        const price_change_percent = previousPrice !== 0
          ? ((current - previousPrice) / previousPrice) * 100
          : 0;

        return {
          id: String(p._id),
          asin: p.asin,
          title: p.title,
          current_price: current,
          price_change_percent: Number(price_change_percent.toFixed(1)),
          insight_text: p.insight_text || `Price changed ${price_change_percent > 0 ? 'up' : 'down'} ${(Math.abs(price_change_percent)).toFixed(1)}%`,
          affiliate_url: p.affiliate_url,
          thumbnail_url: p.thumbnail_url,
          price_history: p.price_history || [],
          last_updated: p.last_checked || p.updatedAt,
        };
      });

    res.json({
      success: true,
      data: { products },
    });
  } catch (err) {
    next(err);
  }
};


export const getAllProducts = async (req, res, next) => {
  try {
    const { page = 1, limit = 20, sort = '-createdAt', marketplace = DEFAULT_MARKETPLACE } = req.query;

    const products = await Product.find({ is_active: true, marketplace })
      .sort(sort)
      .limit(limit * 1)
      .skip((page - 1) * limit)
      .lean();

    const count = await Product.countDocuments({ is_active: true, marketplace });

    res.json({
      success: true,
      data: {
        products,
        totalPages: Math.ceil(count / limit),
        currentPage: parseInt(page),
        total: count,
        marketplace
      }
    });
  } catch (error) {
    next(error);
  }
};

export const getProductById = async (req, res, next) => {
  try {
    const product = await Product.findById(req.params.id);

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    res.json({
      success: true,
      data: { product }
    });
  } catch (error) {
    next(error);
  }
};

export const getFeaturedProducts = async (req, res, next) => {
  try {
    const { marketplace = DEFAULT_MARKETPLACE } = req.query;

    let products = await Product.find({
      is_active: true,
      marketplace,
      price_change_percent: { $lt: 0 }
    })
      .sort({ price_change_percent: 1 })
      .limit(12)
      .lean();

    if (products.length < 3) {
      const apiProducts = await affiliateService.getFeaturedProducts(marketplace, 12);

      for (const apiProduct of apiProducts) {
        await Product.findOneAndUpdate(
          { asin: apiProduct.asin, marketplace },
          { $set: apiProduct },
          { upsert: true, new: true }
        );
      }

      products = await Product.find({ is_active: true, marketplace })
        .limit(12)
        .lean();
    }

    res.json({
      success: true,
      data: { products, marketplace }
    });
  } catch (error) {
    next(error);
  }
};

export const trackProductFromUrl = async (req, res, next) => {
  try {
    const { url, user_id = 'guest' } = req.body;

    if (!url) {
      return res.status(400).json({
        success: false,
        message: 'Amazon URL is required'
      });
    }

    if (!isValidAmazonUrl(url)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid Amazon.com URL'
      });
    }

    if (isSearchUrl(url)) {
      return res.status(400).json({
        success: false,
        message: 'Search pages are not supported yet. Please click on a specific product from the search results and paste that product URL instead.',
        hint: 'Look for URLs like: amazon.com/dp/B08N5WRWNW'
      });
    }

    const asin = extractAsinFromUrl(url);

    if (!asin) {
      return res.status(400).json({
        success: false,
        message: 'Could not find product ID in URL. Please paste a direct product link.',
        hint: 'Valid formats: amazon.com/dp/ASIN or amazon.com/gp/product/ASIN'
      });
    }

    let product = await Product.findOne({ asin });

    if (!product) {
      const affiliateUrl = generateAffiliateUrl(asin);

      product = await Product.create({
        asin,
        title: `Amazon Product ${asin}`,
        thumbnail_url: `https://images-na.ssl-images-amazon.com/images/P/${asin}.01.LZZZZZZZ.jpg`,
        current_price: 99.99,
        original_price: 99.99,
        amazon_url: `https://www.amazon.com/dp/${asin}`,
        affiliate_url: affiliateUrl,
        insight_text: 'Price tracking started - data will update soon',
        price_history: [{ price: 99.99, timestamp: new Date() }]
      });
    }

    const existingTracking = await TrackedProduct.findOne({
      user_id,
      product_id: product._id
    });

    if (existingTracking && existingTracking.is_active) {
      return res.json({
        success: true,
        message: 'Already tracking this product',
        data: {
          product,
          tracked: true
        }
      });
    }

    if (existingTracking) {
      existingTracking.is_active = true;
      existingTracking.price_when_tracked = product.current_price;
      existingTracking.lowest_price_since_tracking = product.current_price;
      await existingTracking.save();
    } else {
      await TrackedProduct.create({
        user_id,
        product_id: product._id,
        price_when_tracked: product.current_price,
        lowest_price_since_tracking: product.current_price
      });
    }

    res.status(201).json({
      success: true,
      message: 'Product tracked successfully',
      data: {
        product,
        tracked: true
      }
    });
  } catch (error) {
    next(error);
  }
};

export const getTrackedProducts = async (req, res, next) => {
  try {
    const user_id = req.userId;
    const trackedProducts = await TrackedProduct.find({
      user_id,
      is_active: true
    })
      .populate('product_id')
      .sort('-createdAt')
      .lean();

    const products = trackedProducts
      .filter(tp => tp.product_id)
      .map(tp => ({
        ...tp.product_id,
        tracked_id: tp._id,
        target_price: tp.target_price,
        price_when_tracked: tp.price_when_tracked
      }));

    res.json({
      success: true,
      data: { products }
    });
  } catch (error) {
    next(error);
  }
};

export const untrackProduct = async (req, res, next) => {
  try {
    const user_id = req.userId;
    const productId = req.params.id;

    const tracked = await TrackedProduct.findOneAndUpdate(
      {
        product_id: productId,
        user_id
      },
      { is_active: false },
      { new: true }
    );

    if (!tracked) {
      return res.status(404).json({
        success: false,
        message: 'Tracked product not found'
      });
    }

    res.json({
      success: true,
      message: 'Product untracked successfully'
    });
  } catch (error) {
    next(error);
  }
};

export const getPriceHistory = async (req, res, next) => {
  try {
    const product = await Product.findById(req.params.id).select('price_history title current_price');

    if (!product) {
      return res.status(404).json({
        success: false,
        message: 'Product not found'
      });
    }

    res.json({
      success: true,
      data: {
        title: product.title,
        current_price: product.current_price,
        price_history: product.price_history
      }
    });
  } catch (error) {
    next(error);
  }
};
