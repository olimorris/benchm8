import { createHash } from 'node:crypto';

/** JSON with object keys sorted at every depth, so key order never changes the text. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) out[key] = sortKeys((value as Record<string, unknown>)[key]);
    return out;
  }
  return value;
}

export interface WorkflowLike {
  nodes: Array<Record<string, unknown>>;
  connections: Record<string, unknown>;
}

/**
 * sha256 over what a test does: nodes (minus canvas position and ids) and connections.
 * Moving a node on the canvas keeps the fingerprint; changing a prompt, expected answer or wiring changes it.
 */
export function fingerprint(workflow: WorkflowLike): string {
  const nodes = workflow.nodes
    .map(({ position: _p, id: _id, ...rest }) => rest)
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const body = canonicalJson({ nodes, connections: workflow.connections ?? {} });
  return 'sha256:' + createHash('sha256').update(body).digest('hex');
}
