/**
 * The only file that knows the n8n MCP server's tool names and response shapes.
 * If tdr's MCP server changes a shape, fix it here.
 * Shapes checked against tdr's n8n MCP server on 2026-12-17:
 *  - every tool returns one text content block holding JSON
 *  - search_workflows -> { data: [{ id, name, tags: [{id,name}], availableInMCP, ... }], count }
 *  - get_workflow_details -> { workflow: { id, name, nodes, connections, tags, settings, description, ... }, triggerInfo }
 *  - get_workflow_execution -> { execution: { id, status, ... }, data?: { resultData: { runData } } }
 *  - execute_workflow -> returns the execution id at once (shape not seen yet; see executionIdOf)
 * Workflows need "Available in MCP" switched on in their settings, or every call on them fails.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

export const TOOLS = {
  search: 'search_workflows',
  details: 'get_workflow_details',
  execute: 'execute_workflow',
  execution: 'get_workflow_execution',
} as const;

export const TRIGGER_NODE = 'Benchm8 Trigger';

type Json = Record<string, any>;

export interface WorkflowSummary {
  id: string;
  name: string;
  tags: string[];
}

export interface ExecutionResult {
  id: string;
  status: string;
  execution: Json; // the full get_workflow_execution payload ({ execution, data })
}

export class McpError extends Error {}

const FINISHED_STATUSES = new Set(['success', 'error', 'crashed', 'canceled']);

export class N8nMcp {
  private client: Client;
  readonly baseUrl: string;

  private constructor(client: Client, baseUrl: string) {
    this.client = client;
    this.baseUrl = baseUrl;
  }

  static async connect(url: string, token: string): Promise<N8nMcp> {
    const transport = new StreamableHTTPClientTransport(new URL(url), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    });
    const client = new Client({ name: 'benchm8-cli', version: '0.1.0' });
    await client.connect(transport);
    return new N8nMcp(client, new URL(url).origin);
  }

  async close() {
    await this.client.close();
  }

  /** Calls a tool and returns its parsed JSON payload. */
  async call(name: string, args: Json): Promise<any> {
    const res: any = await this.client.callTool({ name, arguments: args });
    const text = (res.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('\n');
    if (res.isError) throw new McpError(`${name} failed: ${text}`);
    if (res.structuredContent) return res.structuredContent;
    try {
      return JSON.parse(text);
    } catch {
      return { text };
    }
  }

  async searchWorkflows(filter: { projectId?: string; tags?: string[]; query?: string }): Promise<WorkflowSummary[]> {
    const res = await this.call(TOOLS.search, { ...filter, limit: 200 });
    return (res.data ?? []).map((w: Json) => ({
      id: String(w.id),
      name: String(w.name),
      tags: (w.tags ?? []).map((t: Json | string) => (typeof t === 'string' ? t : t.name)),
    }));
  }

  async getWorkflow(workflowId: string): Promise<Json> {
    const res = await this.call(TOOLS.details, { workflowId, detailLevel: 'full' });
    return res.workflow ?? res;
  }

  /** Starts the published workflow through its "Benchm8 Trigger" webhook; returns the execution id. */
  async executeWebhook(workflowId: string, body: Json): Promise<string> {
    const res = await this.call(TOOLS.execute, {
      workflowId,
      executionMode: 'production',
      triggerNodeName: TRIGGER_NODE,
      inputs: { webhookData: { method: 'POST', body } },
    });
    const id = executionIdOf(res);
    if (!id) throw new McpError(`${TOOLS.execute} returned no execution id: ${JSON.stringify(res).slice(0, 300)}`);
    return id;
  }

  /** Polls until the execution finishes, then fetches the data of the named nodes. */
  async waitForExecution(workflowId: string, executionId: string, nodeNames: string[], timeoutMs = 10 * 60_000): Promise<ExecutionResult> {
    const deadline = Date.now() + timeoutMs;
    let interval = 2000;
    for (;;) {
      const meta = await this.call(TOOLS.execution, { workflowId, executionId, includeData: false });
      const status = String(meta.execution?.status ?? meta.status ?? 'unknown');
      if (FINISHED_STATUSES.has(status)) {
        const full = await this.call(TOOLS.execution, { workflowId, executionId, includeData: true, nodeNames });
        return { id: executionId, status, execution: full };
      }
      if (Date.now() > deadline) throw new McpError(`execution ${executionId} still ${status} after timeout`);
      await new Promise((r) => setTimeout(r, interval));
      interval = Math.min(interval * 1.5, 10_000);
    }
  }

  executionUrl(workflowId: string, executionId: string) {
    return `${this.baseUrl}/workflow/${workflowId}/executions/${executionId}`;
  }
}

/** execute_workflow's reply shape is not pinned down yet, so accept the likely spellings. */
export function executionIdOf(res: Json): string | null {
  const candidate = res?.executionId ?? res?.execution?.id ?? res?.data?.executionId ?? res?.id;
  if (candidate != null) return String(candidate);
  const match = /execution(?:\s*id)?["':\s]+(\d+)/i.exec(res?.text ?? JSON.stringify(res));
  return match ? match[1] : null;
}
