import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  TrainFront,
  Smartphone,
  ShieldCheck,
  ArrowRight,
  RefreshCw,
  Lock,
  Mail,
  Sparkles,
  Zap,
  CheckCircle2,
  Bus,
  Plane,
} from 'lucide-react';
import api from '../services/api';
import { isFirebaseConfigured, signInWithGooglePopup } from '../services/firebase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function LoginPage() {
  const [tab, setTab] = useState('email'); // 'email' | 'google' | 'otp'
  const [isSignUp, setIsSignUp] = useState(false);

  // Email/Password state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');

  // OTP state
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpStep, setOtpStep] = useState('phone');
  const [resendTimer, setResendTimer] = useState(0);

  const [loading, setLoading] = useState(false);
  const [authConfig, setAuthConfig] = useState({ twilioReady: false, firebaseConfigured: false });

  const { loginWithSession, user } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    if (user) {
      navigate(user.role === 'admin' ? '/admin' : '/', { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    api
      .get('/auth/config')
      .then((res) => setAuthConfig(res.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const timer = setTimeout(() => setResendTimer((t) => t - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendTimer]);

  const handleEmailAuth = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const endpoint = isSignUp ? '/auth/register' : '/auth/login';
      const payload = isSignUp
        ? { name: fullName.trim(), email: email.trim(), password }
        : { email: email.trim(), password };
      const res = await api.post(endpoint, payload);
      loginWithSession(res.data.token, res.data.user);
      addToast(isSignUp ? 'Account created! Welcome to SeatSync.' : 'Signed in successfully!', 'success');
      navigate('/', { replace: true });
    } catch (err) {
      addToast(err.response?.data?.error || 'Authentication failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async (e) => {
    if (e) e.preventDefault();
    const cleaned = phone.replace(/\D/g, '');
    if (cleaned.length < 10) {
      addToast('Please enter a valid 10-digit mobile number.', 'error');
      return;
    }

    setLoading(true);
    try {
      const formatted = cleaned.length === 10 ? `+91${cleaned}` : `+${cleaned}`;
      const res = await api.post('/auth/send-otp', { phone: formatted });
      setOtpStep('verify');
      setResendTimer(30);
      addToast(res.data.message || 'OTP sent via Twilio SMS!', 'success');
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to send OTP', 'error', 6000);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(otp.trim())) {
      addToast('Enter the 6-digit OTP.', 'error');
      return;
    }

    setLoading(true);
    try {
      const cleaned = phone.replace(/\D/g, '');
      const formatted = cleaned.length === 10 ? `+91${cleaned}` : `+${cleaned}`;
      const res = await api.post('/auth/verify-otp', {
        phone: formatted,
        otp: otp.trim(),
        name: fullName.trim() || undefined,
      });
      loginWithSession(res.data.token, res.data.user);
      addToast('Welcome to SeatSync!', 'success');
      navigate('/', { replace: true });
    } catch (err) {
      addToast(err.response?.data?.error || 'Invalid or expired OTP', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    try {
      const { idToken } = await signInWithGooglePopup();
      const res = await api.post('/auth/google', { idToken });
      loginWithSession(res.data.token, res.data.user);
      addToast('Signed in with Google!', 'success');
      navigate('/', { replace: true });
    } catch (err) {
      addToast(err.response?.data?.error || err.message || 'Google Sign-In failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between relative overflow-hidden">
      {/* Top Bar */}
      <header className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between relative z-20">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-600 to-emerald-600 flex items-center justify-center shadow-md shadow-teal-600/20">
            <TrainFront className="w-5 h-5 text-white" />
          </div>
          <span className="font-bold text-xl tracking-tight text-slate-900">SeatSync</span>
          <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-teal-50 text-teal-700 border border-teal-200">
            IRCTC & Transit Engine
          </span>
        </div>

        <Link
          to="/admin/login"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 shadow-sm transition-all"
        >
          <Lock className="w-3.5 h-3.5 text-teal-600" />
          <span>Admin</span>
        </Link>
      </header>

      {/* Main Split Content */}
      <main className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center relative z-10">
        {/* Left Hero + Animated Transit Track + Promo Ads */}
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
            <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
            <span>Authorized-Style Tatkal & Multi-Leg Seat Allocation</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold text-slate-900 tracking-tight leading-tight">
            Confirmed Train, Bus & Flight Tickets in{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-teal-600 to-emerald-600">
              Real Time
            </span>
          </h1>

          <p className="text-sm sm:text-base text-slate-600 max-w-xl leading-relaxed">
            Built with Redis Atomic Lua Locks & PostgreSQL ACID row-level locking so two users can
            never double-book the same berth—even during 1,000-user Tatkal flash spikes.
          </p>

          {/* Live Animated Transit Track */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm max-w-xl">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600 mb-2">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Live Network Sync Active
              </span>
              <span className="font-mono text-teal-700">Pune → Nashik → Surat → Ahmedabad</span>
            </div>
            <div className="relative h-10 bg-slate-100 rounded-xl overflow-hidden border border-slate-200 flex items-center px-3">
              <div className="absolute inset-x-4 border-t-2 border-dashed border-slate-300" />
              <div className="relative z-10 flex items-center gap-2 animate-travel-track">
                <div className="w-8 h-8 rounded-lg bg-teal-600 text-white flex items-center justify-center shadow">
                  <TrainFront className="w-4 h-4" />
                </div>
                <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow">
                  <Bus className="w-3.5 h-3.5" />
                </div>
                <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow">
                  <Plane className="w-3.5 h-3.5" />
                </div>
              </div>
            </div>
          </div>

          {/* ConfirmTkt-Style Offers & Promo Ads */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-xl">
            <div className="bg-gradient-to-br from-teal-600 to-emerald-600 text-white rounded-2xl p-3.5 shadow-sm">
              <div className="text-[10px] font-bold uppercase tracking-wider text-teal-100">
                Promo Code
              </div>
              <div className="font-mono text-base font-extrabold mt-0.5">FIRST50</div>
              <div className="text-[11px] text-teal-50 mt-1">Flat ₹50 OFF on first booking</div>
            </div>
            <div className="bg-gradient-to-br from-indigo-600 to-violet-600 text-white rounded-2xl p-3.5 shadow-sm">
              <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-100">
                Tatkal Special
              </div>
              <div className="font-mono text-base font-extrabold mt-0.5">TATKAL0</div>
              <div className="text-[11px] text-indigo-50 mt-1">₹0 Convenience Fee on Tatkal</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-sm">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-amber-700">
                <Zap className="w-3 h-3" /> Guarantee
              </div>
              <div className="font-bold text-sm text-slate-900 mt-0.5">₹1 Travel Cover</div>
              <div className="text-[11px] text-slate-500 mt-1">₹10 Lakh IRCTC-style insurance</div>
            </div>
          </div>
        </div>

        {/* Right Auth Card */}
        <div className="lg:col-span-5">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {tab === 'email' ? (isSignUp ? 'Create Account' : 'Passenger Sign In') : 'Quick Sign In'}
                </h2>
                <p className="text-xs text-slate-500">
                  Access live bookings, PNR tracking & Gmail e-tickets
                </p>
              </div>
            </div>

            {/* 3 Auth Tabs */}
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200 mb-5">
              <button
                type="button"
                onClick={() => setTab('email')}
                className={`py-2 px-2 rounded-lg text-xs font-bold transition-all ${
                  tab === 'email'
                    ? 'bg-white text-teal-700 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Email
              </button>
              <button
                type="button"
                onClick={() => setTab('google')}
                className={`py-2 px-2 rounded-lg text-xs font-bold transition-all ${
                  tab === 'google'
                    ? 'bg-white text-teal-700 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Google
              </button>
              <button
                type="button"
                onClick={() => setTab('otp')}
                className={`py-2 px-2 rounded-lg text-xs font-bold transition-all ${
                  tab === 'otp'
                    ? 'bg-white text-teal-700 shadow-sm'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Mobile OTP
              </button>
            </div>

            {tab === 'email' ? (
              <form onSubmit={handleEmailAuth} className="space-y-3.5">
                {isSignUp && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Aarav Sharma"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@gmail.com"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min. 6 characters"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-bold text-sm shadow-lg shadow-teal-600/20 transition-all"
                >
                  <Mail className="w-4 h-4" />
                  <span>
                    {loading
                      ? 'Please wait...'
                      : isSignUp
                      ? 'Create SeatSync Account'
                      : 'Sign In to Book'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => setIsSignUp((v) => !v)}
                    className="text-xs font-semibold text-teal-700 hover:underline"
                  >
                    {isSignUp
                      ? 'Already have an account? Sign In'
                      : "Don't have an account? Create one"}
                  </button>
                </div>
              </form>
            ) : tab === 'google' ? (
              <div className="space-y-4">
                <p className="text-xs text-slate-600 leading-relaxed">
                  One-tap sign in with your Google account via Firebase Authentication.
                </p>

                <button
                  type="button"
                  disabled={loading || !isFirebaseConfigured}
                  onClick={handleGoogleSignIn}
                  className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-sm shadow-md transition-all"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                  <span>{loading ? 'Signing in...' : 'Continue with Google'}</span>
                </button>
              </div>
            ) : otpStep === 'phone' ? (
              <form onSubmit={handleSendOtp} className="space-y-4">
                {!authConfig.twilioReady && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
                    Twilio SMS requires <code>TWILIO_PHONE_NUMBER</code> on Render. You can use{' '}
                    <strong>Email</strong> or <strong>Google</strong> tabs right now!
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mobile Number
                  </label>
                  <div className="flex">
                    <span className="inline-flex items-center px-3.5 rounded-l-xl border border-r-0 border-slate-200 bg-slate-100 text-slate-700 text-sm font-mono">
                      +91
                    </span>
                    <input
                      type="tel"
                      required
                      maxLength={10}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                      placeholder="9876543210"
                      className="flex-1 px-3.5 py-2.5 rounded-r-xl bg-slate-50 border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-bold text-sm shadow-lg shadow-teal-600/20 transition-all"
                >
                  <Smartphone className="w-4 h-4" />
                  <span>{loading ? 'Sending SMS...' : 'Send 6-Digit SMS OTP'}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-slate-700">
                      OTP sent to +91 {phone}
                    </label>
                    <button
                      type="button"
                      onClick={() => setOtpStep('phone')}
                      className="text-xs text-teal-700 font-semibold"
                    >
                      Change
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                    placeholder="••••••"
                    className="w-full px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-center text-xl font-mono tracking-[0.4em]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{loading ? 'Verifying...' : 'Verify & Sign In'}</span>
                </button>
                <div className="text-center">
                  <button
                    type="button"
                    disabled={resendTimer > 0}
                    onClick={() => handleSendOtp()}
                    className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800 disabled:opacity-50"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{resendTimer > 0 ? `Resend in ${resendTimer}s` : 'Resend OTP'}</span>
                  </button>
                </div>
              </form>
            )}

            <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-center gap-2 text-[11px] text-slate-500">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>JWT Protected • Scrypt Hashed • Zero Double-Bookings</span>
            </div>
          </div>
        </div>
      </main>

      <footer className="max-w-7xl mx-auto w-full px-4 py-4 text-center text-xs text-slate-400">
        SeatSync Real-Time Transit Engine • Built with React, Node.js, Socket.io, Supabase & Redis
      </footer>
    </div>
  );
}
