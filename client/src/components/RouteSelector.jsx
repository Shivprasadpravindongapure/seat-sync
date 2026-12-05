import React from 'react';
import { ArrowRight, MapPin } from 'lucide-react';

export default function RouteSelector({
  stations,
  fromOrder,
  toOrder,
  onFromChange,
  onToChange,
  counts,
  totalAmount,
}) {
  return (
    <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 shadow-xl backdrop-blur-sm">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        {/* Route Dropdowns */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
          <div className="flex-1">
            <label className="block text-xs font-medium uppercase tracking-wider text-slate-400 mb-1.5">
              From Station
            </label>
            <div className="relative">
              <MapPin className="w-4 h-4 text-indigo-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={fromOrder}
                onChange={(e) => {
                  const nextFrom = Number(e.target.value);
                  onFromChange(nextFrom);
                  if (nextFrom >= toOrder) {
                    const nextValidTo = stations.find((s) => s.stop_order > nextFrom);
                    if (nextValidTo) onToChange(nextValidTo.stop_order);
                  }
                }}
                className="w-full pl-9 pr-4 py-2.5 bg-slate-950 border border-slate-700/80 rounded-xl text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/60 focus:border-indigo-500"
              >
                {stations.slice(0, -1).map((station) => (
                  <option key={station.id} value={station.stop_order}>
                    {station.stop_order}. {station.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="hidden sm:flex items-center justify-center pt-5">
            <div className="w-8 h-8 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-indigo-400">
              <ArrowRight className="w-4 h-4" />
            </div>
          </div>

          <div className="flex-1">
            <label className="block text-xs font-medium uppercase tracking-wider text-slate-400 mb-1.5">
              To Station
            </label>
            <div className="relative">
              <MapPin className="w-4 h-4 text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={toOrder}
                onChange={(e) => onToChange(Number(e.target.value))}
                className="w-full pl-9 pr-4 py-2.5 bg-slate-950 border border-slate-700/80 rounded-xl text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/60 focus:border-indigo-500"
              >
                {stations.map((station) => (
                  <option
                    key={station.id}
                    value={station.stop_order}
                    disabled={station.stop_order <= fromOrder}
                  >
                    {station.stop_order}. {station.name}
                    {station.stop_order <= fromOrder ? ' (Invalid)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Live Availability Counters + Fare */}
        <div className="flex flex-wrap items-center gap-3 pt-2 lg:pt-4 border-t lg:border-t-0 border-slate-800">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
            <span className="text-xs text-slate-300">Available</span>
            <span className="text-sm font-bold text-emerald-300 font-mono">{counts.available}</span>
          </div>

          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
            <span className="text-xs text-slate-300">Held</span>
            <span className="text-sm font-bold text-amber-300 font-mono">{counts.held}</span>
          </div>

          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
            <span className="text-xs text-slate-300">Booked</span>
            <span className="text-sm font-bold text-rose-300 font-mono">{counts.booked}</span>
          </div>

          <div className="px-3.5 py-2 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-right">
            <div className="text-[10px] uppercase tracking-wider text-indigo-300">Segment Fare</div>
            <div className="text-sm font-bold text-white font-mono">₹{totalAmount}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
