import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const BASE_URL = __ENV.API_BASE_URL || 'http://localhost:5000/api';
const LOAD_TEST_SECRET = __ENV.LOAD_TEST_SECRET || 'seatsync-k6-dev-secret';

const confirmSuccess = new Counter('confirm_success');
const serverErrors = new Counter('server_errors');

export const options = {
  scenarios: {
    double_click_storm: {
      executor: 'per-vu-iterations',
      vus: 20,
      iterations: 1,
      maxDuration: '20s',
    },
  },
  thresholds: {
    server_errors: ['count==0'],
    confirm_success: ['count==20'],
  },
};

export function setup() {
  const headers = {
    'Content-Type': 'application/json',
    'x-k6-load-test': LOAD_TEST_SECRET,
    'x-test-user-id': 'k6-double-click-user',
  };

  http.post(`${BASE_URL}/admin/reset`, null, { headers });

  const holdRes = http.post(
    `${BASE_URL}/seats/hold`,
    JSON.stringify({ seatId: 5, fromOrder: 1, toOrder: 4 }),
    { headers }
  );

  check(holdRes, { 'setup hold Seat B1 (id=5) succeeded': (r) => r.status === 200 });

  return {
    seatId: 5,
    fromOrder: 1,
    toOrder: 4,
    idempotencyKey: `k6-double-click-${Date.now()}`,
  };
}

export default function (data) {
  const res = http.post(
    `${BASE_URL}/bookings/confirm`,
    JSON.stringify({
      seatId: data.seatId,
      fromOrder: data.fromOrder,
      toOrder: data.toOrder,
    }),
    {
      headers: {
        'Content-Type': 'application/json',
        'x-k6-load-test': LOAD_TEST_SECRET,
        'x-test-user-id': 'k6-double-click-user',
        'Idempotency-Key': data.idempotencyKey,
      },
    }
  );

  if (res.status === 200) {
    confirmSuccess.add(1);
  } else if (res.status >= 500) {
    serverErrors.add(1);
  }

  check(res, {
    'idempotent confirm returns 200 OK': (r) => r.status === 200,
    'no 5xx errors': (r) => r.status < 500,
  });
}
