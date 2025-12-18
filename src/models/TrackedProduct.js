import mongoose from 'mongoose';

const trackedProductSchema = new mongoose.Schema({
  user_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  product_id: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Product',
    required: true
  },
  target_price: {
    type: Number,
    default: null
  },
  alert_enabled: {
    type: Boolean,
    default: true
  },
  price_when_tracked: {
    type: Number,
    required: true
  },
  lowest_price_since_tracking: {
    type: Number,
    default: null
  },
  last_alert_sent: {
    type: Date,
    default: null
  },
  is_active: {
    type: Boolean,
    default: true
  }
}, {
  timestamps: true
});

trackedProductSchema.index({ user_id: 1, product_id: 1 }, { unique: true });
trackedProductSchema.index({ user_id: 1, is_active: 1 });

trackedProductSchema.methods.shouldSendAlert = function (currentPrice) {
  if (!this.alert_enabled) return false;

  if (this.last_alert_sent) {
    const hoursSinceLastAlert = (Date.now() - this.last_alert_sent.getTime()) / (1000 * 60 * 60);
    if (hoursSinceLastAlert < 24) return false;
  }

  if (this.target_price && currentPrice <= this.target_price) {
    return true;
  }

  const dropPercent = ((this.price_when_tracked - currentPrice) / this.price_when_tracked) * 100;
  if (dropPercent >= 5) return true;

  return false;
};

const TrackedProduct = mongoose.model('TrackedProduct', trackedProductSchema);

export default TrackedProduct;
