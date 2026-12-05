import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { TrainFront, Smartphone, ShieldCheck, ArrowRight, Sparkles, RefreshCw } from 'lucide-react';
import api from '../services/api';
import { isFirebaseConfigured, signInWithGooglePopup } from '../services/firebase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function LoginPage() {
  const [tab, setTab] = useState('otp'); // 'otp' | 'google'
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState('phone'); // 'phone' | 'verify'
  const [devOtpBanner, setDevOtpBanner] = useState(null);
  const [resendTimer, setResendTimer] = useState(0);
  const [loading, setLoading] = useState(false);
  const [authConfig, setAuthConfig] = useState({ otpProvider: 'mock', firebaseConfigured: false });

  const { loginWithSession, user } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    if (user) {
      navigate('/', { replace: true });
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
      setStep('verify');
      setResendTimer(30);
      if (res.data.mode === 'mock' && res.data.devOtp) {
        setDevOtpBanner(res.data.devOtp);
        addToast(`Dev Mock OTP: ${res.data.devOtp}`, 'info', 6000);
      } else {
        setDevOtpBanner(null);
        addToast('OTP sent via SMS!', 'success');
      }
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to send OTP', 'error');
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
        name: name.trim() || undefined,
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
      addToast(
        err.response?.data?.error || err.message || 'Google Sign-In failed',
        'error'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 relative overflow-hidden">
      {/* Subtle background glow */}
      <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[600px] h-[400px] bg-indigo-600/15 blur-[120px] rounded-full pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        {/* Logo */}
        <div className="flex flex-col items-center mb-8">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-xl shadow-indigo-500/25 mb-3">
            <TrainFront className="w-6 h-6 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">SeatSync</h1>
          <p className="text-sm text-slate-400 mt-1">
            Real-Time Multi-Leg Transit & Seat Allocation
          </p>
        </div>

        {/* Mode indicator */}
        {authConfig.otpProvider === 'mock' && (
          <div className="mb-4 px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center gap-2.5 text-xs text-amber-200">
            <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <strong>Dev Mock OTP Mode:</strong> OTPs are logged to server console & displayed
              here for instant testing.
            </span>
          </div>
        )}

        {/* Auth Card */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-2xl backdrop-blur-xl">
          {/* Tabs */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-950 rounded-xl border border-slate-800 mb-6">
            <button
              type="button"
              onClick={() => setTab('otp')}
              className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
                tab === 'otp'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Mobile OTP
            </button>
            <button
              type="button"
              onClick={() => setTab('google')}
              className={`py-2 px-3 rounded-lg text-xs font-semibold transition-all ${
                tab === 'google'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Google Sign-In
            </button>
          </div>

          {tab === 'otp' ? (
            step === 'phone' ? (
              <form onSubmit={handleSendOtp} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Passenger Name (Optional)
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Aarav Sharma"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/60"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Mobile Number
                  </label>
                  <div className="flex">
                    <span className="inline-flex items-center px-3.5 rounded-l-xl border border-r-0 border-slate-700/80 bg-slate-800/80 text-slate-300 text-sm font-mono">
                      +91
                    </span>
                    <input
                      type="tel"
                      required
                      maxLength={10}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                      placeholder="9876543210"
                      className="flex-1 px-3.5 py-2.5 rounded-r-xl bg-slate-950 border border-slate-700/80 text-sm text-white font-mono placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/60"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold text-sm shadow-lg shadow-indigo-600/25 transition-all"
                >
                  <Smartphone className="w-4 h-4" />
                  <span>{loading ? 'Sending OTP...' : 'Send 6-Digit OTP'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                {devOtpBanner && (
                  <div className="p-3 rounded-xl bg-indigo-500/15 border border-indigo-500/40 text-center">
                    <div className="text-[11px] uppercase tracking-wider text-indigo-300">
                      Dev Mock OTP
                    </div>
                    <div className="text-2xl font-mono font-bold text-white tracking-[0.25em] mt-1">
                      {devOtpBanner}
                    </div>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-slate-300">
                      Enter 6-Digit OTP sent to +91 {phone}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setStep('phone');
                        setOtp('');
                      }}
                      className="text-xs text-indigo-400 hover:text-indigo-300"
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
                    className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700/80 text-center text-xl font-mono tracking-[0.4em] text-white placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-indigo-500/60"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold text-sm shadow-lg shadow-emerald-600/25 transition-all"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{loading ? 'Verifying...' : 'Verify & Continue'}</span>
                </button>

                <div className="flex items-center justify-center pt-1">
                  <button
                    type="button"
                    disabled={resendTimer > 0 || loading}
                    onClick={() => handleSendOtp()}
                    className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white disabled:opacity-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>
                      {resendTimer > 0 ? `Resend OTP in ${resendTimer}s` : 'Resend OTP'}
                    </span>
                  </button>
                </div>
              </form>
            )
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-slate-400 leading-relaxed">
                Sign in with your Google account via Firebase Authentication to receive a SeatSync
                JWT session.
              </p>

              {!isFirebaseConfigured && (
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-400">
                  Firebase Web SDK keys (<code className="text-indigo-300">VITE_FIREBASE_*</code>)
                  are not set yet in <code className="text-indigo-300">client/.env</code>.
                </div>
              )}

              <button
                type="button"
                disabled={loading || !isFirebaseConfigured}
                onClick={handleGoogleSignIn}
                className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed text-slate-900 font-semibold text-sm transition-all"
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
          )}
        </div>
      </div>
    </div>
  );
}
