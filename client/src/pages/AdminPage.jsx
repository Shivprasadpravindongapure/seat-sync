import React, { useState, useEffect, useCallback } from 'react';
import {
  Bus,
  MapPin,
  ShieldAlert,
  Plus,
  Trash2,
  Save,
  Zap,
  Ticket,
  Users,
  XCircle,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import api from '../services/api';
import { socket } from '../services/socket';
import { useToast } from '../context/ToastContext';

const ROLES_MATRIX = [
  {
    role: 'Super Admin',
    badge: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    scope: 'Full Platform Control (JWT role: "admin")',
    responsibilities: [
      'Create/modify transit routes, stations & boarding/dropping points',
      'Provision Trains, Buses, Flights & Travels across all layouts',
      'Configure global Hold TTL, Convenience Fee, GST %, & Tatkal rules',
      'Monitor live bookings, issue admin cancellations & reset demo state',
    ],
  },
  {
    role: 'Fleet Partner / Operator',
    badge: 'bg-teal-100 text-teal-800 border-teal-200',
    scope: 'Vehicle Onboarding (/partner)',
    responsibilities: [
      'Register own Buses, Trains, Flights, or Travels on existing routes',
      'Auto-generate coach/cabin seat & berth maps (3AC, 2+1, 3+3, 2+2)',
      'Set per-leg fares, departure/arrival schedules, & Tatkal tags',
    ],
  },
  {
    role: 'Passenger',
    badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    scope: 'Booking & Trip Management (JWT role: "user")',
    responsibilities: [
      'Search Trains, Buses, Flights & Travels by date, quota & class',
      'Lock up to 6 seats atomically (5-min Redis TTL) & pay via Razorpay',
      'Receive PNR, Payment Slip & Gmail E-Ticket; cancel for instant refund',
      'Join Live Redis Sorted Set Waitlist when vehicles are full',
    ],
  },
];

export default function AdminPage() {
  const [tab, setTab] = useState('buses'); // 'buses' | 'routes' | 'bookings' | 'policies'
  const [overview, setOverview] = useState({
    routes: [],
    stations: [],
    buses: [],
    policies: [],
    recentBookings: [],
    stats: { total_bookings: 0, cancelled_bookings: 0, total_revenue: 0 },
  });
  const [loading, setLoading] = useState(true);
  const { addToast } = useToast();

  const [busForm, setBusForm] = useState({
    route_id: '',
    mode: 'BUS',
    layout_type: 'SLEEPER_2_1',
    bus_number: '',
    bus_name: '',
    bus_type: 'AC Sleeper (2+1)',
    total_seats: 30,
    price_per_leg: 300,
    departure_time: '21:00',
    arrival_time: '06:30',
    is_tatkal: false,
  });

  const [routeForm, setRouteForm] = useState({
    name: '',
    code: '',
    stopsText:
      'Bangalore|Majestic|Electronic City\nMysore|KSRTC Central|Ring Road\nOoty|Charing Cross|Ooty Central',
  });

  const [policyMap, setPolicyMap] = useState({});

  const fetchOverview = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await api.get('/admin/overview');
        setOverview(res.data);
        if (res.data.routes?.length > 0 && !busForm.route_id) {
          setBusForm((prev) => ({ ...prev, route_id: String(res.data.routes[0].id) }));
        }
        const pMap = {};
        for (const p of res.data.policies || []) {
          pMap[p.key] = p.value;
        }
        setPolicyMap(pMap);
      } catch (err) {
        addToast(err.response?.data?.error || 'Failed to load admin overview', 'error');
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [addToast, busForm.route_id]
  );

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  // Real-Time Socket.io Sync for Admin Dashboard
  useEffect(() => {
    const refreshLive = () => fetchOverview(true);
    socket.on('seat_updated', refreshLive);
    socket.on('fleet_updated', refreshLive);
    socket.on('policy_updated', refreshLive);
    return () => {
      socket.off('seat_updated', refreshLive);
      socket.off('fleet_updated', refreshLive);
      socket.off('policy_updated', refreshLive);
    };
  }, [fetchOverview]);

  const handleModeChange = (mode) => {
    const defaults = {
      BUS: { layout_type: 'SLEEPER_2_1', bus_type: 'AC Sleeper (2+1)', total_seats: 30 },
      TRAIN: { layout_type: 'TRAIN_3AC', bus_type: '3AC Tier', total_seats: 32 },
      FLIGHT: { layout_type: 'FLIGHT_3_3', bus_type: 'Economy (A320)', total_seats: 36 },
      TRAVELS: { layout_type: 'SEATER_2_2', bus_type: 'Force Urbania 16-Seater', total_seats: 16 },
    }[mode];
    setBusForm((prev) => ({ ...prev, mode, ...defaults }));
  };

  const handleCreateBus = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/buses', {
        ...busForm,
        route_id: Number(busForm.route_id),
        total_seats: Number(busForm.total_seats),
        price_per_leg: Number(busForm.price_per_leg),
      });
      addToast(`${busForm.mode} ${busForm.bus_number} created with ${busForm.total_seats} seats!`, 'success');
      setBusForm((prev) => ({ ...prev, bus_number: '', bus_name: '' }));
      fetchOverview(true);
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to create vehicle', 'error');
    }
  };

  const handleToggleTatkal = async (bus) => {
    try {
      await api.patch(`/admin/buses/${bus.id}`, { is_tatkal: !bus.is_tatkal });
      addToast(`Updated Tatkal status for ${bus.bus_number}`, 'success');
      fetchOverview(true);
    } catch {
      addToast('Failed to update vehicle', 'error');
    }
  };

  const handleDeleteBus = async (bus) => {
    try {
      await api.delete(`/admin/buses/${bus.id}`);
      addToast(`Deleted ${bus.bus_number}`, 'info');
      fetchOverview(true);
    } catch {
      addToast('Failed to delete vehicle', 'error');
    }
  };

  const handleCreateRoute = async (e) => {
    e.preventDefault();
    const stops = routeForm.stopsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [name, pickup_point, dropping_point] = line.split('|').map((s) => s.trim());
        return { name, pickup_point, dropping_point };
      });

    if (stops.length < 2) {
      addToast('Enter at least 2 stops (City|Pickup|Dropping per line).', 'error');
      return;
    }

    try {
      await api.post('/admin/routes', {
        name: routeForm.name,
        code: routeForm.code,
        stops,
      });
      addToast(`Route ${routeForm.name} created!`, 'success');
      setRouteForm((prev) => ({ ...prev, name: '', code: '' }));
      fetchOverview(true);
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to create route', 'error');
    }
  };

  const handleAdminCancelBooking = async (booking) => {
    try {
      const res = await api.post(`/bookings/${booking.id}/cancel`);
      addToast(`Cancelled PNR ${booking.pnr}. Refund: ₹${res.data.refundAmount}`, 'info');
      fetchOverview(true);
    } catch (err) {
      addToast(err.response?.data?.error || 'Cancel failed', 'error');
    }
  };

  const handleSavePolicies = async (e) => {
    e.preventDefault();
    try {
      await api.put('/admin/policies', { policies: policyMap });
      addToast('Admin policies updated in real time!', 'success');
      fetchOverview(true);
    } catch {
      addToast('Failed to update policies', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-teal-700 via-teal-600 to-indigo-700 rounded-3xl p-6 text-white shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-300 animate-pulse" />
            <span className="text-xs font-bold uppercase tracking-wider text-teal-100">
              Real-Time Admin Control Center
            </span>
          </div>
          <h1 className="text-2xl font-bold mt-1">Fleet, Routes, Bookings & RBAC Governance</h1>
        </div>
        <button
          type="button"
          onClick={() => fetchOverview(false)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold border border-white/20 transition-all"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Sync Now</span>
        </button>
      </div>

      {/* Live KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="text-xs text-slate-500 font-semibold uppercase">Active Routes</div>
          <div className="text-2xl font-mono font-bold text-slate-900 mt-1">
            {overview.routes.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="text-xs text-slate-500 font-semibold uppercase">Live Fleet</div>
          <div className="text-2xl font-mono font-bold text-teal-700 mt-1">
            {overview.buses.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="text-xs text-slate-500 font-semibold uppercase">Confirmed Tickets</div>
          <div className="text-2xl font-mono font-bold text-emerald-600 mt-1">
            {overview.stats?.total_bookings || 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
          <div className="text-xs text-slate-500 font-semibold uppercase">Total Revenue</div>
          <div className="text-2xl font-mono font-bold text-indigo-700 mt-1">
            ₹{Number(overview.stats?.total_revenue || 0).toLocaleString()}
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 bg-white p-1.5 rounded-2xl border border-slate-200 w-fit shadow-sm">
        {[
          { id: 'buses', label: 'Fleet & Vehicles', icon: Bus },
          { id: 'routes', label: 'Routes & Stops', icon: MapPin },
          { id: 'bookings', label: 'Live Bookings', icon: Ticket },
          { id: 'policies', label: 'Roles & Policies', icon: ShieldAlert },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                tab === item.id
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="text-sm text-slate-500 py-8">Loading live control center...</div>
      ) : tab === 'buses' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Add Vehicle Form */}
          <form
            onSubmit={handleCreateBus}
            className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4 h-fit"
          >
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Plus className="w-4 h-4 text-teal-600" />
              <span>Add Vehicle to Route</span>
            </h2>

            <div className="grid grid-cols-4 gap-1.5">
              {['BUS', 'TRAIN', 'FLIGHT', 'TRAVELS'].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => handleModeChange(m)}
                  className={`py-1.5 rounded-lg text-[11px] font-bold border ${
                    busForm.mode === m
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Route</label>
              <select
                required
                value={busForm.route_id}
                onChange={(e) => setBusForm({ ...busForm, route_id: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm"
              >
                {overview.routes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Vehicle / Train No.
                </label>
                <input
                  required
                  value={busForm.bus_number}
                  onChange={(e) => setBusForm({ ...busForm, bus_number: e.target.value })}
                  placeholder="MH-14-SS-9901"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Layout</label>
                <select
                  value={busForm.layout_type}
                  onChange={(e) => setBusForm({ ...busForm, layout_type: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                >
                  <option value="SLEEPER_2_1">Sleeper (2+1)</option>
                  <option value="SEATER_2_2">Seater (2+2)</option>
                  <option value="TRAIN_3AC">Train 3AC (8-Berth)</option>
                  <option value="FLIGHT_3_3">Flight (3+3)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Vehicle / Operator Name
              </label>
              <input
                required
                value={busForm.bus_name}
                onChange={(e) => setBusForm({ ...busForm, bus_name: e.target.value })}
                placeholder="e.g. Vande Bharat Express"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Total Seats
                </label>
                <input
                  type="number"
                  min={4}
                  max={80}
                  value={busForm.total_seats}
                  onChange={(e) => setBusForm({ ...busForm, total_seats: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Price / Leg (₹)
                </label>
                <input
                  type="number"
                  min={50}
                  value={busForm.price_per_leg}
                  onChange={(e) => setBusForm({ ...busForm, price_per_leg: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Departure</label>
                <input
                  value={busForm.departure_time}
                  onChange={(e) => setBusForm({ ...busForm, departure_time: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Arrival</label>
                <input
                  value={busForm.arrival_time}
                  onChange={(e) => setBusForm({ ...busForm, arrival_time: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={busForm.is_tatkal}
                onChange={(e) => setBusForm({ ...busForm, is_tatkal: e.target.checked })}
                className="rounded border-slate-300 text-teal-600"
              />
              <span>Enable Tatkal Priority Tag</span>
            </label>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm transition-colors"
            >
              Publish Vehicle Live
            </button>
          </form>

          {/* Fleet List */}
          <div className="lg:col-span-2 space-y-3">
            {overview.buses.map((bus) => (
              <div
                key={bus.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-700 text-[10px] font-bold">
                      {bus.mode}
                    </span>
                    <span className="font-bold text-slate-900">{bus.bus_name}</span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-xs font-mono text-slate-600">
                      {bus.bus_number}
                    </span>
                    {bus.is_tatkal && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                        <Zap className="w-3 h-3" /> Tatkal
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 mt-1.5 flex flex-wrap gap-2">
                    <span>{bus.route_name}</span>
                    <span>•</span>
                    <span>
                      {bus.departure_time} → {bus.arrival_time}
                    </span>
                    <span>•</span>
                    <span className="font-mono text-teal-700 font-semibold">
                      {bus.total_seats} Seats ({bus.layout_type}) | ₹{bus.price_per_leg}/leg
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleTatkal(bus)}
                    className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold"
                  >
                    {bus.is_tatkal ? 'Disable Tatkal' : 'Mark Tatkal'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteBus(bus)}
                    className="p-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200"
                    title="Delete Vehicle"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : tab === 'routes' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleCreateRoute}
            className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4 h-fit"
          >
            <h2 className="text-base font-bold text-slate-900">
              Create Route & Boarding/Dropping Points
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Route Name
                </label>
                <input
                  required
                  value={routeForm.name}
                  onChange={(e) => setRouteForm({ ...routeForm, name: e.target.value })}
                  placeholder="Bangalore → Ooty"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Route Code
                </label>
                <input
                  required
                  value={routeForm.code}
                  onChange={(e) => setRouteForm({ ...routeForm, code: e.target.value })}
                  placeholder="BLR-OOTY"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Stops (1 per line: <code>City | Pickup | Dropping</code>)
              </label>
              <textarea
                rows={5}
                value={routeForm.stopsText}
                onChange={(e) => setRouteForm({ ...routeForm, stopsText: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm"
            >
              Publish Route & Stops
            </button>
          </form>

          <div className="space-y-4">
            {overview.routes.map((route) => {
              const stops = overview.stations.filter((s) => s.route_id === route.id);
              return (
                <div
                  key={route.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm"
                >
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-bold text-slate-900">{route.name}</h3>
                    <span className="px-2 py-0.5 rounded bg-teal-50 font-mono text-xs font-bold text-teal-700">
                      {route.code}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {stops.map((st) => (
                      <div
                        key={st.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 gap-1"
                      >
                        <span className="font-bold text-slate-800">
                          {st.stop_order}. {st.name}
                        </span>
                        <span className="text-slate-500">
                          Pickup: <strong className="text-emerald-700">{st.pickup_point}</strong> |
                          Drop: <strong className="text-amber-700">{st.dropping_point}</strong>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : tab === 'bookings' ? (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">
              Real-Time Bookings & Refund Monitor ({overview.recentBookings?.length || 0})
            </h2>
            <span className="text-xs text-emerald-700 font-semibold">Auto-updates live</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-mono uppercase text-slate-500">
                  <th className="py-3 px-4">PNR / Seat</th>
                  <th className="py-3 px-4">Vehicle</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(overview.recentBookings || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-500">
                      No bookings yet.
                    </td>
                  </tr>
                ) : (
                  overview.recentBookings.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono">
                        <div className="font-bold text-slate-900">{b.pnr}</div>
                        <div className="text-xs text-teal-700">Seat {b.seat_number}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{b.bus_name}</div>
                        <div className="text-xs text-slate-500 font-mono">
                          {b.mode} • {b.bus_number}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-600">
                        {String(b.travel_date).slice(0, 10)}
                      </td>
                      <td className="py-3 px-4 font-mono font-bold text-teal-700">₹{b.amount}</td>
                      <td className="py-3 px-4 text-xs font-bold">
                        <span
                          className={
                            b.status === 'CANCELLED' ? 'text-rose-600' : 'text-emerald-700'
                          }
                        >
                          {b.status}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {b.status === 'CONFIRMED' && (
                          <button
                            type="button"
                            onClick={() => handleAdminCancelBooking(b)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Cancel</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Roles & Responsibilities Matrix */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
              <div className="flex items-center gap-2 mb-4">
                <Users className="w-5 h-5 text-teal-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Roles & Responsibilities Matrix (RBAC)
                </h2>
              </div>
              <div className="space-y-4">
                {ROLES_MATRIX.map((r) => (
                  <div
                    key={r.role}
                    className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                  >
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${r.badge}`}>
                        {r.role}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500">{r.scope}</span>
                    </div>
                    <ul className="space-y-1 text-xs text-slate-700">
                      {r.responsibilities.map((item, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Live Platform Policies */}
          <form
            onSubmit={handleSavePolicies}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900">Live Platform & Fee Policies</h2>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Hold TTL (sec)
                </label>
                <input
                  type="number"
                  value={policyMap.hold_ttl_seconds || 300}
                  onChange={(e) => setPolicyMap({ ...policyMap, hold_ttl_seconds: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Conv. Fee (₹)
                </label>
                <input
                  type="number"
                  value={policyMap.convenience_fee || 25}
                  onChange={(e) => setPolicyMap({ ...policyMap, convenience_fee: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">GST (%)</label>
                <input
                  type="number"
                  value={policyMap.gst_percent || 5}
                  onChange={(e) => setPolicyMap({ ...policyMap, gst_percent: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Cancellation Policy
              </label>
              <textarea
                rows={3}
                value={policyMap.cancellation_policy || ''}
                onChange={(e) =>
                  setPolicyMap({ ...policyMap, cancellation_policy: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Tatkal Booking Policy
              </label>
              <textarea
                rows={3}
                value={policyMap.tatkal_policy || ''}
                onChange={(e) => setPolicyMap({ ...policyMap, tatkal_policy: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
              />
            </div>

            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm"
            >
              <Save className="w-4 h-4" />
              <span>Save Policies Live</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
