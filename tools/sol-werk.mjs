/** Run one step in Werk with its injected { fs, sh, call }. No shell credentials. */
export async function solStep({ fs, sh, call }, { phase = 'inspect', approval = '' } = {}) {
  const dir = 'results/pilot/sol-practice';
  const run = async command => {
    const reply = await sh(command);
    if (!reply.ok) throw new Error(reply.output.slice(0, 500));
    return reply.output.trim();
  };
  const read = async name => JSON.parse(await fs.read(dir + '/' + name + '.json'));
  const checked = value => {
    if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid receipt key');
    return value;
  };
  const save = async (name, data) => {
    const dest = dir + '/' + checked(name) + '.json';
    const file = await run('umask 077; mktemp ' + dir + '/incoming.XXXXXXXX');
    await fs.write(file, JSON.stringify(data));
    await run('chmod 600 ' + file + '; and ln ' + file + ' ' + dest + '; and unlink ' + file);
  };
  const n8n = (tool, args) => call('n8n_tdr', tool, args);
  const drive = (tool, args) => call('google-drive', tool, args);
  if (!['inspect', 'calibrate', 'sample', 'replay'].includes(phase)) throw new Error('Unknown phase');
  const paid = phase === 'calibrate' || phase === 'sample';
  if (paid && !new RegExp('^' + phase + ':[a-f0-9]{64}:[0-9]+([.][0-9]+)?$').test(approval)) throw new Error('Explicit approval required');
  await run('node tools/sol-step.ts inspect'); // Verify the private directory before touching any file.
  const local = await read('current');
  const details = async ({ id }) => (await n8n('get_workflow_details', { workflowId: id, includePinData: true })).workflow;
  async function assets() {
    const parent = checked(local.files[0].parentId);
    const files = new Map();
    let pageToken;
    do {
      const page = await drive('search_files', { query: "parentId = '" + parent + "'", excludeContentSnippets: true,
        includeRichMetadata: true, pageSize: 50, pageToken });
      if (!page.files?.length) break;
      for (const f of page.files) files.set(f.id, f);
      pageToken = page.nextPageToken;
    } while (pageToken);
    if (files.size !== 7) throw new Error('Unexpected practice folder contents');
    return Promise.all([...files.values()].map(async ({ id, title, parentId, modifiedTime, visibility }) => {
      if (visibility !== 'PRIVATE' || !local.files.some(f => f.id === id && f.title === title)) throw new Error('Practice file changed');
      const { content } = await drive('download_file_content', { fileId: id });
      return { id, title, parentId, modifiedTime, visibility, content };
    }));
  }
  if (phase !== 'replay') {
    const [workflows, tools, files] = await Promise.all([
      Promise.all(local.workflows.map(details)), Promise.all(local.tools.map(details)), assets(),
    ]);
    const tmp = await run('umask 077; mktemp ' + dir + '/inventory.XXXXXXXX');
    await fs.write(tmp, JSON.stringify({ workflows, tools, files }));
    await run('chmod 600 ' + tmp + '; and mv ' + tmp + ' ' + dir + '/current.json');
  }
  if (phase === 'inspect') return JSON.parse(await run('node tools/sol-step.ts inspect'));
  const cmd = paid ? 'env BENCHM8_TRIAL_APPROVAL=' + approval + ' node tools/sol-step.ts ' + approval.split(':').join(' ')
    : 'node tools/sol-step.ts replay ' + checked(approval);
  const step = JSON.parse(await run(cmd));
  if (step.action === 'stop') return step;
  if (!paid) throw new Error('Replay cannot execute');
  const { workflowId, name } = step;
  const ticket = await read(checked(name) + '-request');
  if (ticket.pin !== approval.split(':')[1] || ticket.request.workflowId !== workflowId ||
      ticket.request.executionMode !== 'manual') throw new Error('Mismatched dispatch');
  let executionId = step.executionId;
  if (step.action === 'dispatch') {
    const result = await n8n('execute_workflow', ticket.request);
    executionId = String(result.executionId ?? result.execution?.id ?? result.id ?? '');
    if (!executionId) throw new Error('Unknown outcome; reconcile manually');
    await save(name + '-id', executionId);
  } else if (step.action !== 'poll') throw new Error('Invalid action');
  const meta = await n8n('get_workflow_execution', { workflowId, executionId, includeData: false });
  const status = meta.execution?.status ?? meta.status;
  if (status === 'success') {
    const ex = await n8n('get_workflow_execution', { workflowId, executionId, includeData: true });
    await save(name + '-receipt', ex);
  } else if (!['running', 'new', 'waiting'].includes(status)) throw new Error('Stop: ' + name + ' ' + status);
  return { name, workflowId, executionId, status };
}
