const { redis } = require('../config/redis');
const { isLoadTestRequest } = require('./auth');

function createRateLimiter({ windowMs, maxRequests, prefix = 'rl:api' }) {
  const windowSec = Math.max(1, Math.ceil(windowMs / 1000));

  return async (req, res, next) => {
    if (isLoadTestRequest(req)) {
      return next();
    }

    try {
      const identifier = req.ip || req.headers['x-forwarded-for'] || 'unknown';
      const key = `${prefix}:${identifier}`;
      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, windowSec);
      }

      if (count > maxRequests) {
        const ttl = await redis.ttl(key);
        return res.status(429).json({
          error: 'Too many requests. Please slow down.',
          retryAfterSeconds: ttl > 0 ? ttl : windowSec,
        });
      }
      return next();
    } catch (err) {
      // Fail open if Redis is temporarily unreachable
      console.warn('[RateLimiter] Redis error, failing open:', err.message);
      return next();
    }
  };
}

module.exports = { createRateLimiter };
