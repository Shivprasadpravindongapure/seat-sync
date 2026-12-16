import React, { useState, useEffect, useCallback } from 'react';
import { Car, Plus, Bus, TrainFront, Plane, Zap } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';

export default function PartnerPage() {
  const [routes, setRoutes] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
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

  const { addToast } = useToast();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [stRes, pvRes] = await Promise.all([
        api.get('/stations'),
        api.get('/partner/vehicles'),
      ]);
      const rList = stRes.data.routes || [];
      setRoutes(rList);
      if (rList.length > 0 && !form.route_id) {
        setForm((prev) => ({ ...prev, route_id: String(rList[0].id) }));
      }
      setVehicles(pvRes.data.vehicles || []);
    } catch {
      addToast('Failed to load partner data', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleModeChange = (mode) => {
    const defaults = {
      BUS: { layout_type: 'SLEEPER_2_1', bus_type: 'AC Sleeper (2+1)', total_seats: 30 },
      TRAIN: { layout_type: 'TRAIN_3AC', bus_type: '3AC Tier', total_seats: 32 },
      FLIGHT: { layout_type: 'FLIGHT_3_3', bus_type: 'Economy (A320)', total_seats: 36 },
      TRAVELS: { layout_type: 'SEATER_2_2', bus_type: 'Force Urbania 16-Seater', total_seats: 16 },
    }[mode];
    setForm((prev) => ({ ...prev, mode, ...defaults }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/partner/vehicles', {
        ...form,
        route_id: Number(form.route_id),
        total_seats: Number(form.total_seats),
        price_per_leg: Number(form.price_per_leg),
      });
      addToast(`Listed ${form.bus_name} (${form.bus_number}) live on SeatSync!`, 'success');
      setForm((prev) => ({ ...prev, bus_number: '', bus_name: '' }));
      loadData();
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to add vehicle', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700">
          <Car className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-slate-900">Partner & Fleet Onboarding</h1>
          <p className="text-xs text-slate-500">
            List your Bus, Train Coach, Flight, or Private Travels vehicle on any route and start
            accepting real-time bookings.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-4"
        >
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Plus className="w-4 h-4 text-teal-600" />
            <span>Register New Vehicle</span>
          </h2>

          {/* Mode Selector */}
          <div className="grid grid-cols-4 gap-1.5">
            {[
              { id: 'BUS', label: 'Bus', icon: Bus },
              { id: 'TRAIN', label: 'Train', icon: TrainFront },
              { id: 'FLIGHT', label: 'Flight', icon: Plane },
              { id: 'TRAVELS', label: 'Travels', icon: Car },
            ].map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleModeChange(m.id)}
                  className={`flex flex-col items-center gap-1 py-2 rounded-xl border text-xs font-semibold transition-all ${
                    form.mode === m.id
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-slate-50 text-slate-600 border-slate-200'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Route</label>
            <select
              required
              value={form.route_id}
              onChange={(e) => setForm({ ...form, route_id: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm"
            >
              {routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.code})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Vehicle / Flight No.
              </label>
              <input
                required
                value={form.bus_number}
                onChange={(e) => setForm({ ...form, bus_number: e.target.value })}
                placeholder="MH-12-TR-9001"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Seat Layout
              </label>
              <select
                value={form.layout_type}
                onChange={(e) => setForm({ ...form, layout_type: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
              >
                <option value="SLEEPER_2_1">Sleeper (2+1 Lower/Upper)</option>
                <option value="SEATER_2_2">Seater (2+2)</option>
                <option value="TRAIN_3AC">Train 3AC (8-Berth Bays)</option>
                <option value="FLIGHT_3_3">Flight (3+3 Cabin)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Operator / Vehicle Name
            </label>
            <input
              required
              value={form.bus_name}
              onChange={(e) => setForm({ ...form, bus_name: e.target.value })}
              placeholder="e.g. Purple Metrolink Volvo"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Total Seats (8-72)
              </label>
              <input
                type="number"
                min={8}
                max={72}
                value={form.total_seats}
                onChange={(e) => setForm({ ...form, total_seats: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Fare per Leg (₹)
              </label>
              <input
                type="number"
                min={50}
                value={form.price_per_leg}
                onChange={(e) => setForm({ ...form, price_per_leg: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Departure</label>
              <input
                value={form.departure_time}
                onChange={(e) => setForm({ ...form, departure_time: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Arrival</label>
              <input
                value={form.arrival_time}
                onChange={(e) => setForm({ ...form, arrival_time: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={form.is_tatkal}
              onChange={(e) => setForm({ ...form, is_tatkal: e.target.checked })}
              className="rounded border-slate-300 text-teal-600"
            />
            <span>Enable Tatkal Flash-Sale Tag</span>
          </label>

          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm transition-colors"
          >
            Publish Vehicle Live
          </button>
        </form>

        {/* Your Listed Vehicles */}
        <div className="lg:col-span-7 space-y-3">
          <h2 className="text-sm font-bold text-slate-800">
            Your Listed Vehicles ({vehicles.length})
          </h2>
          {loading ? (
            <div className="text-sm text-slate-500">Loading...</div>
          ) : vehicles.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
              You haven't listed any vehicles yet. Use the form on the left to add one!
            </div>
          ) : (
            vehicles.map((v) => (
              <div
                key={v.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex items-center justify-between gap-4"
              >
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-700 text-[10px] font-bold">
                      {v.mode}
                    </span>
                    <span className="font-bold text-slate-900">{v.bus_name}</span>
                    <span className="text-xs font-mono text-slate-500">{v.bus_number}</span>
                    {v.is_tatkal && (
                      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                        <Zap className="w-3 h-3" /> Tatkal
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {v.route_name} • {v.layout_type} • {v.total_seats} seats • ₹{v.price_per_leg}/leg
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
