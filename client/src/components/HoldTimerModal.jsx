import React, { useState, useEffect } from 'react';
import { X, Clock, CreditCard, ShieldCheck, CopyCheck, Trash2, CheckCircle2, MapPin } from 'lucide-react';
import RazorpayModal from './RazorpayModal';

export default function HoldTimerModal({
  hold,
  onConfirm,
  onDoubleClickTest,
  onCancelHold,
  onClose,
  confirming,
  lastReceipt,
  cancellationPolicy,
}) {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [showGateway, setShowGateway] = useState(false);

  useEffect(() => {
    if (!hold) return;
    const updateTimer = () => {
      const remaining = Math.max(0, Math.floor((hold.expiresAt - Date.now()) / 1000));
      setSecondsLeft(remaining);
    };
    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [hold]);

  if (!hold) return null;

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <>
      <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/70 backdrop-blur-sm">
        <div className="w-full max-w-md bg-slate-900 border-l border-slate-800 h-full flex flex-col justify-between p-6 shadow-2xl overflow-y-auto">
          <div>
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
                  {hold.busNumber || 'Checkout'}
                </span>
                <h3 className="text-xl font-bold text-white mt-0.5">
                  Seat {hold.seatNumber} — {hold.busName}
                </h3>
              </div>
              <button
                onClick={onClose}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                aria-label="Close drawer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Countdown Banner */}
            <div
              className={`mt-5 p-4 rounded-xl border flex items-center justify-between ${
                secondsLeft <= 30
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-200'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Clock className="w-5 h-5 shrink-0" />
                <div>
                  <div className="text-xs font-medium opacity-80">Redis Hold TTL</div>
                  <div className="text-xs opacity-70">Auto-releases on expiry</div>
                </div>
              </div>
              <div className="font-mono text-2xl font-bold tracking-wider">
                {mins}:{secs}
              </div>
            </div>

            {/* Trip & Boarding Summary */}
            <div className="mt-5 space-y-2.5 bg-slate-950/70 border border-slate-800 rounded-xl p-4 text-xs">
              <div className="flex justify-between text-sm">
                <span className="text-slate-400">Route</span>
                <span className="font-semibold text-white">
                  {hold.fromStation} → {hold.toStation}
                </span>
              </div>
              <div className="flex items-start justify-between gap-2">
                <span className="text-slate-400 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-emerald-400" /> Boarding
                </span>
                <span className="text-emerald-300 text-right">{hold.pickupPoint}</span>
              </div>
              <div className="flex items-start justify-between gap-2">
                <span className="text-slate-400 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-amber-400" /> Dropping
                </span>
                <span className="text-amber-300 text-right">{hold.droppingPoint}</span>
              </div>

              <div className="pt-2 border-t border-slate-800 space-y-1">
                <div className="flex justify-between text-slate-400">
                  <span>Base Fare ({hold.toOrder - hold.fromOrder} leg)</span>
                  <span className="font-mono">₹{hold.baseFare}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>Convenience Fee + GST</span>
                  <span className="font-mono">
                    ₹{(hold.convenienceFee || 0) + (hold.gstAmount || 0)}
                  </span>
                </div>
                <div className="flex justify-between text-sm pt-1.5 border-t border-slate-800">
                  <span className="font-semibold text-white">Grand Total</span>
                  <span className="font-mono text-lg font-bold text-emerald-400">
                    ₹{hold.amount}
                  </span>
                </div>
              </div>
            </div>

            {/* Policy */}
            {cancellationPolicy && (
              <div className="mt-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-[11px] text-slate-400 leading-relaxed">
                <strong className="text-slate-300">Policy:</strong> {cancellationPolicy}
              </div>
            )}

            {/* Idempotency Key Info */}
            <div className="mt-3 p-3.5 rounded-xl bg-indigo-500/10 border border-indigo-500/25 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0 mt-0.5" />
              <div className="text-xs text-slate-300 leading-relaxed">
                Protected by <code className="text-indigo-300">Idempotency-Key</code> + PostgreSQL{' '}
                <code className="text-indigo-300">SELECT ... FOR UPDATE</code>.
              </div>
            </div>

            {lastReceipt && (
              <div className="mt-4 p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1.5">
                <div className="flex items-center gap-2 text-emerald-300 font-semibold text-sm">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>E-Ticket Confirmed!</span>
                </div>
                <div className="text-xs text-slate-300 font-mono break-all">
                  PNR: {lastReceipt.booking?.id}
                </div>
                {lastReceipt.booking?.payment_id && (
                  <div className="text-xs text-emerald-300 font-mono">
                    Payment: {lastReceipt.booking.payment_id} ({lastReceipt.booking.payment_method})
                  </div>
                )}
                {lastReceipt.doubleClickSummary && (
                  <div className="text-xs text-emerald-200 pt-1">
                    {lastReceipt.doubleClickSummary}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="space-y-3 pt-6 border-t border-slate-800 mt-6">
            <button
              type="button"
              disabled={confirming || secondsLeft === 0}
              onClick={() => setShowGateway(true)}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm shadow-lg shadow-indigo-600/25 transition-all"
            >
              <CreditCard className="w-4 h-4" />
              <span>{confirming ? 'Confirming...' : `Pay ₹${hold.amount} via Razorpay`}</span>
            </button>

            <button
              type="button"
              disabled={confirming || secondsLeft === 0}
              onClick={onDoubleClickTest}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-indigo-300 border border-indigo-500/30 font-medium text-xs transition-all"
            >
              <CopyCheck className="w-4 h-4" />
              <span>Test Double-Click (2x Rapid Pay)</span>
            </button>

            <button
              type="button"
              disabled={confirming}
              onClick={onCancelHold}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-transparent hover:bg-rose-500/10 text-rose-400 border border-rose-500/25 font-medium text-xs transition-all"
            >
              <Trash2 className="w-4 h-4" />
              <span>Cancel Hold & Release Seat</span>
            </button>
          </div>
        </div>
      </div>

      <RazorpayModal
        open={showGateway}
        amount={hold.amount}
        busName={hold.busName}
        busNumber={hold.busNumber}
        seatNumber={hold.seatNumber}
        onClose={() => setShowGateway(false)}
        onSuccess={(paymentInfo) => {
          setShowGateway(false);
          onConfirm(paymentInfo);
        }}
      />
    </>
  );
}
