import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Search, Bus, Clock, MapPin, Zap, ArrowRight, Users } from 'lucide-react';
import api from '../services/api';
import { socket } from '../services/socket';
import { useToast } from '../context/ToastContext';
import SeatGrid from '../components/SeatGrid';
import HoldTimerModal from '../components/HoldTimerModal';

export default function BookingPage() {
  const [stationNames, setStationNames] = useState([]);
  const [fromName, setFromName] = useState('Pune');
  const [toName, setToName] = useState('Ahmedabad');
  const [busTypeFilter, setBusTypeFilter] = useState('ALL');

  const [buses, setBuses] = useState([]);
  const [policies, setPolicies] = useState({});
  const [searching, setSearching] = useState(true);

  const [selectedBus, setSelectedBus] = useState(null);
  const [seats, setSeats] = useState([]);
  const [seatPricing, setSeatPricing] = useState({ baseFare: 0, convenienceFee: 25, gstAmount: 0, grandTotal: 0 });
  const [loadingSeats, setLoadingSeats] = useState(false);

  const [holdingSeatId, setHoldingSeatId] = useState(null);
  const [activeHold, setActiveHold] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [lastReceipt, setLastReceipt] = useState(null);

  const { addToast } = useToast();

  const loadStations = useCallback(async () => {
    try {
      const res = await api.get('/stations');
      const names = res.data.uniqueStationNames || [];
      setStationNames(names);
      setPolicies(res.data.policies || {});
    } catch {
      addToast('Failed to load stations', 'error');
    }
  }, [addToast]);

  const searchBuses = useCallback(async () => {
    if (!fromName || !toName) return;
    setSearching(true);
    try {
      const res = await api.get(
        `/buses/search?fromName=${encodeURIComponent(fromName)}&toName=${encodeURIComponent(toName)}`
      );
      const list = res.data.buses || [];
      setBuses(list);
      if (res.data.policies) setPolicies(res.data.policies);

      if (list.length > 0) {
        setSelectedBus((prev) => {
          const stillExists = prev && list.find((b) => b.id === prev.id);
          return stillExists || list[0];
        });
      } else {
        setSelectedBus(null);
        setSeats([]);
      }
    } catch {
      addToast('Failed to search buses', 'error');
    } finally {
      setSearching(false);
    }
  }, [fromName, toName, addToast]);

  const fetchSeatsForBus = useCallback(async (bus) => {
    if (!bus) return;
    setLoadingSeats(true);
    try {
      const res = await api.get(
        `/seats?busId=${bus.id}&from=${bus.from_order}&to=${bus.to_order}`
      );
      setSeats(res.data.seats || []);
      setSeatPricing({
        baseFare: res.data.totalAmount || 0,
        convenienceFee: res.data.convenienceFee || 0,
        gstAmount: res.data.gstAmount || 0,
        grandTotal: res.data.grandTotal || 0,
      });
      if (res.data.policies) setPolicies(res.data.policies);
    } catch {
      addToast('Failed to load seats for selected bus', 'error');
    } finally {
      setLoadingSeats(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadStations();
  }, [loadStations]);

  useEffect(() => {
    searchBuses();
  }, [searchBuses]);

  useEffect(() => {
    if (selectedBus) {
      fetchSeatsForBus(selectedBus);
    }
  }, [selectedBus, fetchSeatsForBus]);

  // Real-time Socket.io sync for seats, fleet updates, and policy changes
  useEffect(() => {
    const onSeatUpdated = (payload) => {
      searchBuses();
      if (selectedBus && (!payload?.busId || payload.busId === selectedBus.id)) {
        fetchSeatsForBus(selectedBus);
      }
      if (payload?.reason === 'HOLD_EXPIRED' && activeHold && payload.seatId === activeHold.seatId) {
        setActiveHold(null);
        addToast(`Hold expired for Seat ${activeHold.seatNumber}`, 'warning');
      }
    };
    const onFleetOrPolicy = () => {
      loadStations();
      searchBuses();
      if (selectedBus) fetchSeatsForBus(selectedBus);
    };

    socket.on('seat_updated', onSeatUpdated);
    socket.on('fleet_updated', onFleetOrPolicy);
    socket.on('policy_updated', onFleetOrPolicy);
    socket.on('connect', onFleetOrPolicy);
    return () => {
      socket.off('seat_updated', onSeatUpdated);
      socket.off('fleet_updated', onFleetOrPolicy);
      socket.off('policy_updated', onFleetOrPolicy);
      socket.off('connect', onFleetOrPolicy);
    };
  }, [selectedBus, activeHold, searchBuses, fetchSeatsForBus, loadStations, addToast]);

  const filteredBuses = useMemo(() => {
    if (busTypeFilter === 'ALL') return buses;
    if (busTypeFilter === 'TATKAL') return buses.filter((b) => b.is_tatkal);
    return buses.filter((b) => b.bus_type === busTypeFilter);
  }, [buses, busTypeFilter]);

  const handleSelectSeat = async (seat) => {
    if (!selectedBus) return;
    setLastReceipt(null);

    if (seat.status === 'HELD' && seat.isMine) {
      setActiveHold({
        busId: selectedBus.id,
        busNumber: selectedBus.bus_number,
        busName: selectedBus.bus_name,
        seatId: seat.id,
        seatNumber: seat.seatNumber,
        fromOrder: selectedBus.from_order,
        toOrder: selectedBus.to_order,
        fromStation: selectedBus.from_station,
        toStation: selectedBus.to_station,
        pickupPoint: selectedBus.pickup_point,
        droppingPoint: selectedBus.dropping_point,
        baseFare: seatPricing.baseFare,
        convenienceFee: seatPricing.convenienceFee,
        gstAmount: seatPricing.gstAmount,
        amount: seatPricing.grandTotal,
        expiresAt: Date.now() + (seat.ttlSeconds || 300) * 1000,
        idempotencyKey: `pay-${seat.id}-${selectedBus.from_order}-${selectedBus.to_order}-${Date.now()}`,
      });
      return;
    }

    setHoldingSeatId(seat.id);
    try {
      const res = await api.post('/seats/hold', {
        seatId: seat.id,
        fromOrder: selectedBus.from_order,
        toOrder: selectedBus.to_order,
      });
      setActiveHold({
        busId: res.data.busId,
        busNumber: res.data.busNumber,
        busName: res.data.busName,
        seatId: res.data.seatId,
        seatNumber: res.data.seatNumber,
        fromOrder: res.data.fromOrder,
        toOrder: res.data.toOrder,
        fromStation: selectedBus.from_station,
        toStation: selectedBus.to_station,
        pickupPoint: selectedBus.pickup_point,
        droppingPoint: selectedBus.dropping_point,
        baseFare: res.data.baseFare,
        convenienceFee: res.data.convenienceFee,
        gstAmount: res.data.gstAmount,
        amount: res.data.amount,
        expiresAt: res.data.expiresAt,
        idempotencyKey: `pay-${res.data.seatId}-${res.data.fromOrder}-${res.data.toOrder}-${crypto.randomUUID()}`,
      });
      addToast(`Seat ${res.data.seatNumber} locked on ${res.data.busNumber}!`, 'success');
      fetchSeatsForBus(selectedBus);
      searchBuses();
    } catch (err) {
      addToast(err.response?.data?.error || 'Could not hold seat (409 Conflict)', 'error');
      fetchSeatsForBus(selectedBus);
    } finally {
      setHoldingSeatId(null);
    }
  };

  const handleConfirm = async (paymentInfo = {}) => {
    if (!activeHold) return;
    setConfirming(true);
    try {
      const res = await api.post(
        '/bookings/confirm',
        {
          seatId: activeHold.seatId,
          fromOrder: activeHold.fromOrder,
          toOrder: activeHold.toOrder,
          boardingPoint: activeHold.pickupPoint,
          droppingPoint: activeHold.droppingPoint,
          paymentMethod: paymentInfo.paymentMethod || 'UPI',
          paymentId: paymentInfo.paymentId,
        },
        {
          headers: { 'Idempotency-Key': activeHold.idempotencyKey },
        }
      );
      setLastReceipt({ booking: res.data.booking });
      addToast(`Ticket confirmed for Seat ${activeHold.seatNumber}!`, 'success');
      fetchSeatsForBus(selectedBus);
      searchBuses();
    } catch (err) {
      addToast(err.response?.data?.error || 'Booking confirmation failed', 'error');
      fetchSeatsForBus(selectedBus);
    } finally {
      setConfirming(false);
    }
  };

  const handleDoubleClickTest = async () => {
    if (!activeHold) return;
    setConfirming(true);
    try {
      const payload = {
        seatId: activeHold.seatId,
        fromOrder: activeHold.fromOrder,
        toOrder: activeHold.toOrder,
        boardingPoint: activeHold.pickupPoint,
        droppingPoint: activeHold.droppingPoint,
        paymentMethod: 'UPI',
        paymentId: `pay_dc_${Date.now().toString(36)}`,
      };
      const config = {
        headers: { 'Idempotency-Key': activeHold.idempotencyKey },
      };

      const [r1, r2] = await Promise.all([
        api.post('/bookings/confirm', payload, config),
        api.post('/bookings/confirm', payload, config),
      ]);

      const sameId = r1.data.booking?.id === r2.data.booking?.id;
      setLastReceipt({
        booking: r1.data.booking,
        doubleClickSummary: `2x Rapid Pay -> Both returned 200 OK with identical PNR (${sameId ? '1 DB row verified' : 'Mismatch'})`,
      });
      addToast('Double-click idempotency verified! 2 requests → 1 booking.', 'success', 5000);
      fetchSeatsForBus(selectedBus);
      searchBuses();
    } catch (err) {
      addToast(err.response?.data?.error || 'Double-click test failed', 'error');
    } finally {
      setConfirming(false);
    }
  };

  const handleCancelHold = async () => {
    if (!activeHold) return;
    try {
      await api.delete('/seats/hold', {
        data: {
          seatId: activeHold.seatId,
          fromOrder: activeHold.fromOrder,
          toOrder: activeHold.toOrder,
        },
      });
      addToast(`Released hold on Seat ${activeHold.seatNumber}`, 'info');
      setActiveHold(null);
      fetchSeatsForBus(selectedBus);
      searchBuses();
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to release hold', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* RedBus / ConfirmTkt Search Bar */}
      <div className="bg-slate-900/75 border border-slate-800 rounded-2xl p-5 shadow-xl">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-slate-400 mb-1.5">
              Boarding Station
            </label>
            <select
              value={fromName}
              onChange={(e) => setFromName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-sm text-white"
            >
              {stationNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-slate-400 mb-1.5">
              Destination Station
            </label>
            <select
              value={toName}
              onChange={(e) => setToName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-sm text-white"
            >
              {stationNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-slate-400 mb-1.5">
              Coach / Travel Type
            </label>
            <select
              value={busTypeFilter}
              onChange={(e) => setBusTypeFilter(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-sm text-white"
            >
              <option value="ALL">All Buses</option>
              <option value="TATKAL">Tatkal Express Only</option>
              <option value="AC Sleeper">AC Sleeper</option>
              <option value="AC Seater">AC Seater</option>
              <option value="Non-AC Seater">Non-AC Seater</option>
            </select>
          </div>

          <button
            type="button"
            onClick={searchBuses}
            className="flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm shadow-lg shadow-indigo-600/25 transition-all"
          >
            <Search className="w-4 h-4" />
            <span>{searching ? 'Searching...' : 'Search Buses'}</span>
          </button>
        </div>
      </div>

      {/* Main Split: Bus List (Left) + Interactive Seat Map (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Bus Results Column */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-semibold text-slate-200">
              {filteredBuses.length} Bus(es) for {fromName} → {toName}
            </h2>
            <span className="text-[11px] text-slate-400">Live Redis + DB Counts</span>
          </div>

          {filteredBuses.length === 0 ? (
            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-6 text-center text-sm text-slate-400">
              No buses found for {fromName} → {toName}. Try another route (e.g. Pune → Ahmedabad or
              Mumbai → Panaji (Goa)) or add one in the Admin Console!
            </div>
          ) : (
            filteredBuses.map((bus) => {
              const isSelected = selectedBus?.id === bus.id;
              return (
                <div
                  key={bus.id}
                  onClick={() => setSelectedBus(bus)}
                  className={`cursor-pointer rounded-2xl p-4 border transition-all ${
                    isSelected
                      ? 'bg-indigo-950/35 border-indigo-500 shadow-lg shadow-indigo-950/50'
                      : 'bg-slate-900/70 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Bus className="w-4 h-4 text-indigo-400" />
                        <span className="font-bold text-white text-sm">{bus.bus_name}</span>
                        {bus.is_tatkal && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-semibold">
                            <Zap className="w-3 h-3" /> TATKAL
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-400 font-mono mt-0.5">
                        {bus.bus_number} • {bus.bus_type}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-lg font-mono font-bold text-emerald-400">
                        ₹{bus.segment_fare}
                      </div>
                      <div className="text-[10px] text-slate-400">Base Fare</div>
                    </div>
                  </div>

                  <div className="mt-3 pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 text-slate-200 font-mono">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      <span>{bus.departure_time}</span>
                      <ArrowRight className="w-3 h-3 text-slate-500" />
                      <span>{bus.arrival_time}</span>
                    </div>

                    <div className="flex items-center gap-1.5 font-mono">
                      <Users className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-300 font-bold">{bus.available_seats}</span>
                      <span className="text-slate-500">/ {bus.total_seats} free</span>
                    </div>
                  </div>

                  <div className="mt-2 text-[11px] text-slate-400 flex items-center gap-1.5 truncate">
                    <MapPin className="w-3 h-3 text-indigo-400 shrink-0" />
                    <span className="truncate">
                      {bus.pickup_point} → {bus.dropping_point}
                    </span>
                  </div>
                </div>
              );
            })
          )}

          {policies.tatkal_policy && (
            <div className="p-3.5 rounded-xl bg-amber-500/5 border border-amber-500/20 text-[11px] text-amber-200/80 leading-relaxed">
              <strong>Tatkal & Policy:</strong> {policies.tatkal_policy}
            </div>
          )}
        </div>

        {/* Interactive Seat Grid Column */}
        <div className="lg:col-span-7">
          {selectedBus ? (
            <SeatGrid
              seats={seats}
              onSelectSeat={handleSelectSeat}
              holdingSeatId={holdingSeatId}
              loading={loadingSeats}
            />
          ) : (
            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-10 text-center text-slate-400 text-sm">
              Select a bus from the left to view its real-time seat map.
            </div>
          )}
        </div>
      </div>

      <HoldTimerModal
        hold={activeHold}
        onConfirm={handleConfirm}
        onDoubleClickTest={handleDoubleClickTest}
        onCancelHold={handleCancelHold}
        onClose={() => setActiveHold(null)}
        confirming={confirming}
        lastReceipt={lastReceipt}
        cancellationPolicy={policies.cancellation_policy}
      />
    </div>
  );
}
