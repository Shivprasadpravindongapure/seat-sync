import React, { useState, useEffect, useCallback } from 'react';
import { Bus, MapPin, ShieldAlert, Plus, Trash2, Save, Zap } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';

export default function AdminPage() {
  const [tab, setTab] = useState('buses'); // 'buses' | 'routes' | 'policies'
  const [overview, setOverview] = useState({
    routes: [],
    stations: [],
    buses: [],
    policies: [],
    stats: { total_bookings: 0, total_revenue: 0 },
  });
  const [loading, setLoading] = useState(true);
  const { addToast } = useToast();

  // New Bus form
  const [busForm, setBusForm] = useState({
    route_id: '',
    bus_number: '',
    bus_name: '',
    bus_type: 'AC Sleeper',
    total_seats: 40,
    price_per_leg: 280,
    departure_time: '21:00',
    arrival_time: '06:30',
    is_tatkal: false,
  });

  // New Route form
  const [routeForm, setRouteForm] = useState({
    name: '',
    code: '',
    stopsText: 'Delhi|Kashmere Gate|ISBT\nJaipur|Sindhi Camp|Narayan Singh Circle\nUdaipur|Udiapole|Reti Stand',
  });

  // Policies form
  const [policyMap, setPolicyMap] = useState({});

  const fetchOverview = useCallback(async () => {
    setLoading(true);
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
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const handleCreateBus = async (e) => {
    e.preventDefault();
    try {
      await api.post('/admin/buses', {
        ...busForm,
        route_id: Number(busForm.route_id),
        total_seats: Number(busForm.total_seats),
        price_per_leg: Number(busForm.price_per_leg),
      });
      addToast(`Bus ${busForm.bus_number} created with ${busForm.total_seats} seats!`, 'success');
      setBusForm((prev) => ({ ...prev, bus_number: '', bus_name: '' }));
      fetchOverview();
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to create bus', 'error');
    }
  };

  const handleToggleTatkal = async (bus) => {
    try {
      await api.patch(`/admin/buses/${bus.id}`, { is_tatkal: !bus.is_tatkal });
      addToast(`Updated Tatkal status for ${bus.bus_number}`, 'success');
      fetchOverview();
    } catch {
      addToast('Failed to update bus', 'error');
    }
  };

  const handleDeleteBus = async (bus) => {
    try {
      await api.delete(`/admin/buses/${bus.id}`);
      addToast(`Deleted bus ${bus.bus_number}`, 'info');
      fetchOverview();
    } catch {
      addToast('Failed to delete bus', 'error');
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
      fetchOverview();
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to create route', 'error');
    }
  };

  const handleSavePolicies = async (e) => {
    e.preventDefault();
    try {
      await api.put('/admin/policies', { policies: policyMap });
      addToast('Admin policies updated in real time!', 'success');
      fetchOverview();
    } catch {
      addToast('Failed to update policies', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Admin KPI Banner */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="bg-slate-900/75 border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400 uppercase">Active Routes</div>
          <div className="text-2xl font-mono font-bold text-white mt-1">
            {overview.routes.length}
          </div>
        </div>
        <div className="bg-slate-900/75 border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400 uppercase">Total Buses</div>
          <div className="text-2xl font-mono font-bold text-indigo-400 mt-1">
            {overview.buses.length}
          </div>
        </div>
        <div className="bg-slate-900/75 border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400 uppercase">Confirmed Tickets</div>
          <div className="text-2xl font-mono font-bold text-emerald-400 mt-1">
            {overview.stats?.total_bookings || 0}
          </div>
        </div>
        <div className="bg-slate-900/75 border border-slate-800 rounded-2xl p-4">
          <div className="text-xs text-slate-400 uppercase">Total Revenue</div>
          <div className="text-2xl font-mono font-bold text-amber-400 mt-1">
            ₹{Number(overview.stats?.total_revenue || 0).toLocaleString()}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 bg-slate-900/70 p-1.5 rounded-xl border border-slate-800 w-fit">
        <button
          onClick={() => setTab('buses')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
            tab === 'buses' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          <Bus className="w-4 h-4" />
          <span>Manage Buses & Seats</span>
        </button>
        <button
          onClick={() => setTab('routes')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
            tab === 'routes' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          <MapPin className="w-4 h-4" />
          <span>Routes & Pickup/Drop Points</span>
        </button>
        <button
          onClick={() => setTab('policies')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all ${
            tab === 'policies' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          <ShieldAlert className="w-4 h-4" />
          <span>Admin Policies & Fees</span>
        </button>
      </div>

      {loading ? (
        <div className="text-sm text-slate-400 py-8">Loading admin data...</div>
      ) : tab === 'buses' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Add Bus Form */}
          <form
            onSubmit={handleCreateBus}
            className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-4 h-fit"
          >
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-indigo-400" />
              <span>Add New Bus to Route</span>
            </h2>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Route</label>
              <select
                required
                value={busForm.route_id}
                onChange={(e) => setBusForm({ ...busForm, route_id: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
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
                <label className="block text-xs text-slate-400 mb-1">Bus Number</label>
                <input
                  required
                  value={busForm.bus_number}
                  onChange={(e) => setBusForm({ ...busForm, bus_number: e.target.value })}
                  placeholder="MH-14-SS-9901"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Bus Type</label>
                <select
                  value={busForm.bus_type}
                  onChange={(e) => setBusForm({ ...busForm, bus_type: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  <option>AC Sleeper</option>
                  <option>Tatkal Express</option>
                  <option>AC Seater</option>
                  <option>Non-AC Seater</option>
                  <option>Executive Chair</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Bus Name</label>
              <input
                required
                value={busForm.bus_name}
                onChange={(e) => setBusForm({ ...busForm, bus_name: e.target.value })}
                placeholder="e.g. Royal Tatkal Express"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Total Seats (4-80)</label>
                <input
                  type="number"
                  min={4}
                  max={80}
                  step={4}
                  value={busForm.total_seats}
                  onChange={(e) => setBusForm({ ...busForm, total_seats: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Price / Leg (₹)</label>
                <input
                  type="number"
                  min={50}
                  value={busForm.price_per_leg}
                  onChange={(e) => setBusForm({ ...busForm, price_per_leg: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm font-mono text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Departure</label>
                <input
                  value={busForm.departure_time}
                  onChange={(e) => setBusForm({ ...busForm, departure_time: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Arrival</label>
                <input
                  value={busForm.arrival_time}
                  onChange={(e) => setBusForm({ ...busForm, arrival_time: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm font-mono text-white"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={busForm.is_tatkal}
                onChange={(e) => setBusForm({ ...busForm, is_tatkal: e.target.checked })}
                className="rounded border-slate-700 bg-slate-950 text-indigo-600"
              />
              <span>Enable Tatkal Express Priority Tag</span>
            </label>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm transition-colors"
            >
              Create Bus & Auto-Generate Seats
            </button>
          </form>

          {/* Existing Fleet List */}
          <div className="lg:col-span-2 space-y-3">
            {overview.buses.map((bus) => (
              <div
                key={bus.id}
                className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-white">{bus.bus_name}</span>
                    <span className="px-2 py-0.5 rounded-md bg-slate-800 text-xs font-mono text-indigo-300">
                      {bus.bus_number}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 text-[11px]">
                      {bus.bus_type}
                    </span>
                    {bus.is_tatkal && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[11px] font-semibold">
                        <Zap className="w-3 h-3" /> Tatkal
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-400 mt-1.5 flex flex-wrap gap-3">
                    <span>Route: {bus.route_name}</span>
                    <span>•</span>
                    <span>
                      {bus.departure_time} → {bus.arrival_time}
                    </span>
                    <span>•</span>
                    <span className="font-mono text-emerald-400">
                      {bus.total_seats} Seats | ₹{bus.price_per_leg}/leg
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleTatkal(bus)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-amber-300 transition-colors"
                  >
                    {bus.is_tatkal ? 'Disable Tatkal' : 'Mark Tatkal'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteBus(bus)}
                    className="p-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 transition-colors"
                    title="Delete Bus"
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
            className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-4 h-fit"
          >
            <h2 className="text-base font-bold text-white">Create New Route & Boarding/Dropping Stops</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Route Name</label>
                <input
                  required
                  value={routeForm.name}
                  onChange={(e) => setRouteForm({ ...routeForm, name: e.target.value })}
                  placeholder="Delhi → Udaipur Express"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Route Code</label>
                <input
                  required
                  value={routeForm.code}
                  onChange={(e) => setRouteForm({ ...routeForm, code: e.target.value })}
                  placeholder="DEL-UDR"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm font-mono text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Stops (1 per line: <code className="text-indigo-300">City | Pickup Point | Dropping Point</code>)
              </label>
              <textarea
                rows={5}
                value={routeForm.stopsText}
                onChange={(e) => setRouteForm({ ...routeForm, stopsText: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono text-white"
              />
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm"
            >
              Create Route & Stops
            </button>
          </form>

          <div className="space-y-4">
            {overview.routes.map((route) => {
              const stops = overview.stations.filter((s) => s.route_id === route.id);
              return (
                <div key={route.id} className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-bold text-white">{route.name}</h3>
                    <span className="px-2 py-0.5 rounded bg-slate-800 font-mono text-xs text-indigo-300">
                      {route.code}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {stops.map((st) => (
                      <div
                        key={st.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between text-xs bg-slate-950/70 border border-slate-800/80 rounded-xl px-3 py-2 gap-1"
                      >
                        <span className="font-semibold text-slate-200">
                          {st.stop_order}. {st.name}
                        </span>
                        <span className="text-slate-400">
                          Pickup: <span className="text-emerald-300">{st.pickup_point}</span> | Drop:{' '}
                          <span className="text-amber-300">{st.dropping_point}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSavePolicies}
          className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 max-w-2xl space-y-4"
        >
          <h2 className="text-base font-bold text-white">Platform & Tatkal Policies</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Hold TTL (Seconds)</label>
              <input
                type="number"
                value={policyMap.hold_ttl_seconds || 300}
                onChange={(e) => setPolicyMap({ ...policyMap, hold_ttl_seconds: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Convenience Fee (₹)</label>
              <input
                type="number"
                value={policyMap.convenience_fee || 25}
                onChange={(e) => setPolicyMap({ ...policyMap, convenience_fee: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">GST (%)</label>
              <input
                type="number"
                value={policyMap.gst_percent || 5}
                onChange={(e) => setPolicyMap({ ...policyMap, gst_percent: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm font-mono text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Cancellation Policy</label>
            <textarea
              rows={2}
              value={policyMap.cancellation_policy || ''}
              onChange={(e) => setPolicyMap({ ...policyMap, cancellation_policy: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Tatkal Booking Policy</label>
            <textarea
              rows={2}
              value={policyMap.tatkal_policy || ''}
              onChange={(e) => setPolicyMap({ ...policyMap, tatkal_policy: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white"
            />
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm"
          >
            <Save className="w-4 h-4" />
            <span>Save Policies Live</span>
          </button>
        </form>
      )}
    </div>
  );
}
