const nodemailer = require('nodemailer');

let transporter = null;

function isSmtpConfigured() {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
}

function getTransporter() {
  if (transporter) return transporter;
  if (!isSmtpConfigured()) return null;

  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 465),
    secure: true,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
  return transporter;
}

function buildTicketHtml({ bookings, fromStation, toStation }) {
  const first = bookings[0];
  const totalAmount = bookings.reduce((sum, b) => sum + Number(b.amount || 0), 0);
  const seatsList = bookings.map((b) => `${b.seat_number} (PNR: ${b.pnr})`).join(', ');
  const passengers = Array.isArray(first.passenger_details)
    ? first.passenger_details
    : first.passenger_details
    ? [first.passenger_details]
    : [];

  const passengerRows = passengers.length
    ? passengers
        .map(
          (p, i) =>
            `<tr>
              <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${i + 1}. ${p.name || 'Passenger'}</td>
              <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${p.age || '-'} / ${p.gender || '-'}</td>
              <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#0f766e;">${p.seatNumber || bookings[i]?.seat_number || first.seat_number}</td>
            </tr>`
        )
        .join('')
    : `<tr><td colspan="3" style="padding:8px;">Seat(s): ${seatsList}</td></tr>`;

  return `
  <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,#0d9488,#059669);color:#fff;padding:20px;">
      <h2 style="margin:0;font-size:20px;">SeatSync Official E-Ticket & Payment Slip</h2>
      <p style="margin:6px 0 0;font-size:13px;opacity:0.9;">PNR: <strong>${first.pnr}</strong> • Status: CONFIRMED</p>
    </div>
    <div style="padding:20px;color:#0f172a;font-size:13px;">
      <p style="margin-top:0;"><strong>Vehicle:</strong> ${first.bus_name} (${first.bus_number})</p>
      <p><strong>Journey:</strong> ${fromStation || 'Origin'} &rarr; ${toStation || 'Destination'} | <strong>Date:</strong> ${String(first.travel_date).slice(0, 10)}</p>
      <p><strong>Boarding Point:</strong> ${first.boarding_point || 'Main Stand'}<br/>
         <strong>Dropping Point:</strong> ${first.dropping_point || 'Central Terminal'}</p>

      <h4 style="margin:16px 0 8px;color:#0f766e;text-transform:uppercase;font-size:11px;">Passenger Manifest</h4>
      <table style="width:100%;border-collapse:collapse;font-size:12px;background:#f8fafc;">
        <thead>
          <tr style="background:#e2e8f0;text-align:left;">
            <th style="padding:8px;">Name</th>
            <th style="padding:8px;">Age / Gender</th>
            <th style="padding:8px;">Seat</th>
          </tr>
        </thead>
        <tbody>${passengerRows}</tbody>
      </table>

      <h4 style="margin:16px 0 8px;color:#0f766e;text-transform:uppercase;font-size:11px;">Payment Receipt</h4>
      <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:12px;">
        <div><strong>Transaction ID:</strong> ${first.payment_id || 'PAID'}</div>
        <div><strong>Payment Method:</strong> ${first.payment_method || 'UPI'}</div>
        <div style="font-size:16px;margin-top:6px;"><strong>Total Paid:</strong> ₹${totalAmount}</div>
      </div>

      <p style="margin-top:16px;font-size:11px;color:#64748b;">
        Please carry a valid Govt. ID and arrive at the boarding point 15 minutes prior to departure.
      </p>
    </div>
  </div>`;
}

async function sendTicketEmail({ toEmail, bookings, fromStation, toStation }) {
  if (!toEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(toEmail).trim())) {
    return { sent: false, reason: 'Valid recipient email not provided.' };
  }

  const mailer = getTransporter();
  if (!mailer) {
    console.log(`[Mailer] SMTP_USER/SMTP_PASS not set. Skipping Gmail dispatch to ${toEmail} (PNR: ${bookings[0]?.pnr}).`);
    return {
      sent: false,
      reason: 'Gmail SMTP not configured yet (add SMTP_USER & SMTP_PASS in server/.env).',
    };
  }

  const first = bookings[0];
  const html = buildTicketHtml({ bookings, fromStation, toStation });

  const info = await mailer.sendMail({
    from: `"SeatSync Tickets" <${process.env.SMTP_USER}>`,
    to: String(toEmail).trim(),
    subject: `SeatSync E-Ticket Confirmed | PNR ${first.pnr} (${first.bus_name})`,
    html,
  });

  return { sent: true, messageId: info.messageId, to: toEmail };
}

module.exports = {
  isSmtpConfigured,
  sendTicketEmail,
};
