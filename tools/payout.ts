/** Offline only. Never include this evidence in a subject prompt. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

interface Order {
  order_id: string;
  financial_status: string;
  currency: string;
  total: string;
  refunded_amount: string;
}
interface Transaction {
  txn_id: string;
  created: string;
  type: 'charge' | 'refund';
  status: string;
  currency: string;
  amount: number;
  order_ref: string;
}
interface Tables {
  orders: Order[];
  txns: Transaction[];
  fx: Array<{ currency: string; usd_per_unit: number }>;
}

export function pilotTables(): Tables {
  const snapshot = readFileSync(new URL('../suites/v1/data-payout-reconciliation.json', import.meta.url));
  // Only evaluate the reviewed local generator, never an arbitrary workflow or live response.
  if (createHash('sha256').update(snapshot).digest('hex') !== '9ee5331b8d9a9b893cc6cdc6cb84106dd94c377250afb19c057ec56f22ca5d2e') {
    throw new Error('Payout snapshot changed; review before running');
  }
  const node = JSON.parse(snapshot.toString()).nodes.find((n: { name: string }) => n.name === 'Build Dataset');
  const source = node.parameters.jsCode.split('function solve(')[0];
  return JSON.parse(runInNewContext(source + '\nJSON.stringify({orders:ordersPub,txns,fx})', {}, { timeout: 1000 }));
}

const units = (currency: string) => currency === 'JPY' ? 1 : 100;
const cents = (value: number) => Math.round(value * 100) / 100;

export function evidence({ orders, txns, fx }: Tables) {
  const rates = Object.fromEntries(fx.map(r => [r.currency, r.usd_per_unit]));
  const net = Object.fromEntries(fx.map(r => [r.currency, 0]));
  const ids = new Set(orders.map(o => o.order_id));
  const transactions = txns.filter(t => t.status === 'succeeded').map(t => {
    const id = '#' + t.order_ref.match(/\d{4}/)?.[0];
    const currency = t.currency.toUpperCase();
    const stamp = Date.parse(t.created);
    const november = stamp >= Date.parse('2026-11-01T00:00-05:00') && stamp < Date.parse('2026-12-01T00:00-05:00');
    if (november) net[currency] += t.type === 'charge' ? t.amount : -t.amount;
    return { ...t, order: ids.has(id) ? id : null, currency, major: t.amount / units(currency), november };
  });
  const exceptions = [];
  for (const order of orders) {
    const rows = transactions.filter(t => t.order === order.order_id);
    const charges = rows.filter(t => t.type === 'charge');
    const refunds = rows.filter(t => t.type === 'refund');
    const unit = units(order.currency);
    const total = Math.round(Number(order.total) * unit);
    const refund = Math.round(Number(order.refunded_amount) * unit);
    const refundDelta = (refund - refunds.reduce((s, t) => s + t.amount, 0)) / unit;
    const chargeDelta = charges.every(t => t.currency === order.currency)
      ? (total - charges.reduce((s, t) => s + t.amount, 0)) / unit : null;
    const missing = !charges.length && ['paid','partially_refunded','refunded'].includes(order.financial_status);
    const mismatch = charges.length === 1 && chargeDelta !== 0;
    if (missing || mismatch || charges.length > 1 || refundDelta !== 0) {
      exceptions.push({ ...order, missing, mismatch, duplicate: charges.length > 1, chargeDelta, refundDelta, charges, refunds });
    }
  }
  const orphans = transactions.filter(t => !t.order && t.type === 'charge');
  for (const c in net) net[c] /= units(c);
  const netUsd = cents(Object.entries(net).reduce((s, [c, v]) => s + v * rates[c], 0));
  const usd = (currency: string, amount: number) => amount * rates[currency];
  const totalsUsd = {
    duplicateExcess: cents(exceptions.reduce((sum, e) => e.duplicate && e.chargeDelta !== null
      ? sum - usd(e.currency, e.chargeDelta) : sum, 0)),
    missingPayments: cents(exceptions.reduce((sum, e) => e.missing ? sum + usd(e.currency, Number(e.total)) : sum, 0)),
    orphanCharges: cents(orphans.reduce((sum, t) => sum + usd(t.currency, t.major), 0)),
  };
  return {
    totalsUsd, excludedTransactions: txns.filter(t => t.status !== 'succeeded'),
    guidance: 'Check claims against source records, including equivalent rounded amounts. Net is November UTC-05 only. Exceptions cover all dates. Deltas are store minus processor in order currency; null means currency mismatch. Transaction amount is minor units. Do not require net in a summary.',
    exceptions, orphans, rates, net, netUsd, orders, transactions,
  };
}

// Keep original grades separate from the evidence a fresh judge would see.
async function audit() {
  const { scoredRuns } = await import('../src/commands/score.ts');
  const { loadModels } = await import('../src/config.ts');
  const { readJsonl } = await import('../src/runs.ts');
  const runs = readJsonl<import('../src/runs.ts').RunRecord>('results/v1/runs.jsonl')
    .filter(r => r.testId === 'data-payout-reconciliation');
  const manifest = JSON.parse(readFileSync('suites/v1/manifest.json', 'utf8'));
  const accepted = scoredRuns({ suite: 'v1', runs, manifest, subjects: loadModels().subjects });
  if (accepted.length !== 33 || new Set(accepted.map(r => r.runId)).size !== 33) {
    throw new Error('Expected the 33 distinct pilot runs; check exclusions before reviewing');
  }
  return accepted.map(({ runId, output, judgeScores }) => ({ runId, output, judgeScores }));
}

if (import.meta.main) {
  const reference = evidence(pilotTables());
  console.log(JSON.stringify(process.argv.includes('--audit') ? await audit() : reference));
}
