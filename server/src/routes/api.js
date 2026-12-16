const express = require('express');
const { authenticate, requireAdmin } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimiter');
const authController = require('../controllers/authController');
const seatController = require('../controllers/seatController');
const bookingController = require('../controllers/bookingController');
const adminController = require('../controllers/adminController');
const partnerController = require('../controllers/partnerController');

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
router.post('/auth/register', authController.registerEmail);
router.post('/auth/login', authController.loginEmail);
router.post('/auth/admin-login', authController.adminLogin);
router.post('/auth/demo-token', authController.demoToken);
router.post('/auth/logout', authController.logout);
router.get('/auth/me', authenticate, authController.getMe);

// Transit & Seat routes
router.get('/stations', authenticate, seatController.getStations);
router.get('/buses/search', authenticate, seatController.searchBuses);
router.get('/seats', authenticate, seatController.getSeats);
router.post('/seats/hold', authenticate, apiLimiter, seatController.holdSeat);
router.delete('/seats/hold', authenticate, seatController.releaseHold);
router.post('/waitlist/join', authenticate, seatController.joinWaitlist);

// Booking, PNR, Cancel & Audit routes
router.post('/bookings/confirm', authenticate, apiLimiter, bookingController.confirmBooking);
router.get('/bookings/my', authenticate, bookingController.getMyBookings);
router.get('/bookings/pnr/:pnr', authenticate, bookingController.getBookingByPnr);
router.post('/bookings/:id/cancel', authenticate, bookingController.cancelBooking);
router.post('/bookings/:id/email-ticket', authenticate, bookingController.emailTicket);
router.get('/bookings/logs', authenticate, bookingController.getBookingLogs);
router.post('/admin/reset', authenticate, bookingController.resetDemo);

// Partner / Vehicle Owner routes (any authenticated user can list their vehicle)
router.get('/partner/vehicles', authenticate, partnerController.getPartnerVehicles);
router.post('/partner/vehicles', authenticate, partnerController.createPartnerVehicle);

// Admin Management routes (Protected by requireAdmin)
router.get('/admin/overview', authenticate, requireAdmin, adminController.getAdminOverview);
router.post('/admin/routes', authenticate, requireAdmin, adminController.createRoute);
router.post('/admin/routes/:routeId/stations', authenticate, requireAdmin, adminController.upsertStation);
router.post('/admin/buses', authenticate, requireAdmin, adminController.createBus);
router.patch('/admin/buses/:id', authenticate, requireAdmin, adminController.updateBus);
router.delete('/admin/buses/:id', authenticate, requireAdmin, adminController.deleteBus);
router.put('/admin/policies', authenticate, requireAdmin, adminController.updatePolicies);

module.exports = router;
