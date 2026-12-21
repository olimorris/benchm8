import { parseArgs } from 'node:util';
import { loadEnv, loadModels, requireMcpToken, UsageError } from './config.ts';
import { N8nMcp } from './mcp.ts';
import { freeze } from './commands/freeze.ts';
import { run } from './commands/run.ts';
import { score } from './commands/score.ts';
import { publish } from './commands/publish.ts';

const USAGE = `benchm8 <command> --suite <name> [options]

  freeze   --suite v2 [--from-suite v1]       snapshot the saved workflow IDs into a new suite
  run      --suite v1 [--model <id>]... [--runs 3] [--tests <glob>] [--concurrency 4]
  score    --suite v1                         aggregate runs.jsonl into leaderboard.json
  publish  --suite v1                         send leaderboard and runs to the results sheet
`;

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      suite: { type: 'string', default: 'v1' },
      'from-suite': { type: 'string' },
      model: { type: 'string', multiple: true, default: [] },
      runs: { type: 'string', default: '3' },
      tests: { type: 'string' },
      concurrency: { type: 'string', default: '4' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const command = positionals[0];
  if (values.help || !command) return console.log(USAGE);
  const env = loadEnv();
  const suite = values.suite!;

  if (command === 'score') return void score(suite);
  if (command === 'publish') return publish(suite, env.publishUrl);
  if (command !== 'freeze' && command !== 'run') throw new UsageError(`unknown command "${command}"\n\n${USAGE}`);

  const mcp = await N8nMcp.connect(env.mcpUrl, requireMcpToken(env.mcpToken, command));
  try {
    if (command === 'freeze') await freeze(mcp, suite, values['from-suite']);
    else
      await run(mcp, loadModels(), {
        suite,
        models: values.model!,
        runs: positiveInt(values.runs!, 'runs'),
        tests: values.tests,
        concurrency: positiveInt(values.concurrency!, 'concurrency'),
      });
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
