/** A test execution shaped like get_workflow_execution(includeData: true) output on tdr. */
export function testExecution(opts: { judge?: boolean } = {}) {
  const lmRun = (ms: number, prompt: number, completion: number) => ({
    startTime: 1797506377673,
    executionTime: ms,
    executionStatus: 'success',
    data: { ai_languageModel: [[{ json: { response: { generations: [[{ text: '...' }]] }, tokenUsage: { promptTokens: prompt, completionTokens: completion, totalTokens: prompt + completion } } }]] },
  });
  return {
    execution: { id: '901', workflowId: 'wf1', status: 'success' },
    data: {
      resultData: {
        runData: {
          'Subject Model': [lmRun(1200, 1000, 200), lmRun(800, 1500, 100)],
          'Benchm8 Result': [
            {
              executionTime: 1,
              data: {
                main: [[{ json: {
                  testId: 'data-orders',
                  category: 'data',
                  checks: [{ name: 'total', passed: true, points: 4 }, { name: 'flagged', passed: true, points: 2 }, { name: 'currency', passed: false, points: 1 }],
                  pointsAvailable: 7,
                  pointsScored: 6,
                  judge: opts.judge ? { points: 3, rubric: [{ criterion: 'clarity', description: 'clear' }], reference: 'ref', candidate: 'cand' } : null,
                  output: 'Total is 1234.50',
                } }]],
              },
            },
          ],
        },
      },
    },
  };
}
