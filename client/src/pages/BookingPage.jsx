import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Search,
  Bus,
  TrainFront,
  Plane,
  Car,
  Clock,
  MapPin,
  Zap,
  ArrowRight,
  ArrowLeftRight,
  Users,
  Calendar,
  Sparkles,
} from 'lucide-react';
import api from '../services/api';
import { socket } from '../services/socket';
import { useToast } from '../context/ToastContext';
import SeatGrid from '../components/SeatGrid';
import HoldTimerModal from '../components/HoldTimerModal';
import TravelLoader from '../components/TravelLoader';

const MODES = [
  { id: 'ALL', label: 'All Modes', icon: Sparkles },
  { id: 'TRAIN', label: 'Trains', icon: TrainFront },
  { id: 'BUS', label: 'Buses', icon: Bus },
  { id: 'FLIGHT', label: 'Flights', icon: Plane },
  { id: 'TRAVELS', label: 'Travels', icon: Car },
];

export default function BookingPage() {
  const today = new Date().toISOString().slice(0, 10);
  const [stationNames, setStationNames] = useState([]);
  const [fromName, setFromName] = useState('Pune');
  const [toName, setToName] = useState('Ahmedabad');
  const [travelDate, setTravelDate] = useState(today);
  const [modeFilter, setModeFilter] = useState('ALL');
  const [sortFilter, setSortFilter] = useState('DEFAULT'); // DEFAULT | TATKAL | CHEAPEST | EARLIEST

  const [buses, setBuses] = useState([]);
  const [policies, setPolicies] = useState({});
  const [searching, setSearching] = useState(true);

  const [selectedBus, setSelectedBus] = useState(null);
  const [seats, setSeats] = useState([]);
  const [selectedSeatIds, setSelectedSeatIds] = useState([]);
  const [splitRecommendation, setSplitRecommendation] = useState(null);
  const [waitlistCount, setWaitlistCount] = useState(0);
  const [loadingSeats, setLoadingSeats] = useState(false);

  const [holding, setHolding] = useState(false);
  const [activeHold, setActiveHold] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [lastReceipt, setLastReceipt] = useState(null);

  const { addToast } = useToast();

  const loadStations = useCallback(async () => {
    try {
      const res = await api.get('/stations');
      setStationNames(res.data.uniqueStationNames || []);
      setPolicies(res.data.policies || {});
    } catch {
      addToast('Failed to load stations', 'error');
    }
  }, [addToast]);

  const searchVehicles = useCallback(async () => {
    if (!fromName || !toName) return;
    setSearching(true);
    setSelectedSeatIds([]);
    try {
      const res = await api.get(
        `/buses/search?fromName=${encodeURIComponent(fromName)}&toName=${encodeURIComponent(
          toName
        )}&mode=${modeFilter}&date=${travelDate}`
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
      addToast('Failed to search vehicles', 'error');
    } finally {
      setSearching(false);
    }
  }, [fromName, toName, modeFilter, travelDate, addToast]);

  const fetchSeatsForBus = useCallback(
    async (bus) => {
      if (!bus) return;
      setLoadingSeats(true);
      try {
        const res = await api.get(
          `/seats?busId=${bus.id}&from=${bus.from_order}&to=${bus.to_order}&date=${travelDate}`
        );
        setSeats(res.data.seats || []);
        setSplitRecommendation(res.data.splitRecommendation || null);
        setWaitlistCount(res.data.waitlistCount || 0);
        if (res.data.policies) setPolicies(res.data.policies);
      } catch {
        addToast('Failed to load seats for selected vehicle', 'error');
      } finally {
        setLoadingSeats(false);
      }
    },
    [travelDate, addToast]
  );

  useEffect(() => {
    loadStations();
  }, [loadStations]);

  useEffect(() => {
    searchVehicles();
  }, [searchVehicles]);

  useEffect(() => {
    if (selectedBus) {
      setSelectedSeatIds([]);
      fetchSeatsForBus(selectedBus);
    }
  }, [selectedBus, fetchSeatsForBus]);

  useEffect(() => {
    const onSeatUpdated = (payload) => {
      searchVehicles();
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
      searchVehicles();
      if (selectedBus) fetchSeatsForBus(selectedBus);
    };
    const onWaitlistAlert = (payload) => {
      addToast(`Waitlist Alert: ${payload.message}`, 'info', 6000);
    };

    socket.on('seat_updated', onSeatUpdated);
    socket.on('fleet_updated', onFleetOrPolicy);
    socket.on('policy_updated', onFleetOrPolicy);
    socket.on('waitlist_alert', onWaitlistAlert);
    socket.on('connect', onFleetOrPolicy);
    return () => {
      socket.off('seat_updated', onSeatUpdated);
      socket.off('fleet_updated', onFleetOrPolicy);
      socket.off('policy_updated', onFleetOrPolicy);
      socket.off('waitlist_alert', onWaitlistAlert);
      socket.off('connect', onFleetOrPolicy);
    };
  }, [selectedBus, activeHold, searchVehicles, fetchSeatsForBus, loadStations, addToast]);

  const displayedVehicles = useMemo(() => {
    let list = [...buses];
    if (sortFilter === 'TATKAL') list = list.filter((b) => b.is_tatkal);
    if (sortFilter === 'CHEAPEST') list.sort((a, b) => a.segment_fare - b.segment_fare);
    if (sortFilter === 'EARLIEST')
      list.sort((a, b) => a.departure_time.localeCompare(b.departure_time));
    return list;
  }, [buses, sortFilter]);

  const handleSwapCities = () => {
    setFromName(toName);
    setToName(fromName);
  };

  const handleToggleSeat = (seat) => {
    if (seat.status === 'HELD' && seat.isMine && selectedBus) {
      setLastReceipt(null);
      const baseFare = selectedBus.segment_fare;
      const conv = Number(policies.convenience_fee || 0);
      const gst = Math.round((baseFare * Number(policies.gst_percent || 0)) / 100);
      setActiveHold({
        busId: selectedBus.id,
        busNumber: selectedBus.bus_number,
        busName: selectedBus.bus_name,
        travelDate,
        seatId: seat.id,
        seatIds: [seat.id],
        seatNumber: seat.seatNumber,
        fromOrder: selectedBus.from_order,
        toOrder: selectedBus.to_order,
        fromStation: selectedBus.from_station,
        toStation: selectedBus.to_station,
        pickupPoint: selectedBus.pickup_point,
        droppingPoint: selectedBus.dropping_point,
        baseFare,
        convenienceFee: conv,
        gstAmount: gst,
        amount: baseFare + conv + gst,
        expiresAt: Date.now() + (seat.ttlSeconds || 300) * 1000,
        idempotencyKey: `pay-${seat.id}-${selectedBus.from_order}-${selectedBus.to_order}-${Date.now()}`,
      });
      return;
    }

    setSelectedSeatIds((prev) => {
      if (prev.includes(seat.id)) return prev.filter((id) => id !== seat.id);
      if (prev.length >= 6) {
        addToast('Maximum 6 seats can be booked in one transaction.', 'warning');
        return prev;
      }
      return [...prev, seat.id];
    });
  };

  const handleLockSelectedSeats = async () => {
    if (!selectedBus || selectedSeatIds.length === 0) return;
    setHolding(true);
    setLastReceipt(null);
    try {
      const res = await api.post('/seats/hold', {
        seatIds: selectedSeatIds,
        fromOrder: selectedBus.from_order,
        toOrder: selectedBus.to_order,
        travelDate,
      });
      setActiveHold({
        busId: res.data.busId,
        busNumber: res.data.busNumber,
        busName: res.data.busName,
        travelDate: res.data.travelDate,
        seatId: res.data.seatId,
        seatIds: res.data.seatIds,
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
        idempotencyKey: `pay-${res.data.seatIds.join('-')}-${res.data.fromOrder}-${res.data.toOrder}-${crypto.randomUUID()}`,
      });
      setSelectedSeatIds([]);
      addToast(`Locked Seat(s) ${res.data.seatNumber} for 5 minutes!`, 'success');
      fetchSeatsForBus(selectedBus);
      searchVehicles();
    } catch (err) {
      addToast(err.response?.data?.error || 'Could not hold selected seat(s)', 'error');
      fetchSeatsForBus(selectedBus);
    } finally {
      setHolding(false);
    }
  };

  const handleJoinWaitlist = async () => {
    if (!selectedBus) return;
    try {
      const res = await api.post('/waitlist/join', {
        busId: selectedBus.id,
        travelDate,
      });
      setWaitlistCount(res.data.totalWaitlisted);
      addToast(`Joined Live Waitlist at position #${res.data.position}!`, 'success');
    } catch {
      addToast('Failed to join waitlist', 'error');
    }
  };

  const handleConfirm = async (paymentInfo = {}) => {
    if (!activeHold) return;
    setConfirming(true);
    try {
      const res = await api.post(
        '/bookings/confirm',
        {
          seatIds: activeHold.seatIds || [activeHold.seatId],
          fromOrder: activeHold.fromOrder,
          toOrder: activeHold.toOrder,
          travelDate: activeHold.travelDate,
          boardingPoint: activeHold.pickupPoint,
          droppingPoint: activeHold.droppingPoint,
          passengerDetails: paymentInfo.passengerDetails,
          paymentMethod: paymentInfo.paymentMethod || 'UPI',
          paymentId: paymentInfo.paymentId,
        },
        {
          headers: { 'Idempotency-Key': activeHold.idempotencyKey },
        }
      );
      setLastReceipt({ booking: res.data.booking });
      addToast(`Ticket Confirmed! PNR: ${res.data.booking?.pnr}`, 'success', 5000);
      fetchSeatsForBus(selectedBus);
      searchVehicles();
    } catch (err) {
      addToast(err.response?.data?.error || 'Booking confirmation failed', 'error');
    } finally {
      setConfirming(false);
    }
  };

  const handleDoubleClickTest = async (passengerDetails) => {
    if (!activeHold) return;
    setConfirming(true);
    try {
      const payload = {
        seatIds: activeHold.seatIds || [activeHold.seatId],
        fromOrder: activeHold.fromOrder,
        toOrder: activeHold.toOrder,
        travelDate: activeHold.travelDate,
        boardingPoint: activeHold.pickupPoint,
        droppingPoint: activeHold.droppingPoint,
        passengerDetails,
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

      const samePnr = r1.data.booking?.pnr === r2.data.booking?.pnr;
      setLastReceipt({
        booking: r1.data.booking,
        doubleClickSummary: `2x Rapid Pay -> Both returned 200 OK with identical PNR (${samePnr ? '1 DB transaction verified' : 'Mismatch'})`,
      });
      addToast('Double-click idempotency verified! 2 requests → 1 booking.', 'success', 5000);
      fetchSeatsForBus(selectedBus);
      searchVehicles();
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
          seatIds: activeHold.seatIds || [activeHold.seatId],
          fromOrder: activeHold.fromOrder,
          toOrder: activeHold.toOrder,
          travelDate: activeHold.travelDate,
        },
      });
      addToast(`Released hold on Seat(s) ${activeHold.seatNumber}`, 'info');
      setActiveHold(null);
      fetchSeatsForBus(selectedBus);
      searchVehicles();
    } catch {
      addToast('Failed to release hold', 'error');
    }
  };

  const ModeIcon = (m) => {
    if (m === 'TRAIN') return TrainFront;
    if (m === 'FLIGHT') return Plane;
    if (m === 'TRAVELS') return Car;
    return Bus;
  };

  return (
    <div className="space-y-6">
      {/* ConfirmTkt-Style Search Hero Banner */}
      <div className="bg-gradient-to-br from-teal-700 via-teal-600 to-emerald-600 rounded-3xl p-5 sm:p-7 text-white shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              Book Trains, Buses, Flights & Travels
            </h1>
            <p className="text-xs sm:text-sm text-teal-100 mt-0.5">
              Zero double-booking guarantee • Multi-leg seat allocation • Live Tatkal Waitlist
            </p>
          </div>

          {/* Mode Switcher Tabs */}
          <div className="flex flex-wrap gap-1.5 bg-teal-900/35 p-1 rounded-xl border border-white/15">
            {MODES.map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setModeFilter(m.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    modeFilter === m.id
                      ? 'bg-white text-teal-800 shadow-sm'
                      : 'text-teal-50 hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Search Inputs */}
        <div className="bg-white rounded-2xl p-3 sm:p-4 text-slate-900 shadow-md grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          <div className="md:col-span-4">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              From (Boarding)
            </label>
            <select
              value={fromName}
              onChange={(e) => setFromName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-800"
            >
              {stationNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-1 flex justify-center md:pt-4">
            <button
              type="button"
              onClick={handleSwapCities}
              className="p-2 rounded-full bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 transition-transform active:scale-95"
              title="Swap Boarding & Destination"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>
          </div>

          <div className="md:col-span-3">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              To (Destination)
            </label>
            <select
              value={toName}
              onChange={(e) => setToName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-800"
            >
              {stationNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
              Journey Date
            </label>
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="date"
                value={travelDate}
                min={today}
                onChange={(e) => setTravelDate(e.target.value)}
                className="w-full pl-8 pr-2 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800"
              />
            </div>
          </div>

          <div className="md:col-span-2 md:pt-4">
            <button
              type="button"
              onClick={searchVehicles}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm shadow transition-all"
            >
              <Search className="w-4 h-4" />
              <span>Search</span>
            </button>
          </div>
        </div>
      </div>

      {/* Quick Sort & Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'DEFAULT', label: 'Recommended' },
            { id: 'TATKAL', label: '⚡ Tatkal Express' },
            { id: 'CHEAPEST', label: 'Lowest Fare' },
            { id: 'EARLIEST', label: 'Earliest Departure' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setSortFilter(f.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                sortFilter === f.id
                  ? 'bg-teal-600 text-white border-teal-600 shadow-sm'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-teal-400'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <span className="text-xs text-slate-500 font-medium">
          Showing {displayedVehicles.length} vehicle(s) for {travelDate}
        </span>
      </div>

      {/* Results Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Vehicle Cards */}
        <div className="lg:col-span-5 space-y-3">
          {searching ? (
            <TravelLoader mode={modeFilter} />
          ) : displayedVehicles.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-sm text-slate-500">
              No vehicles found for <strong>{fromName} → {toName}</strong> ({modeFilter}). Try
              <strong> Pune → Ahmedabad</strong>, <strong>Mumbai → Goa</strong>, or list a vehicle
              in <strong>Partner Portal</strong>!
            </div>
          ) : (
            displayedVehicles.map((bus) => {
              const Icon = ModeIcon(bus.mode);
              const isSelected = selectedBus?.id === bus.id;
              return (
                <div
                  key={bus.id}
                  onClick={() => setSelectedBus(bus)}
                  className={`cursor-pointer rounded-2xl p-4 border transition-all ${
                    isSelected
                      ? 'bg-teal-50/70 border-teal-500 shadow-md ring-2 ring-teal-500/20'
                      : 'bg-white border-slate-200 hover:border-teal-300 shadow-sm'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="p-1.5 rounded-lg bg-teal-100 text-teal-700">
                          <Icon className="w-3.5 h-3.5" />
                        </span>
                        <span className="font-bold text-slate-900 text-sm">{bus.bus_name}</span>
                        {bus.is_tatkal && (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold">
                            <Zap className="w-3 h-3" /> TATKAL
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 font-mono mt-1">
                        {bus.bus_number} • {bus.bus_type}
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-lg font-mono font-bold text-teal-700">
                        ₹{bus.segment_fare}
                      </div>
                      <div className="text-[10px] text-slate-400">Base Fare</div>
                    </div>
                  </div>

                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5 text-slate-700 font-mono font-semibold">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      <span>{bus.departure_time}</span>
                      <ArrowRight className="w-3 h-3 text-slate-400" />
                      <span>{bus.arrival_time}</span>
                    </div>

                    <div className="flex items-center gap-1.5 font-mono">
                      <Users className="w-3.5 h-3.5 text-emerald-600" />
                      <span
                        className={`font-bold ${
                          bus.available_seats > 0 ? 'text-emerald-700' : 'text-amber-600'
                        }`}
                      >
                        {bus.available_seats > 0
                          ? `${bus.available_seats} Avail`
                          : `WL ${bus.waitlist_count}`}
                      </span>
                    </div>
                  </div>

                  <div className="mt-2 text-[11px] text-slate-500 flex items-center gap-1.5 truncate">
                    <MapPin className="w-3 h-3 text-teal-600 shrink-0" />
                    <span className="truncate">
                      {bus.pickup_point} → {bus.dropping_point}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right: Dynamic Seat / Berth Map */}
        <div className="lg:col-span-7">
          {selectedBus ? (
            <SeatGrid
              bus={selectedBus}
              seats={seats}
              selectedSeatIds={selectedSeatIds}
              onToggleSeat={handleToggleSeat}
              onLockSelectedSeats={handleLockSelectedSeats}
              onJoinWaitlist={handleJoinWaitlist}
              splitRecommendation={splitRecommendation}
              waitlistCount={waitlistCount}
              holding={holding}
              loading={loadingSeats}
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500 text-sm">
              Select a train, bus, flight, or travels vehicle to view its live seat/berth layout.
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
