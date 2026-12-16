import React, { useState, useEffect, useCallback } from 'react';
import { ClipboardList, RotateCcw, Sparkles, RefreshCw } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';

export default function AuditLogPage() {
  const [bookings, setBookings] = useState([]);
  const [stats, setStats] = useState({
    totalBookings: 0,
    distinctSeatsBooked: 0,
    reusedSeatsCount: 0,
    reusedSeats: [],
  });
  const [loading, setLoading] = useState(true);
  const [resetting, setResetting] = useState(false);
  const { addToast } = useToast();

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/bookings/logs');
      setBookings(res.data.bookings || []);
      setStats(
        res.data.stats || {
          totalBookings: 0,
          distinctSeatsBooked: 0,
          reusedSeatsCount: 0,
          reusedSeats: [],
        }
      );
    } catch {
      addToast('Failed to load audit logs', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const handleReset = async () => {
    setResetting(true);
    try {
      await api.post('/admin/reset');
      addToast('All bookings and Redis holds cleared!', 'success');
      fetchLogs();
    } catch {
      addToast('Failed to reset demo data', 'error');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600">
            <ClipboardList className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Live Audit & Multi-Leg Viewer</h1>
            <p className="text-xs text-slate-500">
              Inspect confirmed PostgreSQL bookings across vehicles and multi-leg seat reuse.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={fetchLogs}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            disabled={resetting}
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{resetting ? 'Resetting...' : 'Reset Demo Data'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <div className="text-xs text-slate-500 uppercase tracking-wider">Confirmed Bookings</div>
          <div className="text-3xl font-mono font-bold text-slate-900 mt-1.5">
            {stats.totalBookings}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <div className="text-xs text-slate-500 uppercase tracking-wider">Distinct Seats Used</div>
          <div className="text-3xl font-mono font-bold text-indigo-600 mt-1.5">
            {stats.distinctSeatsBooked}
          </div>
        </div>
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5">
          <div className="flex items-center gap-1.5 text-xs text-emerald-700 uppercase tracking-wider font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Multi-Leg Reused Seats</span>
          </div>
          <div className="text-3xl font-mono font-bold text-emerald-700 mt-1.5">
            {stats.reusedSeatsCount}
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-mono uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-4">PNR / Seat</th>
                <th className="py-3.5 px-4">Segment</th>
                <th className="py-3.5 px-4">Payment</th>
                <th className="py-3.5 px-4">Fare</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Loading audit log...
                  </td>
                </tr>
              ) : bookings.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    No bookings yet.
                  </td>
                </tr>
              ) : (
                bookings.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4 font-mono">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">{b.seat_number}</span>
                        <span className="text-xs text-teal-700">{b.bus_number}</span>
                        {b.is_reused_seat && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                            Reused
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400">{b.pnr}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      <span className="font-medium">{b.from_station}</span>
                      <span className="text-slate-400 mx-1.5">→</span>
                      <span className="font-medium">{b.to_station}</span>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600">
                      {b.payment_method || 'UPI'} • {b.payment_id || 'PAID'}
                    </td>
                    <td className="py-3 px-4 font-mono text-teal-700 font-bold">₹{b.amount}</td>
                    <td className="py-3 px-4 text-xs font-bold">
                      <span
                        className={
                          b.status === 'CANCELLED' ? 'text-rose-600' : 'text-emerald-700'
                        }
                      >
                        {b.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500">
                      {new Date(b.created_at).toLocaleTimeString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
