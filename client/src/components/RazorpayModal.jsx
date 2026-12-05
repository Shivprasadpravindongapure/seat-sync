import React, { useState } from 'react';
import { X, ShieldCheck, Smartphone, CreditCard, Landmark, Wallet, Loader2, Lock } from 'lucide-react';

export default function RazorpayModal({
  open,
  amount,
  busName,
  busNumber,
  seatNumber,
  onSuccess,
  onClose,
}) {
  const [method, setMethod] = useState('UPI');
  const [upiId, setUpiId] = useState('passenger@okaxis');
  const [cardNumber, setCardNumber] = useState('4242 •••• •••• 4242');
  const [processing, setProcessing] = useState(false);

  if (!open) return null;

  const handlePay = (e) => {
    e.preventDefault();
    setProcessing(true);
    setTimeout(() => {
      const paymentId = `pay_${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
      setProcessing(false);
      onSuccess({ paymentMethod: method, paymentId });
    }, 1100);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-white text-slate-900 rounded-2xl overflow-hidden shadow-2xl border border-slate-200">
        {/* Razorpay-style Header */}
        <div className="bg-gradient-to-r from-indigo-700 to-blue-600 p-5 text-white flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-white/20 flex items-center justify-center font-bold text-sm">
                S
              </div>
              <span className="font-bold text-base">SeatSync Pay</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-400/20 text-emerald-100 border border-emerald-300/30">
                Razorpay Test
              </span>
            </div>
            <p className="text-xs text-blue-100 mt-1">
              {busName} ({busNumber}) • Seat {seatNumber}
            </p>
          </div>
          <div className="text-right">
            <div className="text-xl font-bold font-mono">₹{amount}</div>
            <button
              type="button"
              onClick={onClose}
              disabled={processing}
              className="text-xs text-blue-100 hover:text-white inline-flex items-center gap-1 mt-1"
            >
              <X className="w-3.5 h-3.5" /> Cancel
            </button>
          </div>
        </div>

        {/* Payment Method Tabs */}
        <div className="grid grid-cols-4 border-b border-slate-200 bg-slate-50 text-xs font-semibold">
          {[
            { id: 'UPI', label: 'UPI', icon: Smartphone },
            { id: 'CARD', label: 'Card', icon: CreditCard },
            { id: 'NETBANKING', label: 'Bank', icon: Landmark },
            { id: 'WALLET', label: 'Wallet', icon: Wallet },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setMethod(item.id)}
                className={`flex flex-col items-center gap-1 py-3 border-b-2 transition-colors ${
                  method === item.id
                    ? 'border-indigo-600 text-indigo-700 bg-white'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handlePay} className="p-5 space-y-4">
          {method === 'UPI' && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                UPI ID / VPA
              </label>
              <input
                type="text"
                required
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <p className="text-[11px] text-slate-500 mt-1.5">
                Instant UPI Intent / Collect simulation
              </p>
            </div>
          )}

          {method === 'CARD' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Card Number
                </label>
                <input
                  type="text"
                  required
                  value={cardNumber}
                  onChange={(e) => setCardNumber(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  defaultValue="12/29"
                  className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                />
                <input
                  type="password"
                  defaultValue="424"
                  className="px-3.5 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
            </div>
          )}

          {method === 'NETBANKING' && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Select Bank
              </label>
              <select className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm">
                <option>HDFC Bank</option>
                <option>ICICI Bank</option>
                <option>State Bank of India (SBI)</option>
                <option>Axis Bank</option>
              </select>
            </div>
          )}

          {method === 'WALLET' && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                Select Wallet
              </label>
              <select className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm">
                <option>Amazon Pay</option>
                <option>PhonePe Wallet</option>
                <option>Paytm Postpaid</option>
              </select>
            </div>
          )}

          <button
            type="submit"
            disabled={processing}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-70 text-white font-semibold text-sm shadow-lg transition-all"
          >
            {processing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Authorizing with Bank...</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" />
                <span>Pay ₹{amount} Securely</span>
              </>
            )}
          </button>

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>256-bit Encrypted • Idempotency-Key Protected</span>
          </div>
        </form>
      </div>
    </div>
  );
}
