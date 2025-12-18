import dotenv from 'dotenv';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { getMarketplace, DEFAULT_MARKETPLACE } from '../config/marketplaces.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load simulated products from JSON file
const productsData = JSON.parse(
  readFileSync(join(__dirname, '../data/simulatedAmazonProducts.json'), 'utf-8')
);

/* ===== AFFILIATE.COM API INTEGRATION (COMMENTED OUT FOR MVP) =====
 *
 * When you receive API approval from Affiliate.com, uncomment this section
 * and comment out the JSON-based implementation below.
 *
 * const AFFILIATE_API_KEY = process.env.AFFILIATE_API_KEY;
 * const AFFILIATE_API_URL = process.env.AFFILIATE_API_URL || 'https://api.affiliate.com/v1';
 *
 * async makeRequest(endpoint, params = {}) {
 *   if (!this.apiKey) {
 *     throw new Error('Affiliate.com API key not configured');
 *   }
 *
 *   const queryString = new URLSearchParams({
 *     ...params,
 *     api_key: this.apiKey,
 *   }).toString();
 *
 *   const url = `${this.baseUrl}${endpoint}?${queryString}`;
 *
 *   try {
 *     const response = await fetch(url, {
 *       method: 'GET',
 *       headers: {
 *         'Accept': 'application/json',
 *         'User-Agent': 'VPREME/1.0',
 *       },
 *     });
 *
 *     if (!response.ok) {
 *       throw new Error(`Affiliate.com API error: ${response.status} ${response.statusText}`);
 *     }
 *
 *     return await response.json();
 *   } catch (error) {
 *     console.error('Affiliate.com API request failed:', error);
 *     throw error;
 *   }
 * }
 *
 * async searchProducts(query, options = {}) {
 *   const {
 *     marketplace = DEFAULT_MARKETPLACE,
 *     category = null,
 *     minPrice = null,
 *     maxPrice = null,
 *     limit = 20,
 *     offset = 0,
 *     sortBy = 'relevance',
 *   } = options;
 *
 *   const marketplaceConfig = getMarketplace(marketplace);
 *
 *   const params = {
 *     q: query,
 *     marketplace: marketplaceConfig.code,
 *     currency: marketplaceConfig.currency,
 *     language: marketplaceConfig.language,
 *     limit,
 *     offset,
 *     sort: sortBy,
 *   };
 *
 *   if (category) params.category = category;
 *   if (minPrice) params.min_price = minPrice;
 *   if (maxPrice) params.max_price = maxPrice;
 *
 *   try {
 *     const data = await this.makeRequest('/products/search', params);
 *     return this.transformProducts(data, marketplaceConfig);
 *   } catch (error) {
 *     console.error('Product search failed:', error);
 *     return [];
 *   }
 * }
 *
 * async getProductByASIN(asin, marketplace = DEFAULT_MARKETPLACE) {
 *   const marketplaceConfig = getMarketplace(marketplace);
 *
 *   const params = {
 *     asin,
 *     marketplace: marketplaceConfig.code,
 *     currency: marketplaceConfig.currency,
 *     language: marketplaceConfig.language,
 *   };
 *
 *   try {
 *     const data = await this.makeRequest('/products/details', params);
 *     return this.transformProduct(data.product, marketplaceConfig);
 *   } catch (error) {
 *     console.error('Product fetch failed:', error);
 *     return null;
 *   }
 * }
 *
 * async getFeaturedProducts(marketplace = DEFAULT_MARKETPLACE, limit = 12) {
 *   const marketplaceConfig = getMarketplace(marketplace);
 *
 *   const params = {
 *     marketplace: marketplaceConfig.code,
 *     currency: marketplaceConfig.currency,
 *     language: marketplaceConfig.language,
 *     limit,
 *     featured: true,
 *   };
 *
 *   try {
 *     const data = await this.makeRequest('/products/featured', params);
 *     return this.transformProducts(data, marketplaceConfig);
 *   } catch (error) {
 *     console.error('Featured products fetch failed:', error);
 *     return [];
 *   }
 * }
 *
 * async trackPriceChanges(asin, marketplace = DEFAULT_MARKETPLACE) {
 *   const marketplaceConfig = getMarketplace(marketplace);
 *
 *   const params = {
 *     asin,
 *     marketplace: marketplaceConfig.code,
 *   };
 *
 *   try {
 *     const data = await this.makeRequest('/products/price-history', params);
 *     return data.history || [];
 *   } catch (error) {
 *     console.error('Price history fetch failed:', error);
 *     return [];
 *   }
 * }
 *
 * ===== END OF API INTEGRATION CODE ===== */

class AffiliateService {
  constructor() {
    this.products = productsData;
  }

