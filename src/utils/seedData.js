import Product from '../models/Product.js';
import User from '../models/User.js';
import { generateAffiliateUrl } from './affiliateLinks.js';

export const seedSampleProducts = async () => {
  const sampleProducts = [
    {
      asin: 'B08N5WRWNW',
      title: 'Apple AirPods Pro (2nd Generation) Wireless Earbuds',
      thumbnail_url: 'https://m.media-amazon.com/images/I/61SUj2aKoEL._AC_SL1500_.jpg',
      current_price: 189.99,
      original_price: 249.00,
      price_change_percent: -23.69,
      category: 'Electronics',
      rating: 4.6,
      review_count: 89234,
      availability: 'in_stock',
      amazon_url: 'https://www.amazon.com/dp/B08N5WRWNW',
      affiliate_url: generateAffiliateUrl('B08N5WRWNW'),
      insight_text: 'Great deal! 24% below original price',
      price_history: [
        { price: 249.00, timestamp: new Date('2024-09-01') },
        { price: 229.99, timestamp: new Date('2024-09-15') },
        { price: 189.99, timestamp: new Date('2024-10-21') }
      ]
    },
    {
      asin: 'B0BSHF7WHW',
      title: 'Apple Watch Series 9 [GPS 41mm] Smartwatch',
      thumbnail_url: 'https://m.media-amazon.com/images/I/71vFKBpKakL._AC_SL1500_.jpg',
      current_price: 329.00,
      original_price: 399.00,
      price_change_percent: -17.54,
      category: 'Electronics',
      rating: 4.8,
      review_count: 12456,
      availability: 'in_stock',
      amazon_url: 'https://www.amazon.com/dp/B0BSHF7WHW',
      affiliate_url: generateAffiliateUrl('B0BSHF7WHW'),
      insight_text: 'Great deal! 18% below original price',
      price_history: [
        { price: 399.00, timestamp: new Date('2024-08-01') },
        { price: 349.99, timestamp: new Date('2024-09-01') },
        { price: 329.00, timestamp: new Date('2024-10-21') }
      ]
    },
    {
      asin: 'B0CX23V2ZK',
      title: 'Amazon Echo Dot (5th Gen) Smart Speaker',
      thumbnail_url: 'https://m.media-amazon.com/images/I/71BchVZJVBL._AC_SL1000_.jpg',
      current_price: 24.99,
      original_price: 49.99,
      price_change_percent: -50.01,
      category: 'Smart Home',
      rating: 4.7,
      review_count: 145890,
      availability: 'in_stock',
      amazon_url: 'https://www.amazon.com/dp/B0CX23V2ZK',
      affiliate_url: generateAffiliateUrl('B0CX23V2ZK'),
      insight_text: 'Near all-time low! Best price in 90 days',
      price_history: [
        { price: 49.99, timestamp: new Date('2024-08-01') },
        { price: 34.99, timestamp: new Date('2024-09-01') },
        { price: 24.99, timestamp: new Date('2024-10-15') }
      ]
    }
  ];

  try {
    await Product.deleteMany({});
    const products = await Product.insertMany(sampleProducts);

    products.forEach(product => {
      product.calculatePriceStats();
      product.generateInsight();
    });

    await Promise.all(products.map(p => p.save()));

    console.log(`✅ ${products.length} sample products seeded with affiliate tag`);
    return products;
  } catch (error) {
    console.error('Error seeding products:', error);
    throw error;
  }
};

export const seedDemoUsers = async () => {
  try {
    const adminExists = await User.findOne({ email: 'admin@vpreme.com' });
    if (!adminExists) {
      const admin = await User.create({
        email: 'admin@vpreme.com',
        username: 'Admin',
        password: 'admin123',
        isAdmin: true,
        isPremium: true
      });
      console.log('✅ Admin user created:', admin.email);
      console.log('   Referral Code:', admin.referralCode);
    } else {
      console.log('ℹ️  Admin user already exists');
    }

    const userExists = await User.findOne({ email: 'user@vpreme.com' });
    if (!userExists) {
      const user = await User.create({
        email: 'user@vpreme.com',
        username: 'Regular User',
        password: 'user123',
        isAdmin: false,
        isPremium: false
      });
      console.log('✅ Regular user created:', user.email);
      console.log('   Referral Code:', user.referralCode);
    } else {
      console.log('ℹ️  Regular user already exists');
    }

    console.log('\n🎉 Demo users seeded!');
    console.log('\nDemo Accounts:');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('Admin Account:');
    console.log('  Email: admin@vpreme.com');
    console.log('  Password: admin123');
    console.log('  Features: Admin Console, Premium Access');
    console.log('\nRegular User Account:');
    console.log('  Email: user@vpreme.com');
    console.log('  Password: user123');
    console.log('  Features: Standard Dashboard');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
  } catch (error) {
    console.error('Error seeding users:', error);
    throw error;
  }
};
