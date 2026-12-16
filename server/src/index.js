require('dotenv').config();
const http = require('http');
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const { Server } = require('socket.io');

const db = require('./config/db');
const { redis, initKeyspaceNotifications } = require('./config/redis');
const apiRoutes = require('./routes/api');
const { setupSocketHandlers } = require('./sockets/socketHandler');

const app = express();
const server = http.createServer(app);

const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const corsOptions = {
  origin(origin, callback) {
    const cleanOrigin = origin ? origin.replace(/\/+$/, '') : origin;
    if (!cleanOrigin || allowedOrigins.includes(cleanOrigin)) {
      return callback(null, true);
    }
    return callback(new Error(`Origin ${origin} not allowed by CORS`));
  },
  credentials: true,
};

app.use(cors(corsOptions));
app.use(express.json());
app.use(cookieParser());

const io = new Server(server, {
  cors: corsOptions,
});
app.set('io', io);
setupSocketHandlers(io);

app.get('/health', async (req, res) => {
  const status = { ok: true, postgres: 'unknown', redis: 'unknown', timestamp: new Date().toISOString() };
  try {
    await db.query('SELECT 1');
    status.postgres = 'connected';
  } catch (err) {
    status.ok = false;
    status.postgres = `error: ${err.message}`;
  }

  try {
    const pong = await redis.ping();
    status.redis = pong === 'PONG' ? 'connected' : pong;
  } catch (err) {
    status.ok = false;
    status.redis = `error: ${err.message}`;
  }

  return res.status(status.ok ? 200 : 503).json(status);
});

app.use('/api', apiRoutes);

const PORT = Number(process.env.PORT || 5000);

server.listen(PORT, async () => {
  console.log(`[Server] SeatSync API + WebSocket listening on http://localhost:${PORT}`);
  try {
    await initKeyspaceNotifications(io);
  } catch (err) {
    console.warn('[Server] Keyspace notification setup warning:', err.message);
  }
});
