import { parseArgs } from 'node:util';
import { loadEnv, loadModels, requireMcpToken, UsageError } from './config.ts';
import { N8nMcp } from './mcp.ts';
import { freeze } from './commands/freeze.ts';
import { run } from './commands/run.ts';
import { score } from './commands/score.ts';
import type { VerifyLaunch } from './launch.ts';

// A future provider must fetch current workflow dependencies and verify private Drive bytes.
function launchVerifier(): VerifyLaunch {
  throw new UsageError('Live verification unavailable. See docs/v1-launch.md');
}

const USAGE = `benchm8 <command> --suite <name> [options]

  score    --suite v1    print pilot scores or write a complete private launch leaderboard
  freeze, run and publish are blocked pending live verification and safe staging.
`;

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      suite: { type: 'string', default: 'v1' },
      model: { type: 'string', multiple: true, default: [] },
      runs: { type: 'string', default: '3' },
      tests: { type: 'string' },
      concurrency: { type: 'string', default: '4' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const command = positionals[0];
  if (values.help || !command) return console.log(USAGE);

  const suite = values.suite!;

  if (command === 'score') return void score(suite);
  if (command === 'publish') throw new UsageError('Publishing blocked pending safe staging. See docs/v1-launch.md');
  if (command !== 'freeze' && command !== 'run') throw new UsageError(`unknown command "${command}"\n\n${USAGE}`);

  const verify = launchVerifier();
  const env = loadEnv();
  const mcp = await N8nMcp.connect(env.mcpUrl, requireMcpToken(env.mcpToken, command));
  try {
    if (command === 'freeze') await freeze(mcp, suite, verify);
    else
      await run(mcp, loadModels(), {
        suite,
        models: values.model!,
        runs: positiveInt(values.runs!, 'runs'),
        tests: values.tests,
        concurrency: positiveInt(values.concurrency!, 'concurrency'),
      }, verify);
  } finally {
    await mcp.close();
  }
}

function positiveInt(value: string, name: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new UsageError(`--${name} must be a positive integer`);
  return n;
}

main().catch((err) => {
  console.error(err instanceof UsageError ? err.message : err instanceof Error ? `error: ${err.message}` : err);
  process.exit(1);
});
