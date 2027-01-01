import { AgentTrace, type ReplayResult, type Decision } from '..';

async function check(trace: AgentTrace) {
  const input = { agent: 'reader', choice: 'review', reason: 'test' };
  const id = trace.recordRetrieval(input, [{ metadata: { source: 'ref' } }]);
  const scenario: ReplayResult = await trace.counterfactual(id, { confidence: 0 },
    async (event, parents) => ({ choice: parents[0]?.choice ?? event.choice }));
  const restored = AgentTrace.fromJSON(scenario.snapshot);
  const decision: Decision = restored.assertDecision(id, { confidence: 0 });
  const run = await restored.invoke(input, { async invoke(n: number) { return String(n); } }, 1);
  const result: string = run.result;
  const chart: string = trace.toMermaid(id);
  const leaves: string[] = trace.impact(id).leafIds;
  trace.reviewQueue({ threshold: 0.4, includeUnscored: true });
  trace.bySource('ref');
  trace.longestPath(id);
  trace.edges();
  trace.handoffs();
  trace.sourceImpact('ref').direct.map(d => d.id);
  trace.withoutEvidence({ inherited: true });
  trace.handoffStats().map(row => row.count);
  trace.diff(trace.snapshotMany([id])).added.map(d => d.id);
  // @ts-expect-error Replay must not change links.
  await trace.counterfactual(id, { parents: [] });
  return { decision, result };
}
