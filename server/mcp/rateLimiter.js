import { getConfig } from './config.js';

const buckets = new Map();

function getBucket(name) {
  if (!buckets.has(name)) {
    const limits = getConfig().rateLimit[name];
    if (!limits) throw new Error(`Unknown rate-limit bucket: ${name}`);
    buckets.set(name, {
      tokens: limits.maxTokens,
      maxTokens: limits.maxTokens,
      refillRate: limits.refillPerMinute / 60,
      lastRefill: Date.now(),
    });
  }
  return buckets.get(name);
}

function refill(bucket) {
  const now = Date.now();
  const elapsed = (now - bucket.lastRefill) / 1000;
  bucket.tokens = Math.min(bucket.maxTokens, bucket.tokens + elapsed * bucket.refillRate);
  bucket.lastRefill = now;
}

export function checkRateLimit(bucketName) {
  const bucket = getBucket(bucketName);
  refill(bucket);

  if (bucket.tokens < 1) {
    const waitSeconds = Math.ceil((1 - bucket.tokens) / bucket.refillRate);
    throw new RateLimitError(bucketName, waitSeconds);
  }

  bucket.tokens -= 1;
}

export class RateLimitError extends Error {
  constructor(bucket, retryAfterSeconds) {
    super(`Rate limit exceeded for ${bucket} tools. Retry after ${retryAfterSeconds} seconds.`);
    this.name = 'RateLimitError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
