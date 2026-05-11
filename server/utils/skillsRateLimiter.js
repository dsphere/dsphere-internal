/**
 * In-memory rate limiter for Skills Gateway (034 §6.3).
 * Keys by x-user-id only (IP 通常同一出口，按用户限流更合理).
 * 无 x-user-id 时不限流，请求会由后续逻辑返回 401。
 */
const WINDOW_MS = 60 * 1000;
const DEFAULT_MAX = 60;
const store = new Map();

function getKey(req) {
  const userId = req.headers['x-user-id'];
  if (userId && String(userId).trim()) return `user:${String(userId).trim()}`;
  return null;
}

/**
 * @param {Object} req - Express request
 * @param {number} [maxPerWindow=60] - max requests per window
 * @returns {{ allowed: boolean, remaining: number }}
 */
export function check(req, maxPerWindow = DEFAULT_MAX) {
  const key = getKey(req);
  if (!key) {
    return { allowed: true, remaining: maxPerWindow };
  }
  const now = Date.now();
  let list = store.get(key);
  if (!list) {
    list = [];
    store.set(key, list);
  }
  list.push(now);
  const cutoff = now - WINDOW_MS;
  const trimmed = list.filter((t) => t > cutoff);
  store.set(key, trimmed);
  if (trimmed.length > maxPerWindow) {
    return { allowed: false, remaining: 0 };
  }
  return { allowed: true, remaining: Math.max(0, maxPerWindow - trimmed.length) };
}

/**
 * Express middleware: 429 when over limit. Use after body parser.
 * @param {number} [maxPerWindow=60]
 */
export function middleware(maxPerWindow = DEFAULT_MAX) {
  return (req, res, next) => {
    const { allowed, remaining } = check(req, maxPerWindow);
    res.setHeader('X-RateLimit-Limit', String(maxPerWindow));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    if (!allowed) {
      res.setHeader('Retry-After', '60');
      return res.status(429).json({
        meta: { requestId: req.headers['x-request-id'] || null, skill: null, version: 'v1', timestamp: new Date().toISOString(), actor: {}, scope: {}, pagination: null, dataPolicy: { masked: [], notes: '' } },
        data: null,
        error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many requests, please try again later.', details: {} },
      });
    }
    next();
  };
}
