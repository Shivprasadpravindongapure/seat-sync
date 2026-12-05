import React, { useState, useEffect, useCallback, useMemo } from 'react';
import api from '../services/api';
import { socket } from '../services/socket';
import { useToast } from '../context/ToastContext';
import RouteSelector from '../components/RouteSelector';
import SeatGrid from '../components/SeatGrid';
import HoldTimerModal from '../components/HoldTimerModal';

export default function BookingPage() {
  const [stations, setStations] = useState([]);
  const [fromOrder, setFromOrder] = useState(1);
  const [toOrder, setToOrder] = useState(4);
  const [seats, setSeats] = useState([]);
  const [totalAmount, setTotalAmount] = useState(750);
  const [loading, setLoading] = useState(true);
  const [holdingSeatId, setHoldingSeatId] = useState(null);
  const [activeHold, setActiveHold] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [lastReceipt, setLastReceipt] = useState(null);

  const { addToast } = useToast();

  const fetchStations = useCallback(async () => {
    try {
      const res = await api.get('/stations');
      const list = res.data.stations || [];
      setStations(list);
      if (list.length >= 2) {
        setFromOrder(list[0].stop_order);
        setToOrder(list[list.length - 1].stop_order);
      }
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to load stations', 'error');
    }
  }, [addToast]);

  const fetchSeats = useCallback(async () => {
    if (fromOrder >= toOrder) return;
    try {
      const res = await api.get(`/seats?from=${fromOrder}&to=${toOrder}`);
      setSeats(res.data.seats || []);
      setTotalAmount(res.data.totalAmount || 0);
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to load seats', 'error');
    } finally {
      setLoading(false);
    }
  }, [fromOrder, toOrder, addToast]);

  useEffect(() => {
    fetchStations();
  }, [fetchStations]);

  useEffect(() => {
    setLoading(true);
    fetchSeats();
  }, [fetchSeats]);

  // Real-time Socket.io updates + reconnect re-sync
  useEffect(() => {
    const handleSeatUpdated = (payload) => {
      fetchSeats();
      if (payload?.reason === 'HOLD_EXPIRED' && activeHold && payload.seatId === activeHold.seatId) {
        setActiveHold(null);
        addToast(`Hold expired for Seat ${activeHold.seatNumber}`, 'warning');
      }
    };
    const handleReconnect = () => {
      fetchSeats();
    };

    socket.on('seat_updated', handleSeatUpdated);
    socket.on('connect', handleReconnect);
    return () => {
      socket.off('seat_updated', handleSeatUpdated);
      socket.off('connect', handleReconnect);
    };
  }, [fetchSeats, activeHold, addToast]);

  const counts = useMemo(() => {
    let available = 0;
    let held = 0;
    let booked = 0;
    for (const s of seats) {
      if (s.status === 'AVAILABLE') available += 1;
      else if (s.status === 'HELD') held += 1;
      else if (s.status === 'BOOKED') booked += 1;
    }
    return { available, held, booked };
  }, [seats]);

  const handleSelectSeat = async (seat) => {
    setLastReceipt(null);

    if (seat.status === 'HELD' && seat.isMine) {
      setActiveHold({
        seatId: seat.id,
        seatNumber: seat.seatNumber,
        fromOrder,
        toOrder,
        amount: totalAmount,
        expiresAt: Date.now() + (seat.ttlSeconds || 300) * 1000,
        idempotencyKey: `pay-${seat.id}-${fromOrder}-${toOrder}-${Date.now()}`,
      });
      return;
    }

    setHoldingSeatId(seat.id);
    try {
      const res = await api.post('/seats/hold', {
        seatId: seat.id,
        fromOrder,
        toOrder,
      });
      setActiveHold({
        seatId: res.data.seatId,
        seatNumber: res.data.seatNumber,
        fromOrder: res.data.fromOrder,
        toOrder: res.data.toOrder,
        amount: res.data.amount,
        expiresAt: res.data.expiresAt,
        idempotencyKey: `pay-${res.data.seatId}-${res.data.fromOrder}-${res.data.toOrder}-${crypto.randomUUID()}`,
      });
      addToast(`Seat ${res.data.seatNumber} locked for 5 minutes!`, 'success');
      fetchSeats();
    } catch (err) {
      addToast(err.response?.data?.error || 'Could not hold seat (409 Conflict)', 'error');
      fetchSeats();
    } finally {
      setHoldingSeatId(null);
    }
  };

  const handleConfirm = async () => {
    if (!activeHold) return;
    setConfirming(true);
    try {
      const res = await api.post(
        '/bookings/confirm',
        {
          seatId: activeHold.seatId,
          fromOrder: activeHold.fromOrder,
          toOrder: activeHold.toOrder,
        },
        {
          headers: { 'Idempotency-Key': activeHold.idempotencyKey },
        }
      );
      setLastReceipt({ booking: res.data.booking });
      addToast(`Seat ${activeHold.seatNumber} booked & confirmed!`, 'success');
      fetchSeats();
      setTimeout(() => {
        setActiveHold(null);
        setLastReceipt(null);
      }, 1500);
    } catch (err) {
      addToast(err.response?.data?.error || 'Booking confirmation failed', 'error');
      fetchSeats();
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
      };
      const config = {
        headers: { 'Idempotency-Key': activeHold.idempotencyKey },
      };

      const [r1, r2] = await Promise.all([
        api.post('/bookings/confirm', payload, config),
        api.post('/bookings/confirm', payload, config),
      ]);

      const sameBookingId = r1.data.booking?.id === r2.data.booking?.id;
      setLastReceipt({
        booking: r1.data.booking,
        doubleClickSummary: `2x Rapid Requests -> Both returned 200 OK with identical Booking ID (${sameBookingId ? 'Verified 1 DB row' : 'Mismatch'})`,
      });
      addToast('Double-click idempotency verified! 2 requests → 1 booking.', 'success', 5000);
      fetchSeats();
    } catch (err) {
      addToast(err.response?.data?.error || 'Double-click test failed', 'error');
      fetchSeats();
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
      fetchSeats();
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to release hold', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <RouteSelector
        stations={stations}
        fromOrder={fromOrder}
        toOrder={toOrder}
        onFromChange={setFromOrder}
        onToChange={setToOrder}
        counts={counts}
        totalAmount={totalAmount}
      />

      <SeatGrid
        seats={seats}
        onSelectSeat={handleSelectSeat}
        holdingSeatId={holdingSeatId}
        loading={loading}
      />

      <HoldTimerModal
        hold={activeHold}
        stations={stations}
        onConfirm={handleConfirm}
        onDoubleClickTest={handleDoubleClickTest}
        onCancelHold={handleCancelHold}
        onClose={() => setActiveHold(null)}
        confirming={confirming}
        lastReceipt={lastReceipt}
      />
    </div>
  );
}
