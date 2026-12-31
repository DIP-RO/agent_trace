const test = require('node:test');
const assert = require('node:assert/strict');
const { AgentTrace } = require('.');
const input = { agent: 'review', choice: 'hold', reason: 'missing data' };

test('restore preserves identity, isolation, continued recording and redaction', () => {
  const t = new AgentTrace();
  const root = t.record(input);
  const child = t.record({ ...input, parents: [root] });
  const snapshot = JSON.parse(JSON.stringify(t));
  const restored = AgentTrace.fromJSON(snapshot);
  assert.deepEqual(restored.toJSON(), t.toJSON());
  snapshot.decisions[1].parents.pop();
  assert.equal(restored.explain(child), t.explain(child));
  restored.record({ ...input, parents: [child] });
  assert.equal(restored.size, 3);
  assert.equal(t.size, 2);
  const safe = AgentTrace.fromJSON(t.toJSON(), { redact: () => 'hidden' });
  assert.equal(safe.get(root).reason, 'hidden');
  assert.equal(safe.get(safe.record(input)).choice, 'hidden');
});

test('rejects corrupt or cyclic snapshots', () => {
  const t = new AgentTrace();
  const id = t.record(input);
  const snapshot = t.toJSON();
  const event = t.get(id);
  assert.throws(() => AgentTrace.fromJSON({ ...snapshot, version: 2 }), TypeError);
  assert.throws(() => AgentTrace.fromJSON({ ...snapshot, decisions: [event, event] }), /Duplicate/);
  for (const patch of [{ parents: [id] }, { timestamp: 'bad' }, { confidence: -1 },
    { parents: undefined }, { id: '' }, { evidence: [false] }]) {
    assert.throws(() => AgentTrace.fromJSON({ ...snapshot, decisions: [{ ...event, ...patch }] }));
  }
});

test('filtering and graph counts handle unscored decisions and merges', () => {
  const t = new AgentTrace();
  const a = t.record({ ...input, confidence: 0 });
  const b = t.record({ ...input, agent: 'audit', confidence: 0.5 });
  t.record({ ...input, parents: [a, b] });
  assert.deepEqual(t.find({ maxConfidence: 0.5 }).map(e => e.id), [a, b]);
  assert.deepEqual(t.find({ agent: 'review', maxConfidence: 0 }).map(e => e.id), [a]);
  assert.equal(t.find({ agent: 'review' }).length, 2);
  t.find()[0].agent = 'changed';
  assert.equal(t.get(a).agent, 'review');
  assert.throws(() => t.find({ maxConfidence: NaN }), RangeError);
  assert.deepEqual(t.summary(), { decisions: 3, agents: 2, roots: 2, merges: 1, leaves: 1 });
});

test('lookup and downstream impact are detached and deduplicate merges', () => {
  const t = new AgentTrace();
  const root = t.record(input);
  const a = t.record({ ...input, parents: [root] });
  t.record(input);
  const b = t.record({ ...input, parents: [root] });
  const merge = t.record({ ...input, parents: [a, b] });
  const downstream = t.descendants(root);
  assert.deepEqual(downstream.map(e => e.id), [a, b, merge]);
  downstream[0].parents.pop();
  t.get(a).parents.pop();
  assert.deepEqual(t.get(a).parents, [root]);
  assert.deepEqual(t.descendants(merge), []);
  assert.equal(t.get('missing'), undefined);
  assert.throws(() => t.descendants('missing'), RangeError);
});

test('merge includes shared causes once and excludes unrelated work', () => {
  const t = new AgentTrace();
  const root = t.record(input);
  const left = t.record({ ...input, parents: [root] });
  t.record(input);
  const right = t.record({ ...input, parents: [root] });
  const end = t.record({ ...input, parents: [left, right], confidence: 0 });
  assert.deepEqual(t.lineage(end).map(e => e.id), [root, left, right, end]);
  assert.match(t.explain(end), /Based on: #2, #3\n  Confidence: 0/);
});

test('invalid records never enter the trace', () => {
  const t = new AgentTrace();
  const id = t.record(input);
  for (const bad of [{ parents: [id, id] }, { parents: ['unknown'] }, { reason: ' ' },
    { confidence: NaN }, { confidence: 1.1 }, { evidence: [null] }]) {
    assert.throws(() => t.record({ ...input, ...bad }));
  }
  assert.throws(() => t.explain('unknown'));
  assert.equal(t.size, 1);
});

test('redacts before storage and isolates snapshots', () => {
  const t = new AgentTrace({ redact: s => s.replaceAll('secret', 'hidden') });
  const evidence = ['secret'];
  const id = t.record({ ...input, agent: 'secret', evidence, alternatives: ['secret'] });
  evidence.push('secret');
  t.toJSON().decisions[0].agent = 'secret';
  t.lineage(id)[0].evidence.push('secret');
  assert.doesNotMatch(JSON.stringify(t), /secret/);
  assert.match(t.explain(id), /Evidence: hidden\n  Alternative: hidden/);
});
