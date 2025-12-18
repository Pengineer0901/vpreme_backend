# VPREME Backend API

Express.js + MongoDB backend for VPREME Amazon Price Tracker with Amazon Associate ID: **0999-22**

## Features

- ✅ Amazon Associate tracking with ID: 0999-22
- ✅ All affiliate links include tracking tag for sales/clicks
- ✅ Product tracking from Amazon URLs
- ✅ Price history tracking
- ✅ Guest user support (no auth required)
- ✅ RESTful API design
- ✅ MongoDB for data persistence

## Quick Start

### 1. Install Dependencies
```bash
cd backend
npm install
```

### 2. Setup Environment
```bash
cp .env.example .env
```

Edit `.env`:
```env
PORT=5000
NODE_ENV=development
MONGODB_URI=mongodb://localhost:27017/vpreme
CLIENT_URL=http://localhost:5173
AMAZON_ASSOCIATE_TAG=0999-22
```

### 3. Start MongoDB
```bash
# macOS
brew services start mongodb-community

# Linux
sudo systemctl start mongodb

# Windows
net start MongoDB
```

### 4. Run Server
```bash
npm run dev
```

Server runs at: **http://localhost:5000**

## API Endpoints

### Products

#### Get All Products
```
GET /api/products
Query: ?page=1&limit=20&sort=-createdAt
```

#### Get Featured Products (Best Deals)
```
GET /api/products/featured
```

#### Get Tracked Products
```
GET /api/products/tracked?user_id=guest
```

#### Track Product from URL
```
POST /api/products/track
Body: {
  "url": "https://www.amazon.com/dp/B08N5WRWNW",
  "user_id": "guest"
}
```

#### Untrack Product
```
DELETE /api/products/:productId/untrack
Body: {
  "user_id": "guest"
}
```

#### Get Product by ID
```
GET /api/products/:id
```

#### Get Price History
```
GET /api/products/:id/price-history
```

## Affiliate Link Format

All product links automatically include your Amazon Associate tag:
```
https://www.amazon.com/dp/{ASIN}?tag=0999-22
```

## Data Source

- Products are fetched through **Affiliate.com** which uses Amazon's official API
- Your Amazon Associate ID (0999-22) is added to all links for tracking
- Sales and clicks are tracked to your Amazon Associate account

## Frontend Integration

### Example Usage

```javascript
// Track product from URL
const response = await fetch('http://localhost:5000/api/products/track', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    url: 'https://www.amazon.com/dp/B08N5WRWNW',
    user_id: 'guest'
  })
});

const data = await response.json();
console.log(data.data.product.affiliate_url); // Has tag=0999-22
```

### Get Featured Products
```javascript
const response = await fetch('http://localhost:5000/api/products/featured');
const data = await response.json();
// All products have affiliate_url with your tracking tag
```

### Get User's Tracked Products
```javascript
const response = await fetch('http://localhost:5000/api/products/tracked?user_id=guest');
const data = await response.json();
// Returns user's tracked products
```

## Database Schema

### Product Model
```javascript
{
  asin: String (unique),
  title: String,
  thumbnail_url: String,
  current_price: Number,
  original_price: Number,
  price_change_percent: Number,
  price_history: [{ price, timestamp }],
  affiliate_url: String, // Includes tag=0999-22
  amazon_url: String,
  insight_text: String,
  is_active: Boolean
}
```

### TrackedProduct Model
```javascript
{
  user_id: String,
  product_id: ObjectId (ref: Product),
  target_price: Number,
  alert_enabled: Boolean,
  price_when_tracked: Number,
  is_active: Boolean
}
```

## Testing

### Health Check
```bash
curl http://localhost:5000/api/health
```

### Track a Product
```bash
curl -X POST http://localhost:5000/api/products/track \
  -H "Content-Type: application/json" \
  -d '{"url":"https://www.amazon.com/dp/B08N5WRWNW","user_id":"guest"}'
```

### Get Featured Products
```bash
curl http://localhost:5000/api/products/featured
```

## Important Notes

1. **Amazon Associate ID**: All links include `tag=0999-22` automatically
2. **Affiliate.com Integration**: Backend connects through Affiliate.com for Amazon data
3. **Guest Support**: No authentication required - users tracked by `user_id`
4. **ASIN Extraction**: Automatically extracts ASIN from any Amazon URL format
5. **Price Tracking**: Products update price history for trend analysis

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| PORT | Server port | 5000 |
| MONGODB_URI | MongoDB connection string | mongodb://localhost:27017/vpreme |
| CLIENT_URL | Frontend URL for CORS | http://localhost:5173 |
| AMAZON_ASSOCIATE_TAG | Your Amazon Associate ID | 0999-22 |
| NODE_ENV | Environment | development |

## Troubleshooting

### MongoDB Connection Issues
```bash
# Check MongoDB status
brew services list  # macOS
sudo systemctl status mongodb  # Linux

# Test connection
mongosh
```

### Port Already in Use
```bash
lsof -ti:5000 | xargs kill -9
```

### Verify Affiliate Tag
```bash
curl http://localhost:5000/api/health
# Check "amazonAssociateTag": "0999-22"
```

## Production Deployment

1. Set `NODE_ENV=production`
2. Use MongoDB Atlas for database
3. Set secure `MONGODB_URI`
4. Update `CLIENT_URL` to your production domain
5. Ensure `AMAZON_ASSOCIATE_TAG=0999-22` is set

## Support

For issues with:
- Amazon Associate tracking → Check affiliate_url field includes `tag=0999-22`
- Product data → Verify Affiliate.com integration
- Database → Check MongoDB connection

Your Amazon Associate ID **0999-22** is correctly configured in all affiliate links! 🎉
