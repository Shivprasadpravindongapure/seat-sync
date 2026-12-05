import React from 'react';
import { Armchair, Lock, Check, Compass } from 'lucide-react';

export default function SeatGrid({ seats, onSelectSeat, holdingSeatId, loading }) {
  // Group 40 seats into 10 rows of 4 (2 + aisle + 2)
  const rows = [];
  for (let i = 0; i < seats.length; i += 4) {
    rows.push(seats.slice(i, i + 4));
  }

  const renderSeatButton = (seat) => {
    if (!seat) return null;

    const isHoldingThis = holdingSeatId === seat.id;
    const isAvailable = seat.status === 'AVAILABLE';
    const isHeld = seat.status === 'HELD';
    const isBooked = seat.status === 'BOOKED';

    let styleClasses =
      'bg-emerald-500/15 border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/25 hover:border-emerald-400 hover:-translate-y-0.5 cursor-pointer shadow-sm shadow-emerald-950/50';
    let statusLabel = 'Available — Click to hold for 5 min';

    if (isHeld) {
      styleClasses = seat.isMine
        ? 'bg-amber-500/25 border-amber-400 text-amber-200 animate-pulse cursor-pointer ring-2 ring-amber-400/30'
        : 'bg-amber-500/15 border-amber-500/35 text-amber-300/80 animate-pulse cursor-not-allowed opacity-80';
      statusLabel = seat.isMine
        ? `Held by YOU (${seat.ttlSeconds || 300}s left)`
        : `Held by another user (${seat.ttlSeconds || '?'}s left)`;
    } else if (isBooked) {
      styleClasses =
        'bg-rose-500/15 border-rose-500/35 text-rose-300/75 cursor-not-allowed opacity-75';
      statusLabel = seat.isMine ? 'Booked by YOU' : 'Booked for overlapping segment';
    }

    return (
      <button
        key={seat.id}
        type="button"
        disabled={(!isAvailable && !(isHeld && seat.isMine)) || isHoldingThis}
        onClick={() => onSelectSeat(seat)}
        title={`Seat ${seat.seatNumber}: ${statusLabel}`}
        className={`group relative flex flex-col items-center justify-center h-16 rounded-xl border transition-all duration-150 ${styleClasses}`}
      >
        <div className="flex items-center gap-1">
          {isBooked ? (
            <Check className="w-3.5 h-3.5 text-rose-400" />
          ) : isHeld ? (
            <Lock className="w-3.5 h-3.5 text-amber-400" />
          ) : (
            <Armchair className="w-3.5 h-3.5 text-emerald-400" />
          )}
          <span className="font-mono text-xs font-bold tracking-tight">{seat.seatNumber}</span>
        </div>
        <span className="text-[10px] mt-1 opacity-80">
          {isHoldingThis
            ? 'Locking...'
            : isBooked
            ? 'Booked'
            : isHeld
            ? seat.isMine
              ? 'Yours'
              : 'Held'
            : 'Free'}
        </span>
      </button>
    );
  };

  return (
    <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6 pb-4 border-b border-slate-800">
        <div>
          <h2 className="text-base font-semibold text-white">Coach Layout (4 × 10)</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Select any green seat to acquire an atomic 5-minute multi-leg Redis lock.
          </p>
        </div>

        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-300">
          <Compass className="w-3.5 h-3.5 text-indigo-400" />
          <span>Front / Driver</span>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-5 gap-3 animate-pulse py-8">
          {Array.from({ length: 20 }).map((_, idx) => (
            <div key={idx} className="h-14 rounded-xl bg-slate-800/60" />
          ))}
        </div>
      ) : (
        <div className="max-w-lg mx-auto space-y-3">
          {/* Column headers */}
          <div className="grid grid-cols-[1fr_1fr_36px_1fr_1fr] gap-2.5 text-center text-[11px] font-mono uppercase tracking-wider text-slate-500 pb-1">
            <span>Window</span>
            <span>Aisle</span>
            <span></span>
            <span>Aisle</span>
            <span>Window</span>
          </div>

          {rows.map((rowSeats, rowIndex) => (
            <div
              key={rowIndex}
              className="grid grid-cols-[1fr_1fr_36px_1fr_1fr] gap-2.5 items-center"
            >
              {renderSeatButton(rowSeats[0])}
              {renderSeatButton(rowSeats[1])}
              <div className="flex items-center justify-center text-[10px] font-mono text-slate-600 select-none">
                {String.fromCharCode(65 + rowIndex)}
              </div>
              {renderSeatButton(rowSeats[2])}
              {renderSeatButton(rowSeats[3])}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
