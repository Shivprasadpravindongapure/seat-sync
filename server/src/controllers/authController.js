const crypto = require('crypto');
const db = require('../config/db');
const { redis } = require('../config/redis');
const { signToken } = require('../middleware/auth');

let twilioClient = null;
function getTwilioClient() {
  if (twilioClient) return twilioClient;
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN } = process.env;
  if (TWILIO_ACCOUNT_SID && TWILIO_AUTH_TOKEN) {
    const twilio = require('twilio');
    twilioClient = twilio(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);
  }
  return twilioClient;
}

let firebaseApp = null;
function getFirebaseAuth() {
  const admin = require('firebase-admin');
  if (!firebaseApp) {
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
      firebaseApp = admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
      });
    } else if (
      process.env.FIREBASE_PROJECT_ID &&
      process.env.FIREBASE_CLIENT_EMAIL &&
      process.env.FIREBASE_PRIVATE_KEY
    ) {
      firebaseApp = admin.initializeApp({
        credential: admin.credential.cert({
          projectId: process.env.FIREBASE_PROJECT_ID,
          clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
          privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
        }),
      });
    } else {
      return null;
    }
  }
  return admin.auth(firebaseApp);
}

function normalizePhone(rawPhone) {
  const cleaned = String(rawPhone || '').replace(/[\s()-]/g, '');
  if (/^\d{10}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  if (/^\+\d{10,15}$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}

function isTwilioEnabled() {
  return (
    process.env.OTP_PROVIDER === 'twilio' &&
    Boolean(process.env.TWILIO_ACCOUNT_SID) &&
    Boolean(process.env.TWILIO_AUTH_TOKEN) &&
    Boolean(process.env.TWILIO_PHONE_NUMBER)
  );
}

function setAuthCookie(res, token) {
  res.cookie('seatsync_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

async function getAuthConfig(req, res) {
  const twilioReady = isTwilioEnabled();
  const firebaseReady = Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
      (process.env.FIREBASE_PROJECT_ID &&
        process.env.FIREBASE_CLIENT_EMAIL &&
        process.env.FIREBASE_PRIVATE_KEY)
  );

  return res.json({
    otpProvider: twilioReady ? 'twilio' : 'mock',
    firebaseConfigured: firebaseReady,
    nodeEnv: process.env.NODE_ENV || 'development',
  });
}

async function sendOtp(req, res) {
  const phone = normalizePhone(req.body.phone);
  if (!phone) {
    return res.status(400).json({ error: 'Invalid mobile number. Enter a 10-digit number or E.164 format (+91...).' });
  }

  try {
    const rlKey = `otp_rl:${phone}`;
    const attempts = await redis.incr(rlKey);
    if (attempts === 1) {
      await redis.expire(rlKey, 600); // 10 minutes
    }
    if (attempts > 3) {
      const ttl = await redis.ttl(rlKey);
      return res.status(429).json({
        error: `Too many OTP requests for ${phone}. Try again in ${Math.ceil((ttl > 0 ? ttl : 600) / 60)} minute(s).`,
        retryAfterSeconds: ttl > 0 ? ttl : 600,
      });
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    await redis.set(`otp:${phone}`, otp, 'EX', 300); // 5 minutes TTL

    if (isTwilioEnabled()) {
      try {
        const client = getTwilioClient();
        await client.messages.create({
          body: `Your SeatSync verification code is ${otp}. Valid for 5 minutes.`,
          from: process.env.TWILIO_PHONE_NUMBER,
          to: phone,
        });
        return res.json({
          success: true,
          mode: 'twilio',
          phone,
          expiresIn: 300,
          message: 'OTP sent via SMS.',
        });
      } catch (twilioErr) {
        console.warn('[Auth:sendOtp] Twilio SMS failed:', twilioErr.message);
        if (process.env.NODE_ENV !== 'development') {
          return res.status(502).json({ error: `Twilio SMS failed: ${twilioErr.message}` });
        }
        // In development, fall back to mock OTP banner so testing is never blocked
        return res.json({
          success: true,
          mode: 'mock',
          phone,
          expiresIn: 300,
          devOtp: otp,
          message: `Twilio SMS fallback (${twilioErr.message}). Use dev OTP shown.`,
        });
      }
    }

    console.log(`\n========================================`);
    console.log(`[SeatSync Mock OTP] Phone: ${phone} | OTP: ${otp} (Valid 5 min)`);
    console.log(`========================================\n`);

    return res.json({
      success: true,
      mode: 'mock',
      phone,
      expiresIn: 300,
      devOtp: otp,
      message: 'Mock OTP generated (configure Twilio credentials to send real SMS).',
    });
  } catch (err) {
    console.error('[Auth:sendOtp] Error:', err);
    return res.status(500).json({ error: 'Failed to send OTP' });
  }
}

async function verifyOtp(req, res) {
  const phone = normalizePhone(req.body.phone);
  const otp = String(req.body.otp || '').trim();
  const name = req.body.name ? String(req.body.name).trim().slice(0, 120) : null;

  if (!phone || !/^\d{6}$/.test(otp)) {
    return res.status(400).json({ error: 'Valid phone number and 6-digit OTP are required.' });
  }

  try {
    const storedOtp = await redis.get(`otp:${phone}`);
    if (!storedOtp || storedOtp !== otp) {
      return res.status(401).json({ error: 'Invalid or expired OTP.' });
    }

    await redis.del(`otp:${phone}`);

    const { rows } = await db.query(
      `INSERT INTO users (phone, name)
       VALUES ($1, COALESCE($2, $1))
       ON CONFLICT (phone) DO UPDATE
         SET name = COALESCE(NULLIF($2, ''), users.name)
       RETURNING id, phone, email, name, created_at`,
      [phone, name]
    );

    const user = rows[0];
    const token = signToken(user);
    setAuthCookie(res, token);

    return res.json({
      success: true,
      token,
      user,
    });
  } catch (err) {
    console.error('[Auth:verifyOtp] Error:', err);
    return res.status(500).json({ error: 'OTP verification failed' });
  }
}

async function googleSignIn(req, res) {
  const { idToken } = req.body;
  if (!idToken) {
    return res.status(400).json({ error: 'Firebase idToken is required.' });
  }

  const firebaseAuth = getFirebaseAuth();
  if (!firebaseAuth) {
    return res.status(503).json({
      error: 'Google Sign-In is not configured on the server yet. Add FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY to server/.env.',
    });
  }

  try {
    const decoded = await firebaseAuth.verifyIdToken(idToken);
    if (!decoded.email) {
      return res.status(400).json({ error: 'Google account has no verified email.' });
    }

    const { rows } = await db.query(
      `INSERT INTO users (email, name)
       VALUES ($1, $2)
       ON CONFLICT (email) DO UPDATE
         SET name = COALESCE(NULLIF($2, ''), users.name)
       RETURNING id, phone, email, name, created_at`,
      [decoded.email, decoded.name || decoded.email.split('@')[0]]
    );

    const user = rows[0];
    const token = signToken(user);
    setAuthCookie(res, token);

    return res.json({
      success: true,
      token,
      user,
    });
  } catch (err) {
    console.error('[Auth:googleSignIn] Error:', err.message);
    return res.status(401).json({ error: 'Invalid Google / Firebase ID token.' });
  }
}

async function demoToken(req, res) {
  if (process.env.NODE_ENV !== 'development') {
    return res.status(403).json({ error: 'Demo token endpoint is disabled in production.' });
  }

  const userId = String(req.body.userId || `demo-${crypto.randomUUID().slice(0, 8)}`);
  const name = String(req.body.name || userId);
  const user = { id: userId, name, phone: null, email: null };
  const token = signToken(user);
  setAuthCookie(res, token);

  return res.json({ success: true, token, user });
}

async function getMe(req, res) {
  return res.json({ user: req.user });
}

async function logout(req, res) {
  res.clearCookie('seatsync_token');
  return res.json({ success: true });
}

module.exports = {
  getAuthConfig,
  sendOtp,
  verifyOtp,
  googleSignIn,
  demoToken,
  getMe,
  logout,
};
