const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');

const Booking = require('../models/Booking');
const Turf = require('../models/Turf');
const payRoutes = require('../routes/pay');

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/pay', payRoutes);
  return app;
}

async function startServer(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test('Booking schema includes splitToken with unique and sparse index', () => {
  const pathSpec = Booking.schema.path('splitToken');
  assert.ok(pathSpec, 'splitToken path should exist on Booking schema');
  assert.equal(pathSpec.options.type, String);
  assert.equal(pathSpec.options.unique, true);
  assert.equal(pathSpec.options.sparse, true);
});

test('crypto.randomBytes(16).toString("hex") generates unique unpredictable 32-char hex tokens', () => {
  const tokens = new Set();
  for (let i = 0; i < 500; i++) {
    const token = crypto.randomBytes(16).toString('hex');
    assert.match(token, /^[a-f0-9]{32}$/);
    assert.equal(tokens.has(token), false);
    tokens.add(token);
  }
});

test('GET /api/pay/:token returns 400 for invalid token format', async () => {
  const app = createTestApp();
  const { server, baseUrl } = await startServer(app);
  try {
    const res = await fetch(`${baseUrl}/api/pay/not-a-valid-token`);
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error, 'Invalid payment token format');
  } finally {
    server.close();
  }
});

test('GET /api/pay/:token returns 404 for unknown token', async () => {
  const origFindOne = Booking.findOne;
  Booking.findOne = () => ({ lean: async () => null });

  const app = createTestApp();
  const { server, baseUrl } = await startServer(app);
  try {
    const unknownToken = crypto.randomBytes(16).toString('hex');
    const res = await fetch(`${baseUrl}/api/pay/${unknownToken}`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.error, 'Split payment link not found');
  } finally {
    Booking.findOne = origFindOne;
    server.close();
  }
});

test('GET /api/pay/:token returns public summary without private user data', async () => {
  const validToken = crypto.randomBytes(16).toString('hex');
  const origBookingFindOne = Booking.findOne;
  const origTurfFindOne = Turf.findOne;

  Booking.findOne = (query) => {
    assert.equal(query.splitToken, validToken);
    assert.equal(query.paymentMode, 'split');
    return {
      lean: async () => ({
        _id: 'internal-mongo-id',
        id: 'BK-4081',
        turfId: 'turf-1',
        date: '2026-12-20',
        hour: 19,
        teamName: 'FC Strikers',
        captainName: 'Private Captain Name',
        amount: 2400,
        paymentMode: 'split',
        status: 'split_pending',
        splitTotalShares: 4,
        splitPaidShares: 2,
        splitToken: validToken,
        teammates: [
          { name: 'Private Captain Name (C)', paid: true, amount: 600 },
          { name: 'Teammate #2', paid: true, amount: 600 },
          { name: 'Teammate #3', paid: false, amount: 600 },
          { name: 'Teammate #4', paid: false, amount: 600 }
        ]
      })
    };
  };

  Turf.findOne = () => ({
    lean: async () => ({ id: 'turf-1', name: 'Arena Alpha' })
  });

  const app = createTestApp();
  const { server, baseUrl } = await startServer(app);
  try {
    const res = await fetch(`${baseUrl}/api/pay/${validToken}`);
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.equal(body.bookingReference, 'BK-4081');
    assert.equal(body.turfName, 'Arena Alpha');
    assert.equal(body.date, '2026-12-20');
    assert.equal(body.hour, 19);
    assert.equal(body.teamName, 'FC Strikers');
    assert.equal(body.status, 'split_pending');
    assert.equal(body.totalAmount, 2400);
    assert.equal(body.paidAmount, 1200);
    assert.equal(body.remainingAmount, 1200);
    assert.deepEqual(body.splitProgress, {
      paidShares: 2,
      totalShares: 4,
      progressPercent: 50
    });

    // Ensure no private or internal fields are exposed
    assert.equal(body._id, undefined);
    assert.equal(body.captainName, undefined);
    assert.equal(body.teammates, undefined);
    assert.equal(body.splitToken, undefined);
    assert.equal(body.password, undefined);
  } finally {
    Booking.findOne = origBookingFindOne;
    Turf.findOne = origTurfFindOne;
    server.close();
  }
});
