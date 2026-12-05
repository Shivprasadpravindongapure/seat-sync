require('dotenv').config();
const Redis = require('ioredis');

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
const isTls = redisUrl.startsWith('rediss://');

function createRedisClient(name) {
  const client = new Redis(redisUrl, {
    tls: isTls ? { rejectUnauthorized: false } : undefined,
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    retryStrategy(times) {
      return Math.min(times * 200, 3000);
    },
  });

  client.on('connect', () => console.log(`[Redis:${name}] Connected`));
  client.on('error', (err) => console.error(`[Redis:${name}] Error:`, err.message));
  return client;
}

const redis = createRedisClient('main');
const redisSubscriber = createRedisClient('subscriber');

// Lua script: Atomically check all legs for a seat and lock them if all are free
const HOLD_LEGS_LUA = `
  for i = 1, #KEYS do
    if redis.call('EXISTS', KEYS[i]) == 1 then
      return 0
    end
  end
  local userId = ARGV[1]
  local ttl = tonumber(ARGV[2])
  for i = 1, #KEYS do
    redis.call('SET', KEYS[i], userId, 'EX', ttl)
  end
  return 1
`;

// Lua script: Atomically verify ownership of all legs and delete them
const RELEASE_LEGS_LUA = `
  local userId = ARGV[1]
  for i = 1, #KEYS do
    local owner = redis.call('GET', KEYS[i])
    if owner and owner ~= userId then
      return 0
    end
  end
  for i = 1, #KEYS do
    redis.call('DEL', KEYS[i])
  end
  return 1
`;

function getHoldKeys(seatId, fromOrder, toOrder) {
  const keys = [];
  for (let leg = Number(fromOrder); leg < Number(toOrder); leg += 1) {
    keys.push(`hold:seat:${seatId}:leg:${leg}-${leg + 1}`);
  }
  return keys;
}

function parseHoldKey(key) {
  const match = /^hold:seat:(\d+):leg:(\d+)-(\d+)$/.exec(key);
  if (!match) return null;
  return {
    seatId: Number(match[1]),
    fromOrder: Number(match[2]),
    toOrder: Number(match[3]),
  };
}

async function initKeyspaceNotifications(io) {
  try {
    await redis.config('SET', 'notify-keyspace-events', 'Ex');
    console.log('[Redis] Enabled notify-keyspace-events = Ex');
  } catch (err) {
    console.warn('[Redis] Could not run CONFIG SET notify-keyspace-events (managed Redis may require enabling it in dashboard):', err.message);
  }

  await redisSubscriber.subscribe('__keyevent@0__:expired');
  redisSubscriber.on('message', (channel, expiredKey) => {
    if (channel !== '__keyevent@0__:expired') return;
    const parsed = parseHoldKey(expiredKey);
    if (!parsed) return;
    if (io) {
      io.emit('seat_updated', {
        seatId: parsed.seatId,
        fromOrder: parsed.fromOrder,
        toOrder: parsed.toOrder,
        status: 'AVAILABLE',
        reason: 'HOLD_EXPIRED',
      });
    }
  });
}

module.exports = {
  redis,
  redisSubscriber,
  HOLD_LEGS_LUA,
  RELEASE_LEGS_LUA,
  getHoldKeys,
  parseHoldKey,
  initKeyspaceNotifications,
};
