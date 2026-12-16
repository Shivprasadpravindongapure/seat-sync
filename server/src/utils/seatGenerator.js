/**
 * Generates seat/berth rows for a vehicle based on its layout_type.
 * Shared by adminController and partnerController.
 */
async function generateSeatsForVehicle(client, busId, layoutType, totalSeats) {
  if (layoutType === 'SLEEPER_2_1') {
    await client.query(
      `INSERT INTO seats (bus_id, seat_number, deck, berth_type)
       SELECT $1,
              CASE WHEN s.num <= ($2 / 2) THEN 'L' || s.num::text ELSE 'U' || (s.num - ($2 / 2))::text END,
              CASE WHEN s.num <= ($2 / 2) THEN 'LOWER' ELSE 'UPPER' END,
              'SLEEPER'
       FROM generate_series(1, $2) AS s(num)`,
      [busId, totalSeats]
    );
    return;
  }

  if (layoutType === 'TRAIN_3AC') {
    await client.query(
      `INSERT INTO seats (bus_id, seat_number, deck, berth_type)
       SELECT $1,
              'B1-' || s.num::text,
              'COACH-B1',
              (ARRAY['LB','MB','UB','LB','MB','UB','SL','SU'])[((s.num - 1) % 8) + 1]
       FROM generate_series(1, $2) AS s(num)`,
      [busId, totalSeats]
    );
    return;
  }

  if (layoutType === 'FLIGHT_3_3') {
    await client.query(
      `INSERT INTO seats (bus_id, seat_number, deck, berth_type)
       SELECT $1,
              (((s.num - 1) / 6) + 1)::text || (ARRAY['A','B','C','D','E','F'])[((s.num - 1) % 6) + 1],
              'CABIN',
              CASE
                WHEN ((s.num - 1) % 6) IN (0, 5) THEN 'WINDOW'
                WHEN ((s.num - 1) % 6) IN (1, 4) THEN 'MIDDLE'
                ELSE 'AISLE'
              END
       FROM generate_series(1, $2) AS s(num)`,
      [busId, totalSeats]
    );
    return;
  }

  // Default: SEATER_2_2
  await client.query(
    `INSERT INTO seats (bus_id, seat_number, deck, berth_type)
     SELECT $1,
            chr(65 + ((s.num - 1) / 4)) || (((s.num - 1) % 4) + 1)::text,
            'MAIN',
            CASE WHEN ((s.num - 1) % 4) IN (0, 3) THEN 'WINDOW' ELSE 'AISLE' END
     FROM generate_series(1, $2) AS s(num)`,
    [busId, totalSeats]
  );
}

module.exports = { generateSeatsForVehicle };
