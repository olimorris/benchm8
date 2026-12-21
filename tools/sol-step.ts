/** One supervised MCP handoff. No credentials, HTTP client, publishing or production mode. */
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../src/config.ts';
import { inspect, requireTrial as check, type Inventory } from '../src/trial-inputs.ts';
import { runTrial, type Phase } from '../src/sol-runner.ts';

const root = join(ROOT, 'results/pilot/sol-practice');
const [phase = 'inspect', pin, limit] = process.argv.slice(2);
const current = join(root, 'current.json');
const dir = lstatSync(root);
check(realpathSync(root) === root && dir.isDirectory() && dir.uid === process.getuid?.() && (dir.mode & 0o777) === 0o700,
  'Unsafe trial directory');
function inventory(): Inventory {
  const file = lstatSync(current);
  check(file.isFile() && file.nlink === 1 && !(file.mode & 0o077) && file.uid === dir.uid, 'Unsafe inventory');
  if (phase !== 'inspect') check(Math.abs(Date.now() - file.mtimeMs) < 60_000, 'Refresh the MCP inventory');
  return JSON.parse(readFileSync(current, 'utf8'));
}

if (phase === 'inspect') {
  const { pin, ready } = inspect(inventory());
  console.log(JSON.stringify({ pin, ready }));
} else {
  check(['audit', 'replay', 'calibrate', 'sample'].includes(phase), 'Unknown phase');
  const offline = phase === 'replay' || phase === 'audit';
  if (!offline) check(pin && process.env.BENCHM8_TRIAL_APPROVAL === [phase, pin, limit].join(':'), 'Missing phase approval');
  class Handoff extends Error {}
  try {
    const result = await runTrial({
      inventory: async () => inventory(),
      async start(request, name) {
        // runTrial has already claimed this request exclusively. Never emit the candidate or key to stdout.
        console.log(JSON.stringify({ action: 'dispatch', name, workflowId: request.workflowId }));
        throw new Handoff();
      },
      async receipt(workflowId, executionId, name) {
        console.log(JSON.stringify({ action: 'poll', name, workflowId, executionId }));
        throw new Handoff();
      },
    }, { root, pin, phase: phase as Phase, stopUsd: offline ? 1 : Number(limit) });
    console.log(JSON.stringify({ action: 'stop', ...result }));
  } catch (error) {
    if (!(error instanceof Handoff)) throw error;
  }
}
