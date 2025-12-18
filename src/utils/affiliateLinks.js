const AMAZON_ASSOCIATE_TAG = process.env.AMAZON_ASSOCIATE_TAG || '0999-22';

export function generateAffiliateUrl(asin) {
  return `https://www.amazon.com/dp/${asin}?tag=${AMAZON_ASSOCIATE_TAG}`;
}

export function isSearchUrl(url) {
  return url.includes('/s?k=') || url.includes('/s?') || url.includes('field-keywords=');
}

export function extractAsinFromUrl(url) {
  const patterns = [
    /\/dp\/([A-Z0-9]{10})/,
    /\/gp\/product\/([A-Z0-9]{10})/,
    /\/product\/([A-Z0-9]{10})/,
    /\?asin=([A-Z0-9]{10})/,
    /\/([A-Z0-9]{10})(?:\/|\?|$)/
  ];

  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match && match[1]) {
      return match[1];
    }
  }

  return null;
}

export function isValidAmazonUrl(url) {
  try {
    const urlObj = new URL(url);
    const validDomains = ['amazon.com', 'www.amazon.com', 'smile.amazon.com'];
    return validDomains.some(domain => urlObj.hostname.endsWith(domain));
  } catch {
    return false;
  }
}

export function validateAsin(asin) {
  return /^[A-Z0-9]{10}$/.test(asin);
}

export function ensureAffiliateTag(url) {
  if (!url.includes('tag=')) {
    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}tag=${AMAZON_ASSOCIATE_TAG}`;
  }

  return url.replace(/tag=[^&]+/, `tag=${AMAZON_ASSOCIATE_TAG}`);
}
