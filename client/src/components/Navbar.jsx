import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  TrainFront,
  Ticket,
  Car,
  Zap,
  ClipboardList,
  LogOut,
  User,
  Wifi,
  WifiOff,
  Shield,
  FlaskConical,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, socketConnected, logout } = useAuth();
  const [devLabOpen, setDevLabOpen] = useState(false);

  const navLinkClass = ({ isActive }) =>
    `flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
      isActive
        ? 'bg-teal-50 text-teal-700 border border-teal-200'
        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
    }`;

  const displayIdentity = user?.phone || user?.email || user?.name || 'Passenger';

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-600 to-emerald-600 flex items-center justify-center shadow-md shadow-teal-600/20">
            <TrainFront className="w-5 h-5 text-white" />
          </div>
          <div>
            <span className="font-bold text-lg tracking-tight text-slate-900">SeatSync</span>
            <span className="hidden sm:inline-block ml-2 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-teal-50 text-teal-700 border border-teal-200">
              Instant Confirm
            </span>
          </div>
        </div>

        <nav className="flex items-center gap-1">
          <NavLink to="/" end className={navLinkClass}>
            <TrainFront className="w-4 h-4" />
            <span className="hidden sm:inline">Book</span>
          </NavLink>
          <NavLink to="/tickets" className={navLinkClass}>
            <Ticket className="w-4 h-4" />
            <span className="hidden sm:inline">My Tickets</span>
          </NavLink>
          <NavLink to="/partner" className={navLinkClass}>
            <Car className="w-4 h-4" />
            <span className="hidden md:inline">List Vehicle</span>
          </NavLink>

          {/* Toggleable Distributed Systems Lab */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setDevLabOpen((o) => !o)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-all"
            >
              <FlaskConical className="w-4 h-4" />
              <span className="hidden md:inline">Dev Lab</span>
            </button>
            {devLabOpen && (
              <div
                onMouseLeave={() => setDevLabOpen(false)}
                className="absolute right-0 mt-2 w-48 bg-white border border-slate-200 rounded-xl shadow-xl p-1.5 space-y-1 z-50"
              >
                <NavLink
                  to="/simulator"
                  onClick={() => setDevLabOpen(false)}
                  className={navLinkClass}
                >
                  <Zap className="w-4 h-4 text-amber-500" />
                  <span>Stress Simulator</span>
                </NavLink>
                <NavLink
                  to="/audit"
                  onClick={() => setDevLabOpen(false)}
                  className={navLinkClass}
                >
                  <ClipboardList className="w-4 h-4 text-indigo-600" />
                  <span>Live Audit Log</span>
                </NavLink>
              </div>
            )}
          </div>

          {user?.role === 'admin' && (
            <NavLink to="/admin" className={navLinkClass}>
              <Shield className="w-4 h-4 text-violet-600" />
              <span className="hidden md:inline">Admin</span>
            </NavLink>
          )}
        </nav>

        <div className="flex items-center gap-2.5">
          <div
            className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border ${
              socketConnected
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-rose-50 text-rose-700 border-rose-200'
            }`}
          >
            {socketConnected ? (
              <>
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <Wifi className="w-3.5 h-3.5" />
                <span>Live</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5" />
                <span>Offline</span>
              </>
            )}
          </div>

          <div className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-xs text-slate-700">
            <User className="w-3.5 h-3.5 text-teal-600" />
            <span className="max-w-[120px] truncate font-mono">{displayIdentity}</span>
          </div>

          <button
            onClick={logout}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 transition-colors"
            title="Sign out"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </div>
    </header>
  );
}
