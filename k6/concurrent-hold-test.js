import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const BASE_URL = __ENV.API_BASE_URL || 'http://localhost:5000/api';
const LOAD_TEST_SECRET = __ENV.LOAD_TEST_SECRET || 'seatsync-k6-dev-secret';
const VUS = Number(__ENV.VUS || 500);

const holdWinners = new Counter('hold_winners');
const holdConflicts = new Counter('hold_conflicts');
const serverErrors = new Counter('server_errors');

export const options = {
  scenarios: {
    flash_spike: {
      executor: 'per-vu-iterations',
      vus: VUS,
      iterations: 1,
      maxDuration: '30s',
    },
  },
  thresholds: {
    server_errors: ['count==0'],
    hold_winners: ['count==1'],
    http_req_failed: ['rate<0.999'], // 409s are expected; 5xx are tracked by server_errors
  },
};

export function setup() {
  const res = http.post(`${BASE_URL}/admin/reset`, null, {
    headers: {
      'x-k6-load-test': LOAD_TEST_SECRET,
      'x-test-user-id': 'k6-setup',
    },
  });
  check(res, { 'setup reset 200': (r) => r.status === 200 });
}

export default function () {
  const userId = `k6-vu-${__VU}`;
  // Overlapping segments on Seat A1 (seatId: 1): odd VUs request 1->3, even VUs request 2->4
  const fromOrder = __VU % 2 === 1 ? 1 : 2;
  const toOrder = __VU % 2 === 1 ? 3 : 4;

  const headers = {
    'Content-Type': 'application/json',
    'x-k6-load-test': LOAD_TEST_SECRET,
    'x-test-user-id': userId,
  };

  const holdRes = http.post(
    `${BASE_URL}/seats/hold`,
    JSON.stringify({ seatId: 1, fromOrder, toOrder }),
    { headers, responseCallback: http.expectedStatuses(200, 409) }
  );

  if (holdRes.status === 200) {
    holdWinners.add(1);
    const confirmRes = http.post(
      `${BASE_URL}/bookings/confirm`,
      JSON.stringify({ seatId: 1, fromOrder, toOrder }),
      {
        headers: {
          ...headers,
          'Idempotency-Key': `k6-idem-${userId}-${Date.now()}`,
        },
      }
    );
    check(confirmRes, {
      'winner confirmed 200': (r) => r.status === 200,
    });
    if (confirmRes.status >= 500) {
      serverErrors.add(1);
    }
  } else if (holdRes.status === 409) {
    holdConflicts.add(1);
  } else {
    serverErrors.add(1);
  }

  check(holdRes, {
    'status is 200 or 409 (no 5xx)': (r) => r.status === 200 || r.status === 409,
  });
}
