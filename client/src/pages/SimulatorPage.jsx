import React, { useState, useEffect } from 'react';
import { Zap, Play, CheckCircle2, ShieldAlert, ServerCrash, Gauge } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';

export default function SimulatorPage() {
  const [stations, setStations] = useState([]);
  const [seats, setSeats] = useState([]);
  const [selectedSeatId, setSelectedSeatId] = useState('');
  const [fromOrder, setFromOrder] = useState(1);
  const [toOrder, setToOrder] = useState(3);
  const [concurrency, setConcurrency] = useState(50);
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState(null);

  const { addToast } = useToast();

  const loadData = async () => {
    try {
      const [stRes, seatRes] = await Promise.all([
        api.get('/stations'),
        api.get(`/seats?from=${fromOrder}&to=${toOrder}`),
      ]);
      setStations(stRes.data.stations || []);
      const avail = (seatRes.data.seats || []).filter((s) => s.status === 'AVAILABLE');
      setSeats(avail);
      if (avail.length > 0 && !avail.some((s) => String(s.id) === String(selectedSeatId))) {
        setSelectedSeatId(String(avail[0].id));
      }
    } catch {
      addToast('Failed to load seats for simulator', 'error');
    }
  };

  useEffect(() => {
    loadData();
  }, [fromOrder, toOrder]);

  const fireConcurrentRequests = async () => {
    if (!selectedSeatId) {
      addToast('No available seat selected. Reset demo data or pick another segment.', 'warning');
      return;
    }

    setRunning(true);
    setResults(null);

    const requests = Array.from({ length: concurrency }, (_, idx) => {
      const start = performance.now();
      return api
        .post('/seats/hold', {
          seatId: Number(selectedSeatId),
          fromOrder,
          toOrder,
          virtualUserId: `sim-${Date.now()}-${idx + 1}`,
        })
        .then((res) => ({
          status: res.status,
          latency: performance.now() - start,
        }))
        .catch((err) => ({
          status: err.response?.status || 500,
          latency: performance.now() - start,
        }));
    });

    const settled = await Promise.all(requests);
    const winners = settled.filter((r) => r.status === 200).length;
    const conflicts = settled.filter((r) => r.status === 409).length;
    const errors = settled.filter((r) => r.status >= 500).length;
    const latencies = settled.map((r) => r.latency).sort((a, b) => a - b);
    const avgLatency =
      latencies.reduce((acc, v) => acc + v, 0) / Math.max(1, latencies.length);
    const p95Index = Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95));

    setResults({
      total: settled.length,
      winners,
      conflicts,
      errors,
      avgMs: Math.round(avgLatency),
      p95Ms: Math.round(latencies[p95Index] || 0),
    });

    setRunning(false);
    loadData();
    if (winners === 1 && errors === 0) {
      addToast(`Zero race conditions! 1 winner, ${conflicts} clean 409 rejections.`, 'success');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 shadow-xl">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <Zap className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">Concurrency Stress-Test Simulator</h1>
            <p className="text-xs text-slate-400">
              Fire simultaneous <code className="text-indigo-300">Promise.all()</code> requests
              against the Redis Lua atomic lock engine.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Target Seat</label>
            <select
              value={selectedSeatId}
              onChange={(e) => setSelectedSeatId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-sm text-white"
            >
              {seats.length === 0 ? (
                <option value="">No available seats</option>
              ) : (
                seats.map((s) => (
                  <option key={s.id} value={s.id}>
                    Seat {s.seatNumber} (Available)
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">From Station</label>
            <select
              value={fromOrder}
              onChange={(e) => {
                const v = Number(e.target.value);
                setFromOrder(v);
                if (v >= toOrder) setToOrder(v + 1);
              }}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-sm text-white"
            >
              {stations.slice(0, -1).map((st) => (
                <option key={st.id} value={st.stop_order}>
                  {st.stop_order}. {st.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">To Station</label>
            <select
              value={toOrder}
              onChange={(e) => setToOrder(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-sm text-white"
            >
              {stations.map((st) => (
                <option key={st.id} value={st.stop_order} disabled={st.stop_order <= fromOrder}>
                  {st.stop_order}. {st.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              Simultaneous Users
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[25, 50, 100].map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setConcurrency(level)}
                  className={`py-2.5 rounded-xl text-xs font-mono font-bold border transition-all ${
                    concurrency === level
                      ? 'bg-indigo-600 border-indigo-500 text-white'
                      : 'bg-slate-950 border-slate-700/80 text-slate-400 hover:text-white'
                  }`}
                >
                  {level}x
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-6">
          <button
            type="button"
            disabled={running || !selectedSeatId}
            onClick={fireConcurrentRequests}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50 text-white font-semibold text-sm shadow-lg shadow-indigo-600/25 transition-all"
          >
            <Play className="w-4 h-4" />
            <span>
              {running
                ? `Firing ${concurrency} Concurrent Requests...`
                : `Fire ${concurrency} Concurrent Requests`}
            </span>
          </button>
        </div>
      </div>

      {results && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
            <div className="text-xs text-slate-400 uppercase tracking-wider">Total Requests</div>
            <div className="text-3xl font-mono font-bold text-white mt-2">{results.total}</div>
          </div>

          <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-2xl p-5">
            <div className="flex items-center gap-2 text-xs text-emerald-300 uppercase tracking-wider">
              <CheckCircle2 className="w-4 h-4" />
              <span>Winners (200 OK)</span>
            </div>
            <div className="text-3xl font-mono font-bold text-emerald-400 mt-2">
              {results.winners}
            </div>
          </div>

          <div className="bg-amber-950/30 border border-amber-500/30 rounded-2xl p-5">
            <div className="flex items-center gap-2 text-xs text-amber-300 uppercase tracking-wider">
              <ShieldAlert className="w-4 h-4" />
              <span>Clean 409 Conflicts</span>
            </div>
            <div className="text-3xl font-mono font-bold text-amber-400 mt-2">
              {results.conflicts}
            </div>
          </div>

          <div className="bg-rose-950/30 border border-rose-500/30 rounded-2xl p-5">
            <div className="flex items-center gap-2 text-xs text-rose-300 uppercase tracking-wider">
              <ServerCrash className="w-4 h-4" />
              <span>5xx Server Errors</span>
            </div>
            <div className="text-3xl font-mono font-bold text-rose-400 mt-2">{results.errors}</div>
          </div>

          <div className="bg-indigo-950/30 border border-indigo-500/30 rounded-2xl p-5">
            <div className="flex items-center gap-2 text-xs text-indigo-300 uppercase tracking-wider">
              <Gauge className="w-4 h-4" />
              <span>p95 / Avg Latency</span>
            </div>
            <div className="text-2xl font-mono font-bold text-indigo-300 mt-2">
              {results.p95Ms}ms <span className="text-sm text-slate-400">/ {results.avgMs}ms</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
