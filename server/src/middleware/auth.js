const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'seatsync-dev-fallback-secret-change-me';

function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      phone: user.phone || null,
      email: user.email || null,
      name: user.name || null,
      role: user.role || 'user',
    },
    JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies.seatsync_token) {
    return req.cookies.seatsync_token;
  }
  return null;
}

function isLoadTestRequest(req) {
  if (process.env.NODE_ENV !== 'development') return false;
  const expectedSecret = process.env.LOAD_TEST_SECRET || 'seatsync-k6-dev-secret';
  const providedSecret = req.headers['x-k6-load-test'];
  return Boolean(providedSecret && providedSecret === expectedSecret && req.headers['x-test-user-id']);
}

function authenticate(req, res, next) {
  if (isLoadTestRequest(req)) {
    req.user = {
      id: String(req.headers['x-test-user-id']),
      name: `LoadTest-${req.headers['x-test-user-id']}`,
      role: 'user',
      isLoadTest: true,
    };
    return next();
  }

  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = {
      id: decoded.sub,
      phone: decoded.phone,
      email: decoded.email,
      name: decoded.name,
      role: decoded.role || 'user',
    };
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin privileges required.' });
  }
  return next();
}

module.exports = {
  signToken,
  authenticate,
  requireAdmin,
  isLoadTestRequest,
};
