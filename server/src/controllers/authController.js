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

function isTwilioConfigured() {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_PHONE_NUMBER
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
  const firebaseReady = Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
      (process.env.FIREBASE_PROJECT_ID &&
        process.env.FIREBASE_CLIENT_EMAIL &&
        process.env.FIREBASE_PRIVATE_KEY)
  );

  return res.json({
    otpProvider: 'twilio',
    twilioReady: isTwilioConfigured(),
    firebaseConfigured: firebaseReady,
    nodeEnv: process.env.NODE_ENV || 'development',
  });
}

async function sendOtp(req, res) {
  const phone = normalizePhone(req.body.phone);
  if (!phone) {
    return res.status(400).json({ error: 'Invalid mobile number. Enter a 10-digit number or E.164 format (+91...).' });
  }

  if (!isTwilioConfigured()) {
    return res.status(503).json({
      error:
        'Twilio SMS is missing TWILIO_PHONE_NUMBER in server/.env. Claim a free trial phone number in Twilio Console and add it to send live SMS OTPs.',
    });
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

    const client = getTwilioClient();
    const message = await client.messages.create({
      body: `Your SeatSync verification code is ${otp}. Valid for 5 minutes.`,
      from: process.env.TWILIO_PHONE_NUMBER,
      to: phone,
    });

    return res.json({
      success: true,
      mode: 'twilio',
      sid: message.sid,
      phone,
      expiresIn: 300,
      message: `OTP sent via Twilio SMS to ${phone}.`,
    });
  } catch (err) {
    console.error('[Auth:sendOtp] Twilio Error:', err.message);
    return res.status(502).json({
      error: `Twilio SMS failed: ${err.message}`,
    });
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

    const user = { ...rows[0], role: 'user' };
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
      error: 'Google Sign-In is not configured on the server.',
    });
  }

  try {
    const decoded = await firebaseAuth.verifyIdToken(idToken);
    if (!decoded.email && !decoded.phone_number) {
      return res.status(400).json({ error: 'Firebase account has no verified email or phone.' });
    }

    let rows;
    if (decoded.email) {
      ({ rows } = await db.query(
        `INSERT INTO users (email, name)
         VALUES ($1, $2)
         ON CONFLICT (email) DO UPDATE
           SET name = COALESCE(NULLIF($2, ''), users.name)
         RETURNING id, phone, email, name, created_at`,
        [decoded.email, decoded.name || decoded.email.split('@')[0]]
      ));
    } else {
      ({ rows } = await db.query(
        `INSERT INTO users (phone, name)
         VALUES ($1, $2)
         ON CONFLICT (phone) DO UPDATE
           SET name = COALESCE(NULLIF($2, ''), users.name)
         RETURNING id, phone, email, name, created_at`,
        [decoded.phone_number, decoded.name || decoded.phone_number]
      ));
    }

    const user = { ...rows[0], role: 'user' };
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

async function adminLogin(req, res) {
  const adminId = String(req.body.adminId || '').trim();
  const password = String(req.body.password || '');

  const expectedId = process.env.ADMIN_ID || 'admin';
  const expectedPassword = process.env.ADMIN_PASSWORD || 'seatsync_admin_2026';

  if (adminId !== expectedId || password !== expectedPassword) {
    return res.status(401).json({ error: 'Invalid Admin ID or Password.' });
  }

  const adminUser = {
    id: `admin:${adminId}`,
    name: 'SeatSync Admin',
    role: 'admin',
    phone: null,
    email: null,
  };
  const token = signToken(adminUser);
  setAuthCookie(res, token);

  return res.json({
    success: true,
    token,
    user: adminUser,
  });
}

async function demoToken(req, res) {
  if (process.env.NODE_ENV !== 'development') {
    return res.status(403).json({ error: 'Demo token endpoint is disabled in production.' });
  }

  const userId = String(req.body.userId || `demo-${crypto.randomUUID().slice(0, 8)}`);
  const name = String(req.body.name || userId);
  const user = { id: userId, name, role: 'user', phone: null, email: null };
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
  adminLogin,
  demoToken,
  getMe,
  logout,
};
