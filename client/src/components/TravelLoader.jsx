import React from 'react';
import { TrainFront, Bus, Plane, Car } from 'lucide-react';

export default function TravelLoader({ mode = 'ALL', label = 'Fetching real-time availability across routes...' }) {
  const Icon =
    mode === 'TRAIN'
      ? TrainFront
      : mode === 'FLIGHT'
      ? Plane
      : mode === 'TRAVELS'
      ? Car
      : Bus;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-slate-700">{label}</span>
        <span className="text-xs font-mono text-teal-600 bg-teal-50 px-2.5 py-1 rounded-full border border-teal-200">
          Live Sync
        </span>
      </div>

      {/* Animated Transit Track */}
      <div className="relative h-10 bg-slate-100 rounded-xl overflow-hidden border border-slate-200 flex items-center px-3">
        <div className="absolute inset-x-4 h-0.5 bg-dashed border-t-2 border-dashed border-slate-300" />
        <div className="relative z-10 w-8 h-8 rounded-lg bg-teal-600 text-white flex items-center justify-center shadow-md animate-travel-track">
          <Icon className="w-4 h-4" />
        </div>
      </div>

      {/* Shimmer Skeleton Cards */}
      <div className="space-y-3 animate-pulse">
        {[1, 2].map((i) => (
          <div key={i} className="h-20 rounded-xl bg-slate-100 border border-slate-200/70" />
        ))}
      </div>
    </div>
  );
}
