'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { AgentTrace } = require('..');
const input = { agent: 'Search', choice: 'read', reason: 'check' };
const ids = events => events.map(event => event.id);

test('source impact partitions direct and indirect citations across shared paths', () => {
  const t = new AgentTrace({ redact: value => value.replace('secret', 'ref') });
  const a = t.record({ ...input, evidence: ['secret'] });
  const b = t.follow(a, input);
  const c = t.follow(a, { ...input, evidence: ['secret'] });
  const end = t.record({ ...input, parents: [b, c] });
  t.record(input);
  const result = t.sourceImpact('ref');
  assert.deepEqual(ids(result.direct), [a, c]);
  assert.deepEqual(ids(result.indirect), [b, end]);
  result.direct[0].evidence.pop();
  assert.deepEqual(t.get(a).evidence, ['ref']);
  assert.deepEqual(t.sourceImpact('secret'), { direct: [], indirect: [] });
  assert.throws(() => t.sourceImpact(' '), TypeError);
});

test('inherited evidence can pass through multiple levels and mixed merges', () => {
  const t = new AgentTrace();
  const a = t.record(input);
  const b = t.record({ ...input, evidence: ['ref'] });
  const c = t.record({ ...input, parents: [a, b] });
  const d = t.follow(c, input);
  assert.deepEqual(ids(t.withoutEvidence()), [a, c, d]);
  assert.deepEqual(ids(t.withoutEvidence({ inherited: true })), [a]);
  assert.throws(() => t.withoutEvidence({ inherited: 1 }), TypeError);
});

test('handoff statistics count directional edges, not same-agent steps', () => {
  const t = new AgentTrace();
  const a = t.record(input);
  const b = t.follow(a, input);
  const c = t.record({ ...input, agent: 'Review', parents: [a, b] });
  t.follow(c, input);
  assert.deepEqual(t.handoffStats(), [
    { sender: 'Search', receiver: 'Review', count: 2 },
    { sender: 'Review', receiver: 'Search', count: 1 }
  ]);
});

test('multi-branch snapshots deduplicate ancestors and restore in insertion order', () => {
  const t = new AgentTrace();
  const a = t.record(input);
  const b = t.follow(a, input);
  t.record(input);
  const c = t.follow(a, input);
  const branch = AgentTrace.fromJSON(t.snapshotMany([c, b, c]));
  assert.deepEqual(ids(branch.find()), [a, b, c]);
  assert.deepEqual(t.snapshotMany([c]), t.snapshot(c));
  assert.throws(() => t.snapshotMany([]), TypeError);
  assert.throws(() => t.snapshotMany([b, 'missing']), RangeError);
});

test('diff compares baseline to current by ID and isolates returned values', async () => {
  const t = new AgentTrace();
  const [a, b] = t.recordMany([input, input]);
  const baseline = t.toJSON();
  const fork = AgentTrace.fromJSON((await t.counterfactual(a, { choice: 'skip' })).snapshot);
  const current = AgentTrace.fromJSON(fork.snapshot(a));
  const c = current.follow(a, input);
  const delta = current.diff(baseline);
  assert.deepEqual(ids(delta.added), [c]);
  assert.deepEqual(ids(delta.removed), [b]);
  assert.deepEqual(delta.changed, [{ before: t.get(a), after: current.get(a) }]);
  delta.changed[0].after.choice = 'changed';
  assert.equal(current.get(a).choice, 'skip');
  assert.deepEqual(t.diff(baseline), { added: [], removed: [], changed: [] });
  assert.throws(() => t.diff(new AgentTrace().toJSON()), RangeError);
  assert.throws(() => t.diff({ ...baseline, version: 2 }), TypeError);
});

test('impact deduplicates merges, excludes disconnected work and identifies terminals', () => {
  const t = new AgentTrace();
  const root = t.record(input);
  const a = t.follow(root, input);
  const b = t.follow(root, { ...input, agent: 'Review' });
  const end = t.record({ ...input, parents: [b, a, root] });
  t.record(input);
  assert.deepEqual(t.impact(root), { count: 3, agents: ['Search', 'Review'], leafIds: [end] });
  assert.deepEqual(t.impact(end), { count: 0, agents: [], leafIds: [] });
  assert.deepEqual(ids(t.longestPath(end)), [root, b, end]);
  assert.deepEqual(ids(t.longestPath(root)), [root]);
  assert.deepEqual(t.handoffs(), [{ from: root, to: b }, { from: b, to: end }]);
  assert.equal(t.edges().length, 5);
  for (const method of ['impact', 'longestPath', 'toMermaid']) {
    assert.throws(() => t[method]('unknown'), RangeError);
  }
});

test('review queue ranks low scores first and includes missing scores only on request', () => {
  const t = new AgentTrace();
  const [missing, half, zero, tie] = t.recordMany([input, { ...input, confidence: 0.5 },
    { ...input, confidence: 0 }, { ...input, confidence: 0.5 }]);
  assert.deepEqual(ids(t.reviewQueue()), [zero, half, tie]);
  assert.deepEqual(ids(t.reviewQueue({ threshold: 0, includeUnscored: true })), [zero, missing]);
  assert.throws(() => t.reviewQueue({ threshold: NaN }), RangeError);
  assert.throws(() => t.reviewQueue({ includeUnscored: 1 }), TypeError);
});

test('source lookup uses exact redacted references and returns detached records', () => {
  const t = new AgentTrace({ redact: text => text.replace('private', 'public') });
  const root = t.recordRetrieval(input, [{ id: 'private-1' }]);
  t.follow(root, input);
  t.bySource('public-1')[0].evidence.pop();
  assert.deepEqual(ids(t.bySource('public-1')), [root]);
  assert.deepEqual(t.bySource('public'), []);
  assert.throws(() => t.bySource(' '), TypeError);
});

test('Mermaid restricts output to lineage, escapes labels and omits evidence', () => {
  const t = new AgentTrace();
  assert.equal(t.toMermaid(), 'flowchart TD');
  const root = t.record({ ...input, choice: '"]\nclick d0 "url', evidence: ['private'] });
  t.record({ ...input, agent: 'Unrelated' });
  const end = t.follow(root, input);
  const diagram = t.toMermaid(end);
  assert.equal(diagram.split('\n').length, 4);
  assert.match(diagram, /d0 --> d1/);
  assert.doesNotMatch(diagram, /Unrelated|private|check|\nclick/);
  assert.match(t.toMermaid(), /Unrelated/);
});