  // JSON-based implementation for MVP
  async searchProducts(query, options = {}) {
    const {
      marketplace = DEFAULT_MARKETPLACE,
      category = null,
      minPrice = null,
      maxPrice = null,
      limit = 20,
      offset = 0,
      sortBy = 'relevance',
    } = options;

    const marketplaceConfig = getMarketplace(marketplace);

    let results = [...this.products];

    // Filter by search query
    if (query) {
      const lowerQuery = query.toLowerCase();
      results = results.filter(product =>
        product.title.toLowerCase().includes(lowerQuery) ||
        product.description.toLowerCase().includes(lowerQuery) ||
        product.category.toLowerCase().includes(lowerQuery) ||
        product.brand.toLowerCase().includes(lowerQuery)
      );
    }

    // Filter by category
    if (category) {
      results = results.filter(product =>
        product.category.toLowerCase() === category.toLowerCase()
      );
    }

    // Filter by price range
    if (minPrice !== null) {
      results = results.filter(product => product.price >= minPrice);
    }
    if (maxPrice !== null) {
      results = results.filter(product => product.price <= maxPrice);
    }

    // Sort results
    if (sortBy === 'price_low_to_high') {
      results.sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price_high_to_low') {
      results.sort((a, b) => b.price - a.price);
    } else if (sortBy === 'rating') {
      results.sort((a, b) => b.rating - a.rating);
    } else if (sortBy === 'popularity') {
      results.sort((a, b) => b.reviewCount - a.reviewCount);
    }

    // Apply pagination
    const paginatedResults = results.slice(offset, offset + limit);

    // Transform and add affiliate links
    return paginatedResults.map(product => this.transformProduct(product, marketplaceConfig));
  }

  async getProductByASIN(asin, marketplace = DEFAULT_MARKETPLACE) {
    const marketplaceConfig = getMarketplace(marketplace);
    const product = this.products.find(p => p.asin === asin);

    if (!product) {
      return null;
    }

    return this.transformProduct(product, marketplaceConfig);
  }

  async getFeaturedProducts(marketplace = DEFAULT_MARKETPLACE, limit = 12) {
    const marketplaceConfig = getMarketplace(marketplace);

    // Get products with highest ratings and review counts
    const featured = [...this.products]
      .sort((a, b) => {
        const scoreA = a.rating * Math.log10(a.reviewCount + 1);
        const scoreB = b.rating * Math.log10(b.reviewCount + 1);
        return scoreB - scoreA;
      })
      .slice(0, limit);

    return featured.map(product => this.transformProduct(product, marketplaceConfig));
  }

  async trackPriceChanges(asin, marketplace = DEFAULT_MARKETPLACE) {
    const product = this.products.find(p => p.asin === asin);

    if (!product || !product.priceHistory) {
      return [];
    }

    return product.priceHistory;
  }

  transformProduct(product, marketplaceConfig) {
    if (!product) return null;

    const discount = product.originalPrice > product.price
      ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
      : 0;

    return {
      asin: product.asin,
      title: product.title,
      currentPrice: product.price,
      originalPrice: product.originalPrice,
      discount,
      image: product.image,
      url: this.generateAffiliateLink(product.asin, marketplaceConfig.code),
      category: product.category,
      rating: product.rating,
      reviewCount: product.reviewCount,
      inStock: product.inStock,
      prime: product.prime || false,
      marketplace: marketplaceConfig.code,
      currency: marketplaceConfig.currency,
      currencySymbol: marketplaceConfig.currencySymbol,
      description: product.description,
      brand: product.brand,
      features: product.features || [],
      priceHistory: product.priceHistory || [],
      simulated: product.simulated || false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  }

  generateAffiliateLink(asin, marketplace = DEFAULT_MARKETPLACE) {
    const marketplaceConfig = getMarketplace(marketplace);
    const affiliateTag = process.env[`AMAZON_AFFILIATE_TAG_${marketplace}`];

    if (affiliateTag) {
      return `https://${marketplaceConfig.amazonDomain}/dp/${asin}?tag=${affiliateTag}`;
    }

    // Fallback without affiliate tag
    return `https://${marketplaceConfig.amazonDomain}/dp/${asin}`;
  }

  // Helper method to simulate price updates (for testing)
  simulatePriceUpdate(asin, newPrice) {
    const product = this.products.find(p => p.asin === asin);
    if (product) {
      const today = new Date().toISOString().split('T')[0];

      if (!product.priceHistory) {
        product.priceHistory = [];
      }

      // Add new price to history
      product.priceHistory.push({
        date: today,
        price: newPrice
      });

      // Update current price
      product.price = newPrice;

      return true;
    }
    return false;
  }
}

export default new AffiliateService();
