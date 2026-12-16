import React, { useState, useEffect } from 'react';
import {
  X,
  Clock,
  CreditCard,
  ShieldCheck,
  CopyCheck,
  Trash2,
  CheckCircle2,
  MapPin,
  User,
} from 'lucide-react';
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
  const [passengerName, setPassengerName] = useState('Aarav Sharma');
  const [passengerAge, setPassengerAge] = useState('26');
  const [passengerGender, setPassengerGender] = useState('Male');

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
  const passengerDetails = {
    name: passengerName.trim() || 'Passenger',
    age: Number(passengerAge) || 25,
    gender: passengerGender,
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-sm">
        <div className="w-full max-w-md bg-white border-l border-slate-200 h-full flex flex-col justify-between p-6 shadow-2xl overflow-y-auto text-slate-900">
          <div>
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-teal-600">
                  {hold.busNumber} • {hold.travelDate}
                </span>
                <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                  Seat(s): {hold.seatNumber}
                </h3>
              </div>
              <button
                onClick={onClose}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                aria-label="Close drawer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Countdown Banner */}
            <div
              className={`mt-4 p-3.5 rounded-xl border flex items-center justify-between ${
                secondsLeft <= 30
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Clock className="w-5 h-5 shrink-0" />
                <div>
                  <div className="text-xs font-bold">Redis Hold Active</div>
                  <div className="text-[11px] opacity-80">Auto-releases on expiry</div>
                </div>
              </div>
              <div className="font-mono text-2xl font-bold tracking-wider">
                {mins}:{secs}
              </div>
            </div>

            {/* Passenger Details Form */}
            <div className="mt-4 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 uppercase tracking-wider">
                <User className="w-3.5 h-3.5 text-teal-600" />
                <span>Primary Passenger Details</span>
              </div>
              <input
                type="text"
                value={passengerName}
                onChange={(e) => setPassengerName(e.target.value)}
                placeholder="Full Name"
                className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="number"
                  min={1}
                  max={110}
                  value={passengerAge}
                  onChange={(e) => setPassengerAge(e.target.value)}
                  placeholder="Age"
                  className="px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm"
                />
                <select
                  value={passengerGender}
                  onChange={(e) => setPassengerGender(e.target.value)}
                  className="px-3 py-2 rounded-lg bg-white border border-slate-300 text-sm"
                >
                  <option>Male</option>
                  <option>Female</option>
                  <option>Other</option>
                </select>
              </div>
            </div>

            {/* Trip & Fare Breakdown */}
            <div className="mt-4 space-y-2 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs">
              <div className="flex justify-between text-sm">
                <span className="text-slate-500">Route</span>
                <span className="font-bold text-slate-900">
                  {hold.fromStation} → {hold.toStation}
                </span>
              </div>
              <div className="flex items-start justify-between gap-2">
                <span className="text-slate-500 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-emerald-600" /> Boarding
                </span>
                <span className="text-emerald-700 font-medium text-right">{hold.pickupPoint}</span>
              </div>
              <div className="flex items-start justify-between gap-2">
                <span className="text-slate-500 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-amber-600" /> Dropping
                </span>
                <span className="text-amber-700 font-medium text-right">{hold.droppingPoint}</span>
              </div>

              <div className="pt-2 border-t border-slate-200 space-y-1">
                <div className="flex justify-between text-slate-600">
                  <span>Base Fare</span>
                  <span className="font-mono">₹{hold.baseFare}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Convenience Fee + GST</span>
                  <span className="font-mono">
                    ₹{(hold.convenienceFee || 0) + (hold.gstAmount || 0)}
                  </span>
                </div>
                <div className="flex justify-between text-sm pt-1.5 border-t border-slate-200">
                  <span className="font-bold text-slate-900">Grand Total</span>
                  <span className="font-mono text-lg font-bold text-teal-700">₹{hold.amount}</span>
                </div>
              </div>
            </div>

            {cancellationPolicy && (
              <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 leading-relaxed">
                <strong className="text-slate-800">Policy:</strong> {cancellationPolicy}
              </div>
            )}

            <div className="mt-3 p-3 rounded-xl bg-indigo-50 border border-indigo-200 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <div className="text-[11px] text-indigo-900 leading-relaxed">
                Protected by <code>Idempotency-Key</code> + PostgreSQL{' '}
                <code>SELECT ... FOR UPDATE</code>.
              </div>
            </div>

            {lastReceipt && (
              <div className="mt-4 p-4 rounded-xl bg-emerald-50 border border-emerald-300 space-y-1.5">
                <div className="flex items-center gap-2 text-emerald-800 font-bold text-sm">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>E-Ticket Confirmed!</span>
                </div>
                <div className="text-xs text-emerald-900 font-mono font-bold">
                  PNR: {lastReceipt.booking?.pnr || lastReceipt.booking?.id}
                </div>
                {lastReceipt.booking?.payment_id && (
                  <div className="text-xs text-emerald-700 font-mono">
                    Payment: {lastReceipt.booking.payment_id} ({lastReceipt.booking.payment_method})
                  </div>
                )}
                {lastReceipt.doubleClickSummary && (
                  <div className="text-xs text-emerald-800 pt-1">
                    {lastReceipt.doubleClickSummary}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="space-y-2.5 pt-5 border-t border-slate-100 mt-5">
            <button
              type="button"
              disabled={confirming || secondsLeft === 0}
              onClick={() => setShowGateway(true)}
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-bold text-sm shadow-lg shadow-teal-600/20 transition-all"
            >
              <CreditCard className="w-4 h-4" />
              <span>{confirming ? 'Confirming...' : `Proceed to Pay ₹${hold.amount}`}</span>
            </button>

            <button
              type="button"
              disabled={confirming || secondsLeft === 0}
              onClick={() => onDoubleClickTest(passengerDetails)}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-indigo-50 hover:bg-indigo-100 disabled:opacity-50 text-indigo-700 border border-indigo-200 font-semibold text-xs transition-all"
            >
              <CopyCheck className="w-4 h-4" />
              <span>Test Double-Click (2x Rapid Pay)</span>
            </button>

            <button
              type="button"
              disabled={confirming}
              onClick={onCancelHold}
              className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-transparent hover:bg-rose-50 text-rose-600 border border-rose-200 font-medium text-xs transition-all"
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
          onConfirm({ ...paymentInfo, passengerDetails });
        }}
      />
    </>
  );
}
