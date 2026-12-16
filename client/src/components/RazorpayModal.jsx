import React, { useState } from 'react';
import {
  X,
  ShieldCheck,
  Smartphone,
  CreditCard,
  Landmark,
  Wallet,
  Loader2,
  Lock,
  QrCode,
} from 'lucide-react';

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
    }, 1000);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-white text-slate-900 rounded-2xl overflow-hidden shadow-2xl border border-slate-200">
        {/* Header */}
        <div className="bg-gradient-to-r from-teal-600 to-emerald-600 p-5 text-white flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-white/20 flex items-center justify-center font-bold text-sm">
                S
              </div>
              <span className="font-bold text-base">SeatSync Pay</span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/20 text-white font-medium">
                Razorpay Test Mode
              </span>
            </div>
            <p className="text-xs text-teal-50 mt-1">
              {busName} ({busNumber}) • Seat {seatNumber}
            </p>
          </div>
          <div className="text-right">
            <div className="text-xl font-bold font-mono">₹{amount}</div>
            <button
              type="button"
              onClick={onClose}
              disabled={processing}
              className="text-xs text-teal-100 hover:text-white inline-flex items-center gap-1 mt-1"
            >
              <X className="w-3.5 h-3.5" /> Cancel
            </button>
          </div>
        </div>

        {/* Method Tabs */}
        <div className="grid grid-cols-4 border-b border-slate-200 bg-slate-50 text-xs font-semibold">
          {[
            { id: 'UPI', label: 'UPI / QR', icon: Smartphone },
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
                    ? 'border-teal-600 text-teal-700 bg-white'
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
            <div className="space-y-3">
              <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="w-16 h-16 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-800 shrink-0">
                  <QrCode className="w-12 h-12" />
                </div>
                <div className="text-xs text-slate-600">
                  <div className="font-bold text-slate-800">Scan UPI QR or Enter VPA</div>
                  <div className="mt-0.5">Supports GPay, PhonePe, Paytm, BHIM</div>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  UPI ID / VPA
                </label>
                <input
                  type="text"
                  required
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>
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
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-70 text-white font-semibold text-sm shadow-lg transition-all"
          >
            {processing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Verifying Payment...</span>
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
