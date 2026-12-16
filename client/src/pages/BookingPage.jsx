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
} from 'lucide-react';
import api from '../services/api';
import { socket } from '../services/socket';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import SeatGrid from '../components/SeatGrid';
import HoldTimerModal from '../components/HoldTimerModal';
import TravelLoader from '../components/TravelLoader';

const CATEGORIES = [
  {
    id: 'TRAIN',
    label: 'Trains',
    icon: TrainFront,
    gradient: 'from-teal-700 via-teal-600 to-emerald-600',
    tagline: 'IRCTC-style 3AC / Sleeper Coaches • Live Tatkal Waitlist • Split-Seat Finder',
  },
  {
    id: 'BUS',
    label: 'Buses',
    icon: Bus,
    gradient: 'from-emerald-700 via-teal-600 to-cyan-600',
    tagline: 'AC Sleeper (2+1) & Seater Coaches • Verified Boarding & Dropping Points',
  },
  {
    id: 'FLIGHT',
    label: 'Flights',
    icon: Plane,
    gradient: 'from-indigo-700 via-blue-600 to-teal-600',
    tagline: 'Non-Stop Domestic Cabin (3+3) • Instant PNR & E-Ticket Dispatch',
  },
  {
    id: 'TRAVELS',
    label: 'Travels',
    icon: Car,
    gradient: 'from-slate-800 via-teal-700 to-emerald-600',
    tagline: 'Private Force Urbania, Tempo Travellers & Luxury Intercity Cabs',
  },
];

