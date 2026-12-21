import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evidence } from '../tools/payout.ts';

test('charge exceptions use all dates but November net uses store time and excludes failed attempts', () => {
  const charge = { txn_id: 'first', type: 'charge' as const, status: 'succeeded', currency: 'jpy',
    amount: 900, order_ref: 'order 1234', created: '2026-12-01T04:59:59Z' };
  const result = evidence({
    orders: [{ order_id: '#1234', total: '900', currency: 'JPY', financial_status: 'paid', refunded_amount: '0' }],
    txns: [charge, { ...charge, txn_id: 'second', created: '2026-12-01T05:00:00Z' },
      { ...charge, txn_id: 'third', status: 'failed' }],
    fx: [{ currency: 'JPY', usd_per_unit: 0.0066 }],
  });
  assert.equal(result.net.JPY, 900);
  assert.equal(result.netUsd, 5.94);
  assert.equal(result.exceptions[0].chargeDelta, -900);
});

test('the evidence distinguishes a short charge, a missing refund and a different currency', () => {
  const order = { order_id: '#1001', total: '25.00', currency: 'EUR', financial_status: 'paid', refunded_amount: '3.50' };
  const charge = { txn_id: 'a', type: 'charge' as const, status: 'succeeded', currency: 'eur',
    amount: 1000, order_ref: 'order 1001', created: '2026-11-15T12:00:00Z' };
  const result = evidence({
    orders: [order, { ...order, order_id: '#1002', refunded_amount: '0' }],
    txns: [charge, { ...charge, txn_id: 'b', order_ref: 'order 1002', currency: 'usd' }],
    fx: [{ currency: 'EUR', usd_per_unit: 1.1 }, { currency: 'USD', usd_per_unit: 1 }],
  });
  const byId = Object.fromEntries(result.exceptions.map(r => [r.order_id, r]));
  assert.equal(byId['#1001'].chargeDelta, 15);
  assert.equal(byId['#1001'].refundDelta, 3.5);
  assert.equal(byId['#1002'].chargeDelta, null);
});
