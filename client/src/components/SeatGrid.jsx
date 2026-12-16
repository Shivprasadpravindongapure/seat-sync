import React, { useState } from 'react';
import {
  Armchair,
  Lock,
  Check,
  Compass,
  BedDouble,
  Sparkles,
  BellRing,
  ArrowRight,
} from 'lucide-react';
import TravelLoader from './TravelLoader';

export default function SeatGrid({
  bus,
  seats,
  selectedSeatIds,
  onToggleSeat,
  onLockSelectedSeats,
  onJoinWaitlist,
  splitRecommendation,
  waitlistCount,
  holding,
  loading,
}) {
  const [sleeperDeck, setSleeperDeck] = useState('LOWER');

  if (loading) {
    return <TravelLoader mode={bus?.mode} label="Loading coach & berth layout..." />;
  }

  if (!bus) return null;

  const layoutType = bus.layout_type || 'SEATER_2_2';

  const renderSeatChip = (seat, extraClasses = '') => {
    if (!seat) return null;

    const isSelected = selectedSeatIds.includes(seat.id);
    const isAvailable = seat.status === 'AVAILABLE';
    const isHeld = seat.status === 'HELD';
    const isBooked = seat.status === 'BOOKED';

    let styleClasses =
      'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100 hover:border-emerald-500 cursor-pointer';
    if (isSelected) {
      styleClasses =
        'bg-teal-600 border-teal-700 text-white shadow-md ring-2 ring-teal-500/30 cursor-pointer';
    } else if (isHeld) {
      styleClasses = seat.isMine
        ? 'bg-amber-100 border-amber-400 text-amber-900 animate-pulse cursor-pointer'
        : 'bg-amber-50 border-amber-200 text-amber-600 cursor-not-allowed opacity-75';
    } else if (isBooked) {
      styleClasses = 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed opacity-70';
    }

    return (
      <button
        key={seat.id}
        type="button"
        disabled={(!isAvailable && !(isHeld && seat.isMine)) || holding}
        onClick={() => onToggleSeat(seat)}
        title={`Seat ${seat.seatNumber} (${seat.berthType || 'SEAT'}) — ${seat.status}`}
        className={`flex flex-col items-center justify-center rounded-xl border transition-all duration-150 ${styleClasses} ${extraClasses}`}
      >
        <div className="flex items-center gap-1">
          {isBooked ? (
            <Check className="w-3 h-3" />
          ) : isHeld ? (
            <Lock className="w-3 h-3" />
          ) : layoutType === 'SLEEPER_2_1' || layoutType === 'TRAIN_3AC' ? (
            <BedDouble className="w-3.5 h-3.5" />
          ) : (
            <Armchair className="w-3.5 h-3.5" />
          )}
          <span className="font-mono text-xs font-bold">{seat.seatNumber}</span>
        </div>
        <span className="text-[9px] uppercase tracking-wide opacity-80 mt-0.5">
          {isBooked
            ? 'Booked'
            : isHeld
            ? seat.isMine
              ? 'Yours'
              : 'Held'
            : isSelected
            ? 'Selected'
            : seat.berthType || 'Free'}
        </span>
      </button>
    );
  };

  // Layout 1: SLEEPER_2_1 (Lower / Upper Deck, 2+1)
  const renderSleeperLayout = () => {
    const deckSeats = seats.filter((s) => (s.deck || 'LOWER') === sleeperDeck);
    const rows = [];
    for (let i = 0; i < deckSeats.length; i += 3) {
      rows.push(deckSeats.slice(i, i + 3));
    }

    return (
      <div className="space-y-4">
        <div className="flex gap-2 p-1 bg-slate-100 rounded-xl w-fit mx-auto border border-slate-200">
          {['LOWER', 'UPPER'].map((deck) => (
            <button
              key={deck}
              type="button"
              onClick={() => setSleeperDeck(deck)}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                sleeperDeck === deck
                  ? 'bg-white text-teal-700 shadow-sm border border-slate-200'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {deck === 'LOWER' ? 'Lower Deck' : 'Upper Deck'}
            </button>
          ))}
        </div>

        <div className="max-w-sm mx-auto space-y-2.5 bg-slate-50 p-4 rounded-2xl border border-slate-200">
          <div className="grid grid-cols-[1fr_1fr_28px_1fr] gap-2 text-center text-[10px] font-mono text-slate-400 uppercase">
            <span>Double</span>
            <span>Double</span>
            <span />
            <span>Single</span>
          </div>
          {rows.map((r, idx) => (
            <div key={idx} className="grid grid-cols-[1fr_1fr_28px_1fr] gap-2 items-center">
              {renderSeatChip(r[0], 'h-16')}
              {renderSeatChip(r[1], 'h-16')}
              <div className="text-center text-[10px] font-mono text-slate-400">{idx + 1}</div>
              {renderSeatChip(r[2], 'h-16')}
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Layout 2: TRAIN_3AC (8-berth bays: 3+3 facing + 2 side)
  const renderTrainLayout = () => {
    const bays = [];
    for (let i = 0; i < seats.length; i += 8) {
      bays.push(seats.slice(i, i + 8));
    }

    return (
      <div className="space-y-3 max-w-lg mx-auto">
        {bays.map((bay, idx) => (
          <div
            key={idx}
            className="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-2"
          >
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
              Bay {idx + 1} (Coach B1)
            </div>
            <div className="grid grid-cols-[1fr_1fr_1fr_24px_1fr] gap-2 items-center">
              {renderSeatChip(bay[0], 'h-14')}
              {renderSeatChip(bay[1], 'h-14')}
              {renderSeatChip(bay[2], 'h-14')}
              <div />
              {renderSeatChip(bay[6], 'h-14')}
            </div>
            <div className="grid grid-cols-[1fr_1fr_1fr_24px_1fr] gap-2 items-center">
              {renderSeatChip(bay[3], 'h-14')}
              {renderSeatChip(bay[4], 'h-14')}
              {renderSeatChip(bay[5], 'h-14')}
              <div />
              {renderSeatChip(bay[7], 'h-14')}
            </div>
          </div>
        ))}
      </div>
    );
  };

  // Layout 3: FLIGHT_3_3 (3 + aisle + 3)
  const renderFlightLayout = () => {
    const rows = [];
    for (let i = 0; i < seats.length; i += 6) {
      rows.push(seats.slice(i, i + 6));
    }

    return (
      <div className="max-w-lg mx-auto space-y-2.5 bg-slate-50 p-4 rounded-2xl border border-slate-200">
        <div className="grid grid-cols-[1fr_1fr_1fr_28px_1fr_1fr_1fr] gap-1.5 text-center text-[10px] font-mono text-slate-400">
          <span>A</span>
          <span>B</span>
          <span>C</span>
          <span />
          <span>D</span>
          <span>E</span>
          <span>F</span>
        </div>
        {rows.map((r, idx) => (
          <div
            key={idx}
            className="grid grid-cols-[1fr_1fr_1fr_28px_1fr_1fr_1fr] gap-1.5 items-center"
          >
            {renderSeatChip(r[0], 'h-12')}
            {renderSeatChip(r[1], 'h-12')}
            {renderSeatChip(r[2], 'h-12')}
            <div className="text-center text-[10px] font-mono text-slate-400">{idx + 1}</div>
            {renderSeatChip(r[3], 'h-12')}
            {renderSeatChip(r[4], 'h-12')}
            {renderSeatChip(r[5], 'h-12')}
          </div>
        ))}
      </div>
    );
  };

  // Layout 4: SEATER_2_2 (2 + aisle + 2)
  const renderSeaterLayout = () => {
    const rows = [];
    for (let i = 0; i < seats.length; i += 4) {
      rows.push(seats.slice(i, i + 4));
    }

    return (
      <div className="max-w-md mx-auto space-y-2.5 bg-slate-50 p-4 rounded-2xl border border-slate-200">
        <div className="grid grid-cols-[1fr_1fr_28px_1fr_1fr] gap-2 text-center text-[10px] font-mono uppercase text-slate-400">
          <span>Win</span>
          <span>Aisle</span>
          <span />
          <span>Aisle</span>
          <span>Win</span>
        </div>
        {rows.map((r, idx) => (
          <div key={idx} className="grid grid-cols-[1fr_1fr_28px_1fr_1fr] gap-2 items-center">
            {renderSeatChip(r[0], 'h-14')}
            {renderSeatChip(r[1], 'h-14')}
            <div className="text-center text-[10px] font-mono text-slate-400">
              {String.fromCharCode(65 + idx)}
            </div>
            {renderSeatChip(r[2], 'h-14')}
            {renderSeatChip(r[3], 'h-14')}
          </div>
        ))}
      </div>
    );
  };

  const freeCount = seats.filter((s) => s.status === 'AVAILABLE').length;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
      {/* Header & Legend */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-900">{bus.bus_name}</h2>
            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-xs font-mono">
              {bus.bus_number}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Select up to 6 seats/berths • Real-time Redis multi-leg lock
          </p>
        </div>

        <div className="flex items-center gap-3 text-[11px] font-medium text-slate-600">
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-emerald-100 border border-emerald-400" /> Free
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-teal-600" /> Selected
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-amber-100 border border-amber-400" /> Held
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-3 rounded bg-slate-200" /> Booked
          </span>
          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 text-slate-500">
            <Compass className="w-3 h-3" /> Front
          </span>
        </div>
      </div>

      {/* Waitlist / Split-Seat Recommendation if 0 seats free */}
      {freeCount === 0 && (
        <div className="space-y-3">
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-amber-900">
                All seats currently booked or held!
              </div>
              <div className="text-xs text-amber-700 mt-0.5">
                Join the live Redis Waitlist ({waitlistCount || 0} waiting) — get notified instantly
                if a hold expires or someone cancels.
              </div>
            </div>
            <button
              type="button"
              onClick={onJoinWaitlist}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shrink-0 transition-colors"
            >
              <BellRing className="w-3.5 h-3.5" />
              <span>Join Live Waitlist</span>
            </button>
          </div>

          {splitRecommendation && (
            <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-indigo-900">
                <Sparkles className="w-4 h-4 text-indigo-600" />
                <span>Smart Split-Seat Combo Available!</span>
              </div>
              <p className="text-xs text-indigo-700">{splitRecommendation.message}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                {splitRecommendation.legs.map((l, idx) => (
                  <span
                    key={idx}
                    className="px-2.5 py-1 rounded-lg bg-white border border-indigo-200 text-xs font-mono text-indigo-800"
                  >
                    Leg {l.fromOrder}→{l.toOrder}: Seat <strong>{l.seatNumber}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Dynamic Layout Renderer */}
      {layoutType === 'SLEEPER_2_1'
        ? renderSleeperLayout()
        : layoutType === 'TRAIN_3AC'
        ? renderTrainLayout()
        : layoutType === 'FLIGHT_3_3'
        ? renderFlightLayout()
        : renderSeaterLayout()}

      {/* Multi-Seat Floating Action Bar */}
      {selectedSeatIds.length > 0 && (
        <div className="sticky bottom-3 z-20 bg-slate-900 text-white rounded-2xl p-4 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs text-slate-300">
              {selectedSeatIds.length} Seat(s) Selected
            </div>
            <div className="font-mono text-sm font-bold text-emerald-400">
              {seats
                .filter((s) => selectedSeatIds.includes(s.id))
                .map((s) => s.seatNumber)
                .join(', ')}
            </div>
          </div>
          <button
            type="button"
            disabled={holding}
            onClick={onLockSelectedSeats}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-sm transition-all"
          >
            <span>{holding ? 'Locking Seats...' : 'Lock & Proceed to Passenger Info'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
