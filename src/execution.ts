/** Reads what Benchm8 needs out of n8n execution data (the shape get_workflow_execution returns with includeData). */

export const RESULT_NODE = 'Benchm8 Result';
export const SUBJECT_NODE = 'Subject Model';
/** The OpenRouter Subject Model plus the native vendor nodes the Subject Model Router can pick instead. One of them runs per execution. */
export const SUBJECT_NODES = [SUBJECT_NODE, 'Subject Model (Anthropic)', 'Subject Model (OpenAI)', 'Subject Model (Gemini)'];
export const JUDGE_RESULT_NODE = 'Benchm8 Judge Result';
export const PUBLISH_RESULT_NODE = 'Benchm8 Publish Result';

type Json = Record<string, any>;

export interface SubjectUsage {
  calls: number;
  secs: number; // sum of Subject Model run times in one execution; tool and other node time excluded
  promptTokens: number | null;
  completionTokens: number | null;
}

function runData(execution: Json): Json {
  return execution?.data?.resultData?.runData ?? {};
}

/** First output item JSON of the last run of a node, or null when the node did not run. */
export function nodeOutput(execution: Json, nodeName: string): Json | null {
  const runs: Json[] = runData(execution)[nodeName] ?? [];
  const item = runs.at(-1)?.data?.main?.[0]?.[0];
  return item?.json ?? null;
}

/** n8n LLM sub-nodes report tokens as tokenUsage, or tokenUsageEstimate when the provider sent none. */
function findTokenUsage(value: unknown): Json | null {
  if (!value || typeof value !== 'object') return null;
  const obj = value as Json;
  if (obj.tokenUsage && typeof obj.tokenUsage === 'object') return obj.tokenUsage;
  if (obj.tokenUsageEstimate && typeof obj.tokenUsageEstimate === 'object') return obj.tokenUsageEstimate;
  for (const child of Object.values(obj)) {
    const found = findTokenUsage(child);
    if (found) return found;
  }
  return null;
}

export function subjectUsage(execution: Json, nodeNames = SUBJECT_NODES): SubjectUsage {
  const runs: Json[] = nodeNames.flatMap((n) => runData(execution)[n] ?? []);
  let ms = 0;
  let prompt = 0;
  let completion = 0;
  let sawTokens = false;
  for (const run of runs) {
    ms += Number(run.executionTime ?? 0);
    const usage = findTokenUsage(run.data);
    if (usage) {
      sawTokens = true;
      prompt += Number(usage.promptTokens ?? 0);
      completion += Number(usage.completionTokens ?? 0);
    }
  }
  return {
    calls: runs.length,
    secs: ms / 1000,
    promptTokens: sawTokens ? prompt : null,
    completionTokens: sawTokens ? completion : null,
  };
}

export function costUsd(usage: SubjectUsage, promptPrice: number, completionPrice: number): number | null {
  if (usage.promptTokens == null || usage.completionTokens == null) return null;
  return usage.promptTokens * promptPrice + usage.completionTokens * completionPrice;
}

export const FINISHED = new Set(['success', 'error', 'crashed', 'canceled']);
