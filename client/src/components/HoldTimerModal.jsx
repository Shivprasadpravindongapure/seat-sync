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
  Mail,
  Printer,
  FileText,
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
  userEmail,
}) {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [showGateway, setShowGateway] = useState(false);
  const [contactEmail, setContactEmail] = useState(userEmail || '');
  const [boardingChoice, setBoardingChoice] = useState('');
  const [droppingChoice, setDroppingChoice] = useState('');
  const [passengers, setPassengers] = useState([]);
  const [insuranceOpted, setInsuranceOpted] = useState(true);
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState('');

  useEffect(() => {
    if (!hold) return;
    setBoardingChoice(hold.pickupPoint || 'Main Stand');
    setDroppingChoice(hold.droppingPoint || 'Central Terminal');

    const seatList =
      hold.seats && hold.seats.length > 0
        ? hold.seats
        : [{ id: hold.seatId, seatNumber: hold.seatNumber }];

    setPassengers(
      seatList.map((s, idx) => ({
        seatId: s.id,
        seatNumber: s.seatNumber,
        name: idx === 0 ? 'Aarav Sharma' : '',
        age: idx === 0 ? '26' : '24',
        gender: 'Male',
        berthPreference: 'No Preference',
      }))
    );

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

  const updatePassenger = (idx, field, val) => {
    setPassengers((prev) =>
      prev.map((p, i) => (i === idx ? { ...p, [field]: val } : p))
    );
  };

  const isPassengerFormValid = passengers.every(
    (p) => p.name.trim().length >= 2 && Number(p.age) > 0
  );

  const classMultipliers = {
    SL: 1,
    '3A': 1.8,
    '2A': 2.6,
    '1A': 4.0,
    CC: 1.4,
    ECONOMY: 1,
    FLEXI: 1.3,
    BUSINESS: 2.2,
  };
  const classMult = classMultipliers[hold.coachClass] || 1;
  const quotaSurcharge = hold.quota === 'TQ' ? 150 * passengers.length : 0;
  const computedBaseFare = Math.round((hold.baseFare || 0) * classMult) + quotaSurcharge;
  const computedConvFee = appliedPromo === 'TATKAL0' ? 0 : hold.convenienceFee || 0;
  const computedGst = Math.round(computedBaseFare * 0.05);
  const insuranceFee = insuranceOpted ? passengers.length : 0;
  const promoDiscount = appliedPromo === 'FIRST50' ? 50 : 0;
  const finalAmount = Math.max(
    1,
    computedBaseFare + computedConvFee + computedGst + insuranceFee - promoDiscount
  );

  const boardingOptions = [
    hold.pickupPoint || 'Main Boarding Plaza',
    `${hold.fromStation} City Bypass Gate`,
  ];
  const droppingOptions = [
    hold.droppingPoint || 'Central Drop Hub',
    `${hold.toStation} Main Terminal`,
  ];

  return (
    <>
      <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-sm">
        <div className="w-full max-w-lg bg-white border-l border-slate-200 h-full flex flex-col justify-between p-6 shadow-2xl overflow-y-auto text-slate-900">
          <div>
            {/* Header */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-teal-600">
                  {hold.busNumber} • {hold.travelDate}
                </span>
                <h3 className="text-lg font-bold text-slate-900 mt-0.5">
                  Checkout — Seat(s): {hold.seatNumber}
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

            {/* Hold Timer */}
            <div
              className={`mt-4 p-3 rounded-xl border flex items-center justify-between ${
                secondsLeft <= 30
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 shrink-0" />
                <span className="text-xs font-bold">
                  Seat(s) reserved exclusively for {mins}:{secs}
                </span>
              </div>
              <span className="font-mono text-sm font-bold">{mins}:{secs}</span>
            </div>

            {!lastReceipt ? (
              <>
                {/* Step 1: Boarding & Dropping Point Radio Picker */}
                <div className="mt-4 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-teal-600" />
                    <span>1. Boarding & Dropping Points</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="space-y-1.5">
                      <div className="font-semibold text-emerald-700">Boarding ({hold.fromStation})</div>
                      {boardingOptions.map((opt) => (
                        <label
                          key={opt}
                          className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer ${
                            boardingChoice === opt
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-900 font-semibold'
                              : 'bg-white border-slate-200 text-slate-600'
                          }`}
                        >
                          <input
                            type="radio"
                            name="boarding"
                            checked={boardingChoice === opt}
                            onChange={() => setBoardingChoice(opt)}
                            className="text-teal-600"
                          />
                          <span>{opt}</span>
                        </label>
                      ))}
                    </div>
                    <div className="space-y-1.5">
                      <div className="font-semibold text-amber-700">Dropping ({hold.toStation})</div>
                      {droppingOptions.map((opt) => (
                        <label
                          key={opt}
                          className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer ${
                            droppingChoice === opt
                              ? 'bg-amber-50 border-amber-400 text-amber-900 font-semibold'
                              : 'bg-white border-slate-200 text-slate-600'
                          }`}
                        >
                          <input
                            type="radio"
                            name="dropping"
                            checked={droppingChoice === opt}
                            onChange={() => setDroppingChoice(opt)}
                            className="text-teal-600"
                          />
                          <span>{opt}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Step 2: Per-Seat Passenger Details */}
                <div className="mt-4 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 uppercase tracking-wider">
                    <User className="w-3.5 h-3.5 text-teal-600" />
                    <span>2. Passenger Details ({passengers.length} Seat{passengers.length > 1 ? 's' : ''})</span>
                  </div>

                  {passengers.map((p, idx) => (
                    <div
                      key={p.seatId}
                      className="bg-white border border-slate-200 rounded-xl p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-800">
                          Passenger {idx + 1}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-700 font-mono text-[11px] font-bold">
                          Seat {p.seatNumber}
                        </span>
                      </div>
                      <input
                        type="text"
                        required
                        value={p.name}
                        onChange={(e) => updatePassenger(idx, 'name', e.target.value)}
                        placeholder="Full Name (as per Govt. ID)"
                        className="w-full px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="number"
                          min={1}
                          max={110}
                          value={p.age}
                          onChange={(e) => updatePassenger(idx, 'age', e.target.value)}
                          placeholder="Age"
                          className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                        />
                        <div className="grid grid-cols-3 gap-1">
                          {['Male', 'Female', 'Other'].map((g) => (
                            <button
                              key={g}
                              type="button"
                              onClick={() => updatePassenger(idx, 'gender', g)}
                              className={`py-1 rounded-lg text-[11px] font-semibold border ${
                                p.gender === g
                                  ? 'bg-teal-600 text-white border-teal-600'
                                  : 'bg-slate-50 text-slate-600 border-slate-200'
                              }`}
                            >
                              {g}
                            </button>
                          ))}
                        </div>
                      </div>
                      <select
                        value={p.berthPreference}
                        onChange={(e) => updatePassenger(idx, 'berthPreference', e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700"
                      >
                        <option value="No Preference">
                          {hold.mode === 'FLIGHT'
                            ? 'Meal / Seat Pref: No Preference'
                            : hold.mode === 'BUS'
                            ? 'Deck / Seat Pref: No Preference'
                            : 'Berth Preference: No Preference'}
                        </option>
                        {hold.mode === 'FLIGHT' ? (
                          <>
                            <option value="Veg Meal + Window">Veg Meal + Window</option>
                            <option value="Non-Veg Meal + Aisle">Non-Veg Meal + Aisle</option>
                            <option value="Extra Legroom">Extra Legroom</option>
                          </>
                        ) : hold.mode === 'BUS' ? (
                          <>
                            <option value="Lower Deck Window">Lower Deck Window</option>
                            <option value="Upper Single Sleeper">Upper Single Sleeper</option>
                            <option value="Front Row">Front Row</option>
                          </>
                        ) : (
                          <>
                            <option value="Lower (LB)">Lower Berth (LB)</option>
                            <option value="Middle (MB)">Middle Berth (MB)</option>
                            <option value="Upper (UB)">Upper Berth (UB)</option>
                            <option value="Side Lower (SL)">Side Lower (SL)</option>
                            <option value="Side Upper (SU)">Side Upper (SU)</option>
                          </>
                        )}
                      </select>
                    </div>
                  ))}

                  {/* Gmail Contact for E-Ticket */}
                  <div className="pt-1">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1 flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5 text-teal-600" />
                      <span>Gmail for E-Ticket & Payment Slip</span>
                    </label>
                    <input
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="yourname@gmail.com"
                      className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 text-xs"
                    />
                  </div>
                </div>

                {/* Travel Insurance & Promo Code */}
                <div className="mt-4 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3 text-xs">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={insuranceOpted}
                      onChange={(e) => setInsuranceOpted(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-teal-600"
                    />
                    <span>
                      <strong className="text-slate-800">
                        {hold.mode === 'FLIGHT'
                          ? 'Flight Delay & Baggage Cover (₹1/passenger)'
                          : hold.mode === 'BUS'
                          ? 'RedBus Trip Assurance (₹1/passenger)'
                          : 'IRCTC Travel Insurance (₹1/passenger)'}
                      </strong>
                      <div className="text-[11px] text-slate-500">
                        Up to ₹10 Lakhs accidental & trip cover during journey
                      </div>
                    </span>
                  </label>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                      placeholder="Promo: FIRST50 or TATKAL0"
                      className="flex-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-mono uppercase"
                    />
                    <button
                      type="button"
                      onClick={() => setAppliedPromo(promoInput.trim().toUpperCase())}
                      className="px-3 py-1.5 rounded-lg bg-teal-600 text-white font-bold text-xs"
                    >
                      Apply
                    </button>
                  </div>
                </div>

                {/* Fare Breakdown */}
                <div className="mt-4 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>
                      Base Fare ({passengers.length} seat{passengers.length > 1 ? 's' : ''}
                      {hold.coachClass ? ` • ${hold.coachClass}` : ''}
                      {hold.quota ? ` • ${hold.quota}` : ''})
                    </span>
                    <span className="font-mono">₹{computedBaseFare}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Convenience Fee + GST</span>
                    <span className="font-mono">₹{computedConvFee + computedGst}</span>
                  </div>
                  {insuranceOpted && (
                    <div className="flex justify-between text-slate-600">
                      <span>Travel Insurance</span>
                      <span className="font-mono">₹{insuranceFee}</span>
                    </div>
                  )}
                  {promoDiscount > 0 && (
                    <div className="flex justify-between text-emerald-700 font-semibold">
                      <span>Promo ({appliedPromo})</span>
                      <span className="font-mono">-₹{promoDiscount}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm pt-1.5 border-t border-slate-200">
                    <span className="font-bold text-slate-900">Grand Total</span>
                    <span className="font-mono text-lg font-bold text-teal-700">₹{finalAmount}</span>
                  </div>
                </div>
              </>
            ) : (
              /* Confirmed Payment Slip & E-Ticket Receipt */
              <div className="mt-5 space-y-4">
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 space-y-2">
                  <div className="flex items-center gap-2 text-emerald-800 font-bold text-base">
                    <CheckCircle2 className="w-5 h-5" />
                    <span>Booking & Payment Confirmed!</span>
                  </div>
                  <div className="text-xs font-mono font-bold text-emerald-900">
                    PNR: {lastReceipt.booking?.pnr}
                  </div>
                  {lastReceipt.emailStatus && (
                    <div className="text-[11px] text-emerald-800 bg-white/70 rounded-lg px-2.5 py-1.5 border border-emerald-200">
                      {lastReceipt.emailStatus.sent
                        ? `✉️ E-Ticket & Payment Slip sent to ${lastReceipt.emailStatus.to}`
                        : `ℹ️ ${lastReceipt.emailStatus.reason}`}
                    </div>
                  )}
                  {lastReceipt.doubleClickSummary && (
                    <div className="text-xs text-emerald-900 font-semibold">
                      {lastReceipt.doubleClickSummary}
                    </div>
                  )}
                </div>

                {/* Printable Payment Slip */}
                <div className="border border-slate-200 rounded-2xl p-4 bg-slate-50 space-y-2 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-slate-800 border-b border-slate-200 pb-2">
                    <FileText className="w-4 h-4 text-teal-600" />
                    <span>Official Payment Slip</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Transaction ID</span>
                    <span className="font-mono font-bold">{lastReceipt.booking?.payment_id}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Payment Mode</span>
                    <span className="font-mono">{lastReceipt.booking?.payment_method}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Seat(s)</span>
                    <span className="font-mono font-bold text-teal-700">{hold.seatNumber}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Boarding / Drop</span>
                    <span className="text-right">
                      {boardingChoice} → {droppingChoice}
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold">
                    <span>Amount Paid</span>
                    <span className="font-mono text-emerald-700">₹{hold.amount}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print / Save Payment Slip</span>
                </button>
              </div>
            )}

            {cancellationPolicy && !lastReceipt && (
              <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 leading-relaxed">
                <strong className="text-slate-800">Policy:</strong> {cancellationPolicy}
              </div>
            )}

            {!lastReceipt && (
              <div className="mt-3 p-3 rounded-xl bg-indigo-50 border border-indigo-200 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                <div className="text-[11px] text-indigo-900 leading-relaxed">
                  1 Seat = 1 Booking enforced via Redis Lua + PostgreSQL <code>FOR UPDATE</code>.
                </div>
              </div>
            )}
          </div>

          {/* Action Buttons */}
          {!lastReceipt && (
            <div className="space-y-2.5 pt-5 border-t border-slate-100 mt-5">
              <button
                type="button"
                disabled={confirming || secondsLeft === 0 || !isPassengerFormValid}
                onClick={() => setShowGateway(true)}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-bold text-sm shadow-lg shadow-teal-600/20 transition-all"
              >
                <CreditCard className="w-4 h-4" />
                <span>
                  {!isPassengerFormValid
                    ? 'Enter Passenger Name(s) to Continue'
                    : confirming
                    ? 'Confirming...'
                    : `Proceed to Pay ₹${finalAmount}`}
                </span>
              </button>

              <button
                type="button"
                disabled={confirming || secondsLeft === 0 || !isPassengerFormValid}
                onClick={() =>
                  onDoubleClickTest({
                    passengerDetails: passengers,
                    contactEmail,
                    boardingPoint: boardingChoice,
                    droppingPoint: droppingChoice,
                    coachClass: hold.coachClass,
                    quota: hold.quota,
                    insuranceOpted,
                    promoCode: appliedPromo,
                  })
                }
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
          )}
        </div>
      </div>

      <RazorpayModal
        open={showGateway}
        amount={finalAmount}
        busName={hold.busName}
        busNumber={hold.busNumber}
        seatNumber={hold.seatNumber}
        onClose={() => setShowGateway(false)}
        onSuccess={(paymentInfo) => {
          setShowGateway(false);
          onConfirm({
            ...paymentInfo,
            passengerDetails: passengers,
            contactEmail,
            boardingPoint: boardingChoice,
            droppingPoint: droppingChoice,
            coachClass: hold.coachClass,
            quota: hold.quota,
            insuranceOpted,
            promoCode: appliedPromo,
          });
        }}
      />
    </>
  );
}
