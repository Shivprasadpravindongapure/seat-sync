import React, { useState, useEffect, useCallback } from 'react';
import {
  Ticket,
  Search,
  QrCode,
  Printer,
  XCircle,
  MapPin,
  Clock,
  CheckCircle2,
  X,
} from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';

export default function TicketsPage() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pnrQuery, setPnrQuery] = useState('');
  const [pnrResult, setPnrResult] = useState(null);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);
  const [emailInput, setEmailInput] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);
  const { addToast } = useToast();

  const fetchMyBookings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/bookings/my');
      setBookings(res.data.bookings || []);
    } catch {
      addToast('Failed to load your tickets', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    fetchMyBookings();
  }, [fetchMyBookings]);

  const handlePnrLookup = async (e) => {
    e.preventDefault();
    if (!pnrQuery.trim()) return;
    try {
      const res = await api.get(`/bookings/pnr/${encodeURIComponent(pnrQuery.trim())}`);
      setPnrResult(res.data.booking);
    } catch (err) {
      setPnrResult(null);
      addToast(err.response?.data?.error || 'PNR not found', 'error');
    }
  };

  const handleCancel = async (booking) => {
    setCancellingId(booking.id);
    try {
      const res = await api.post(`/bookings/${booking.id}/cancel`);
      addToast(
        `Ticket ${booking.pnr} cancelled. Refund: ₹${res.data.refundAmount}`,
        'info',
        5000
      );
      fetchMyBookings();
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to cancel ticket', 'error');
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* PNR Lookup Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700">
            <Ticket className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">My Tickets & PNR Status</h1>
            <p className="text-xs text-slate-500">
              Check live PNR status, print QR e-tickets, or cancel for instant refund.
            </p>
          </div>
        </div>

        <form onSubmit={handlePnrLookup} className="flex gap-2 w-full md:w-auto">
          <input
            type="text"
            value={pnrQuery}
            onChange={(e) => setPnrQuery(e.target.value.toUpperCase())}
            placeholder="Enter PNR (e.g. SS-A1B2C3)"
            className="flex-1 md:w-56 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono uppercase"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-colors"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Check PNR</span>
          </button>
        </form>
      </div>

      {/* PNR Search Result */}
      {pnrResult && (
        <div className="bg-teal-50 border border-teal-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-teal-800 uppercase">
              Live PNR Result: {pnrResult.pnr} ({pnrResult.status})
            </div>
            <div className="text-sm font-bold text-slate-900 mt-0.5">
              {pnrResult.bus_name} ({pnrResult.bus_number}) • Seat {pnrResult.seat_number}
            </div>
            <div className="text-xs text-slate-600 mt-0.5">
              {pnrResult.from_station} → {pnrResult.to_station} • Date:{' '}
              {String(pnrResult.travel_date).slice(0, 10)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelectedTicket(pnrResult)}
            className="px-3.5 py-2 rounded-xl bg-white border border-teal-300 text-teal-700 text-xs font-bold"
          >
            View E-Ticket
          </button>
        </div>
      )}

      {/* Bookings List */}
      {loading ? (
        <div className="text-sm text-slate-500 py-8 text-center">Loading your tickets...</div>
      ) : bookings.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500 text-sm">
          You haven't booked any tickets yet. Head to <strong>Book</strong> to reserve a seat!
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {bookings.map((b) => {
            const isCancelled = b.status === 'CANCELLED';
            return (
              <div
                key={b.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800">
                      PNR: {b.pnr || b.id.slice(0, 8)}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        isCancelled
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {b.status}
                    </span>
                  </div>

                  <div className="mt-3">
                    <div className="font-bold text-slate-900">
                      {b.bus_name}{' '}
                      <span className="text-xs font-mono text-slate-500">({b.bus_number})</span>
                    </div>
                    <div className="text-xs text-slate-600 mt-1 flex items-center gap-2">
                      <span>
                        {b.from_station} → {b.to_station}
                      </span>
                      <span>•</span>
                      <span className="font-mono font-bold text-teal-700">
                        Seat {b.seat_number}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-2">
                      <Clock className="w-3 h-3" />
                      <span>
                        {String(b.travel_date).slice(0, 10)} • {b.departure_time} → {b.arrival_time}
                      </span>
                    </div>
                    {b.boarding_point && (
                      <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-teal-600" />
                        <span>
                          {b.boarding_point} → {b.dropping_point}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-mono text-base font-bold text-slate-900">₹{b.amount}</div>
                    {isCancelled && (
                      <div className="text-[11px] text-emerald-700 font-semibold">
                        Refunded: ₹{b.refund_amount}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedTicket(b)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-700 text-xs font-semibold border border-teal-200"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>E-Ticket</span>
                    </button>
                    {!isCancelled && (
                      <button
                        type="button"
                        disabled={cancellingId === b.id}
                        onClick={() => handleCancel(b)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold border border-rose-200"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{cancellingId === b.id ? 'Cancelling...' : 'Cancel'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Printable QR E-Ticket Modal */}
      {selectedTicket && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 text-teal-700 font-bold">
                <CheckCircle2 className="w-5 h-5" />
                <span>SeatSync Official E-Ticket</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTicket(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div>
                <div className="text-[11px] uppercase text-slate-400 font-bold">PNR Number</div>
                <div className="font-mono text-lg font-bold text-slate-900">
                  {selectedTicket.pnr || selectedTicket.id.slice(0, 8)}
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  Seat: <strong className="text-teal-700">{selectedTicket.seat_number}</strong>
                </div>
              </div>
              <div className="w-16 h-16 bg-white border border-slate-200 rounded-xl flex items-center justify-center">
                <QrCode className="w-12 h-12 text-slate-800" />
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Vehicle</span>
                <span className="font-bold text-slate-900">
                  {selectedTicket.bus_name} ({selectedTicket.bus_number})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Journey</span>
                <span className="font-bold text-slate-900">
                  {selectedTicket.from_station} → {selectedTicket.to_station}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Date & Time</span>
                <span className="font-mono text-slate-800">
                  {String(selectedTicket.travel_date).slice(0, 10)} ({selectedTicket.departure_time})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Payment Slip</span>
                <span className="font-mono text-emerald-700">
                  ₹{selectedTicket.amount} ({selectedTicket.payment_method} •{' '}
                  {selectedTicket.payment_id})
                </span>
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="email"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="Send to Gmail (e.g. name@gmail.com)"
                className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
              />
              <button
                type="button"
                disabled={sendingEmail || !emailInput.trim()}
                onClick={async () => {
                  setSendingEmail(true);
                  try {
                    const res = await api.post(`/bookings/${selectedTicket.id}/email-ticket`, {
                      email: emailInput.trim(),
                    });
                    addToast(
                      res.data.sent
                        ? `E-Ticket sent to ${emailInput.trim()}!`
                        : res.data.reason,
                      res.data.sent ? 'success' : 'info',
                      5000
                    );
                  } catch (err) {
                    addToast(err.response?.data?.error || 'Failed to email ticket', 'error');
                  } finally {
                    setSendingEmail(false);
                  }
                }}
                className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold"
              >
                {sendingEmail ? 'Sending...' : 'Email Gmail'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-sm"
            >
              <Printer className="w-4 h-4" />
              <span>Print / Save Payment Slip & E-Ticket</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
