import mongoose from 'mongoose';

const priceHistorySchema = new mongoose.Schema({
  price: {
    type: Number,
    required: true
  },
  timestamp: {
    type: Date,
    default: Date.now
  }
}, { _id: false });

const productSchema = new mongoose.Schema({
  asin: {
    type: String,
    required: true,
    trim: true,
    uppercase: true
  },
  title: {
    type: String,
    required: [true, 'Product title is required'],
    trim: true
  },
  thumbnail_url: {
    type: String,
    required: true
  },
  current_price: {
    type: Number,
    required: true,
    min: 0
  },
  original_price: {
    type: Number,
    default: null
  },
  price_change_percent: {
    type: Number,
    default: 0
  },
  lowest_price: {
    type: Number,
    default: null
  },
  highest_price: {
    type: Number,
    default: null
  },
  average_price: {
    type: Number,
    default: null
  },
  price_history: [priceHistorySchema],
  insight_text: {
    type: String,
    default: ''
  },
  affiliate_url: {
    type: String,
    required: true
  },
  amazon_url: {
    type: String,
    required: true
  },
  category: {
    type: String,
    default: 'General'
  },
  rating: {
    type: Number,
    min: 0,
    max: 5,
    default: null
  },
  review_count: {
    type: Number,
    default: 0
  },
  availability: {
    type: String,
    enum: ['in_stock', 'out_of_stock', 'limited', 'unknown'],
    default: 'unknown'
  },
  marketplace: {
    type: String,
    enum: ['US', 'UK', 'AU', 'CA', 'DE', 'FR', 'IT', 'ES', 'JP', 'IN', 'AE', 'BR', 'MX', 'SG'],
    default: 'US',
    required: true
  },
  currency: {
    type: String,
    default: 'USD'
  },
  currency_symbol: {
    type: String,
    default: '$'
  },
  description: {
    type: String,
    default: ''
  },
  brand: {
    type: String,
    default: ''
  },
  features: [{
    type: String
  }],
  last_checked: {
    type: Date,
    default: Date.now
  },
  is_active: {
    type: Boolean,
    default: true
  }
}, {
  timestamps: true
});

productSchema.index({ asin: 1, marketplace: 1 }, { unique: true });
productSchema.index({ current_price: 1 });
productSchema.index({ price_change_percent: 1 });
productSchema.index({ is_active: 1 });
productSchema.index({ marketplace: 1 });
productSchema.index({ category: 1, marketplace: 1 });

productSchema.methods.addPriceToHistory = function(price) {
  this.price_history.push({ price, timestamp: new Date() });

  const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  this.price_history = this.price_history.filter(h => h.timestamp > ninetyDaysAgo);

  return this.save();
};

productSchema.methods.calculatePriceStats = function() {
  if (this.price_history.length === 0) return;

  const prices = this.price_history.map(h => h.price);

  this.lowest_price = Math.min(...prices);
  this.highest_price = Math.max(...prices);
  this.average_price = prices.reduce((a, b) => a + b, 0) / prices.length;

  if (this.original_price) {
    this.price_change_percent = ((this.current_price - this.original_price) / this.original_price) * 100;
  }

  return this;
};

productSchema.methods.generateInsight = function() {
  if (!this.lowest_price || !this.average_price) {
    this.insight_text = 'Recently added - tracking price changes';
    return this;
  }

  const percentFromLowest = ((this.current_price - this.lowest_price) / this.lowest_price) * 100;
  const percentFromAverage = ((this.current_price - this.average_price) / this.average_price) * 100;

  if (percentFromLowest < 5) {
    this.insight_text = `Near all-time low! Best price in ${this.price_history.length} days`;
  } else if (percentFromAverage < -10) {
    this.insight_text = `Great deal! ${Math.abs(percentFromAverage).toFixed(0)}% below average`;
  } else if (percentFromAverage > 15) {
    this.insight_text = `Price is ${percentFromAverage.toFixed(0)}% above average`;
  } else {
    this.insight_text = `Price is stable around average`;
  }

  return this;
};

const Product = mongoose.model('Product', productSchema);

export default Product;