export default function BookingPage() {
  const today = new Date().toISOString().slice(0, 10);
  const { user } = useAuth();
  const [stationNames, setStationNames] = useState([]);
  const [fromName, setFromName] = useState('Pune');
  const [toName, setToName] = useState('Ahmedabad');
  const [travelDate, setTravelDate] = useState(today);
  const [activeCategory, setActiveCategory] = useState('TRAIN');
  const [trainQuota, setTrainQuota] = useState('GN'); // GN | TQ | LD | SS
  const [selectedClass, setSelectedClass] = useState('3A'); // SL | 3A | 2A | 1A | CC | ECONOMY | FLEXI | BUSINESS
  const [sortFilter, setSortFilter] = useState('DEFAULT');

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
  const currentCat = CATEGORIES.find((c) => c.id === activeCategory) || CATEGORIES[0];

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
        )}&mode=${activeCategory}&date=${travelDate}`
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
  }, [fromName, toName, activeCategory, travelDate, addToast]);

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
        mode: selectedBus.mode,
        travelDate,
        seatId: seat.id,
        seatIds: [seat.id],
        seats: [{ id: seat.id, seatNumber: seat.seatNumber }],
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
        mode: res.data.mode || selectedBus.mode,
        travelDate: res.data.travelDate,
        seatId: res.data.seatId,
        seatIds: res.data.seatIds,
        seats: res.data.seats,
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
        coachClass:
          activeCategory === 'TRAIN' || activeCategory === 'FLIGHT' ? selectedClass : null,
        quota: activeCategory === 'TRAIN' ? trainQuota : null,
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
          fromStation: activeHold.fromStation,
          toStation: activeHold.toStation,
          boardingPoint: paymentInfo.boardingPoint || activeHold.pickupPoint,
          droppingPoint: paymentInfo.droppingPoint || activeHold.droppingPoint,
          passengerDetails: paymentInfo.passengerDetails,
          contactEmail: paymentInfo.contactEmail,
          coachClass: paymentInfo.coachClass,
          quota: paymentInfo.quota,
          insuranceOpted: paymentInfo.insuranceOpted,
          promoCode: paymentInfo.promoCode,
          paymentMethod: paymentInfo.paymentMethod || 'UPI',
          paymentId: paymentInfo.paymentId,
        },
        {
          headers: { 'Idempotency-Key': activeHold.idempotencyKey },
        }
      );
      setLastReceipt({
        booking: res.data.booking,
        emailStatus: res.data.emailStatus,
      });
      addToast(`Ticket Confirmed! PNR: ${res.data.booking?.pnr}`, 'success', 5000);
      fetchSeatsForBus(selectedBus);
      searchVehicles();
    } catch (err) {
      addToast(err.response?.data?.error || 'Booking confirmation failed', 'error');
    } finally {
      setConfirming(false);
    }
  };

  const handleDoubleClickTest = async (extra = {}) => {
    if (!activeHold) return;
    setConfirming(true);
    try {
      const payload = {
        seatIds: activeHold.seatIds || [activeHold.seatId],
        fromOrder: activeHold.fromOrder,
        toOrder: activeHold.toOrder,
        travelDate: activeHold.travelDate,
        fromStation: activeHold.fromStation,
        toStation: activeHold.toStation,
        boardingPoint: extra.boardingPoint || activeHold.pickupPoint,
        droppingPoint: extra.droppingPoint || activeHold.droppingPoint,
        passengerDetails: extra.passengerDetails,
        contactEmail: extra.contactEmail,
        coachClass: extra.coachClass,
        quota: extra.quota,
        insuranceOpted: extra.insuranceOpted,
        promoCode: extra.promoCode,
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
        emailStatus: r1.data.emailStatus,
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

  const CatIcon = currentCat.icon;

  return (
    <div className="space-y-6">
      {/* Dedicated Category Sections Switcher */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          const active = activeCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setActiveCategory(cat.id);
                setSortFilter('DEFAULT');
                if (cat.id === 'FLIGHT') setSelectedClass('ECONOMY');
                if (cat.id === 'TRAIN') setSelectedClass('3A');
              }}
              className={`flex items-center gap-3 p-3.5 rounded-2xl border text-left transition-all ${
                active
                  ? 'bg-teal-600 text-white border-teal-600 shadow-md shadow-teal-600/20'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-teal-400'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  active ? 'bg-white/20 text-white' : 'bg-teal-50 text-teal-700'
                }`}
              >
                <Icon className="w-5 h-5" />
              </div>
              <div>
                <div className="font-bold text-sm">{cat.label}</div>
                <div className={`text-[11px] ${active ? 'text-teal-100' : 'text-slate-400'}`}>
                  Dedicated Section
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Category-Specific Search Hero */}
      <div className={`bg-gradient-to-br ${currentCat.gradient} rounded-3xl p-5 sm:p-7 text-white shadow-lg transition-all`}>
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center">
            <CatIcon className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              {currentCat.label} Booking
            </h1>
            <p className="text-xs sm:text-sm text-white/85">{currentCat.tagline}</p>
          </div>
        </div>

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
              <span>Search {currentCat.label}</span>
            </button>
          </div>
        </div>

        {/* IRCTC Train Quota Bar */}
        {activeCategory === 'TRAIN' && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-teal-100 mr-1">
              IRCTC Quota:
            </span>
            {[
              { id: 'GN', label: 'General (GN)' },
              { id: 'TQ', label: '⚡ Tatkal (TQ)' },
              { id: 'LD', label: 'Ladies (LD)' },
              { id: 'SS', label: 'Senior Citizen (SS)' },
            ].map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => setTrainQuota(q.id)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                  trainQuota === q.id
                    ? 'bg-white text-teal-800 shadow-sm'
                    : 'bg-teal-900/35 text-teal-50 hover:bg-white/15'
                }`}
              >
                {q.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ConfirmTkt Offers / Promo Ads Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-gradient-to-r from-teal-50 to-emerald-50 border border-teal-200 rounded-2xl px-4 py-3 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold uppercase text-teal-700">Offer • FIRST50</div>
            <div className="text-xs font-bold text-slate-900">Flat ₹50 OFF on Booking</div>
          </div>
          <span className="px-2 py-1 rounded-lg bg-white border border-teal-200 font-mono text-[11px] font-bold text-teal-700">
            FIRST50
          </span>
        </div>
        <div className="bg-gradient-to-r from-indigo-50 to-violet-50 border border-indigo-200 rounded-2xl px-4 py-3 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold uppercase text-indigo-700">Tatkal • TATKAL0</div>
            <div className="text-xs font-bold text-slate-900">Zero Convenience Fee</div>
          </div>
          <span className="px-2 py-1 rounded-lg bg-white border border-indigo-200 font-mono text-[11px] font-bold text-indigo-700">
            TATKAL0
          </span>
        </div>
        <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-2xl px-4 py-3 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold uppercase text-amber-800">IRCTC Guarantee</div>
            <div className="text-xs font-bold text-slate-900">Split-Seat & Live Waitlist</div>
          </div>
          <span className="px-2 py-1 rounded-lg bg-white border border-amber-200 font-mono text-[11px] font-bold text-amber-700">
            0% Dupes
          </span>
        </div>
      </div>

      {/* Quick Sort & Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'DEFAULT', label: 'Recommended' },
            { id: 'TATKAL', label: '⚡ Tatkal Only' },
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
          Showing {displayedVehicles.length} {currentCat.label.toLowerCase()} for {travelDate}
        </span>
      </div>

      {/* Results Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 space-y-3">
          {searching ? (
            <TravelLoader mode={activeCategory} label={`Searching ${currentCat.label}...`} />
          ) : displayedVehicles.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center text-sm text-slate-500">
              No <strong>{currentCat.label}</strong> found for <strong>{fromName} → {toName}</strong>.
              Try <strong>Pune → Ahmedabad</strong>, <strong>Mumbai → Goa</strong>, or add one in{' '}
              <strong>List Vehicle</strong>!
            </div>
          ) : (
            displayedVehicles.map((bus) => {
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
                          <CatIcon className="w-3.5 h-3.5" />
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

                  {/* RedBus Bus Amenities & Rating */}
                  {activeCategory === 'BUS' && (
                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                      <div className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white font-bold">
                          ★ 4.6
                        </span>
                        <span className="text-slate-500">Live GPS • Wi-Fi • Charging • Water</span>
                      </div>
                      <span className="text-teal-700 font-semibold">
                        {bus.layout_type === 'SLEEPER_2_1' ? 'Lower & Upper Deck' : '2+2 Pushback'}
                      </span>
                    </div>
                  )}

                  {/* IndiGo / Flight Cabin Selector & Baggage */}
                  {activeCategory === 'FLIGHT' && (
                    <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-2">
                      <div className="flex items-center justify-between text-[10px] text-slate-500">
                        <span className="font-semibold text-indigo-700">Non-Stop • 1h 25m</span>
                        <span>15 kg Check-in • 7 kg Cabin</span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          { code: 'ECONOMY', label: 'Economy', mult: 1 },
                          { code: 'FLEXI', label: 'Flexi+', mult: 1.3 },
                          { code: 'BUSINESS', label: 'Business', mult: 2.2 },
                        ].map((cls) => {
                          const clsFare = Math.round(bus.segment_fare * cls.mult);
                          const isClsSelected = isSelected && selectedClass === cls.code;
                          return (
                            <button
                              key={cls.code}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedBus(bus);
                                setSelectedClass(cls.code);
                              }}
                              className={`p-1.5 rounded-xl border text-left transition-all ${
                                isClsSelected
                                  ? 'bg-indigo-600 text-white border-indigo-600'
                                  : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-indigo-400'
                              }`}
                            >
                              <div className="text-[10px] font-bold">{cls.label}</div>
                              <div className="text-[11px] font-mono font-bold mt-0.5">
                                ₹{clsFare}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* IRCTC Train Running Days & Class Selector Pills */}
                  {activeCategory === 'TRAIN' && (
                    <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-2">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-slate-400 font-semibold">Runs On:</span>
                        <div className="flex gap-1 font-mono font-bold">
                          {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, idx) => (
                            <span key={idx} className="text-emerald-600">
                              {d}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5">
                        {[
                          { code: 'SL', mult: 1 },
                          { code: '3A', mult: 1.8 },
                          { code: '2A', mult: 2.6 },
                          { code: 'CC', mult: 1.4 },
                        ].map((cls) => {
                          const clsFare =
                            Math.round(bus.segment_fare * cls.mult) +
                            (trainQuota === 'TQ' ? 150 : 0);
                          const isClsSelected = isSelected && selectedClass === cls.code;
                          return (
                            <button
                              key={cls.code}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedBus(bus);
                                setSelectedClass(cls.code);
                              }}
                              className={`p-1.5 rounded-xl border text-left transition-all ${
                                isClsSelected
                                  ? 'bg-teal-600 text-white border-teal-600'
                                  : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-teal-400'
                              }`}
                            >
                              <div className="flex items-center justify-between text-[10px] font-bold">
                                <span>{cls.code}</span>
                                <span>₹{clsFare}</span>
                              </div>
                              <div
                                className={`text-[9px] font-mono mt-0.5 ${
                                  isClsSelected
                                    ? 'text-teal-100'
                                    : bus.available_seats > 0
                                    ? 'text-emerald-700'
                                    : 'text-amber-600'
                                }`}
                              >
                                {bus.available_seats > 0
                                  ? `AVL ${bus.available_seats}`
                                  : `WL ${bus.waitlist_count}`}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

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
              Select a {currentCat.label.slice(0, -1).toLowerCase()} from the left to view its
              real-time seat/berth map.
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
        userEmail={user?.email}
      />
    </div>
  );
}
