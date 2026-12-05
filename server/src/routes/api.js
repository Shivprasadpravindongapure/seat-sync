const express = require('express');
const { authenticate } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimiter');
const authController = require('../controllers/authController');
const seatController = require('../controllers/seatController');
const bookingController = require('../controllers/bookingController');

const router = express.Router();

const apiLimiter = createRateLimiter({
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60000),
  maxRequests: Number(process.env.RATE_LIMIT_MAX_REQUESTS || 100),
  prefix: 'rl:api',
});

// Auth routes
router.get('/auth/config', authController.getAuthConfig);
router.post('/auth/send-otp', authController.sendOtp);
router.post('/auth/verify-otp', authController.verifyOtp);
router.post('/auth/google', authController.googleSignIn);
router.post('/auth/demo-token', authController.demoToken);
router.post('/auth/logout', authController.logout);
router.get('/auth/me', authenticate, authController.getMe);

// Transit & Seat routes
router.get('/stations', authenticate, seatController.getStations);
router.get('/seats', authenticate, seatController.getSeats);
router.post('/seats/hold', authenticate, apiLimiter, seatController.holdSeat);
router.delete('/seats/hold', authenticate, seatController.releaseHold);

// Booking & Audit routes
router.post('/bookings/confirm', authenticate, apiLimiter, bookingController.confirmBooking);
router.get('/bookings/logs', authenticate, bookingController.getBookingLogs);
router.post('/admin/reset', authenticate, bookingController.resetDemo);

module.exports = router;
