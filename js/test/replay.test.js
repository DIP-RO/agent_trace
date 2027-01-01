'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { AgentTrace } = require('..');
const input = { agent: 'review', choice: 'hold', reason: 'policy' };

test('targeted replay recomputes both sides of a diamond and preserves outside parents', async () => {
  const t = new AgentTrace();
  const [root, other] = t.recordMany([input, input]);
  const a = t.follow(root, input);
  const b = t.follow(root, input);
  t.follow(root, input);
  const merge = t.record({ ...input, parents: [a, other, b] });
  t.follow(merge, input);
  const original = t.toJSON();
  const result = await t.counterfactual(root, { choice: 'go' }, async (event, parents) => {
    const choice = parents.map(p => p.choice).join('/');
    parents[0].choice = 'not persisted';
    event.parents.length = 0;
    return { choice };
  }, { to: merge });
  assert.deepEqual(result.visited, [root, a, b, merge]);
  assert.equal(result.changes.length, 4);
  assert.equal(result.changes[0].before.choice, 'hold');
  result.changes[0].after.choice = 'changed';
  const fork = AgentTrace.fromJSON(result.snapshot);
  fork.assertDecision(merge, { choice: 'go/hold/go', parents: [a, other, b] });
  assert.equal(fork.get(root).choice, 'go');
  assert.deepEqual(t.toJSON(), original);
});

test('replay isolates in-flight writes, unchanged fields and failed patches', async () => {
  const t = new AgentTrace({ redact: s => 'safe:' + s });
  const root = t.record(input);
  const leaf = t.follow(root, input);
  const running = t.replay(root, async () => {});
  t.follow(root, input);
  const result = await running;
  assert.deepEqual(result.visited, [root, leaf]);
  assert.deepEqual(result.changes, []);
  const fork = await t.counterfactual(root, { reason: 'new', confidence: 0, evidence: ['x'] });
  assert.equal(fork.changes.length, 1);
  assert.equal(fork.changes[0].after.reason, 'safe:new');
  assert.equal(fork.changes[0].after.agent, 'safe:review');
  assert.deepEqual(fork.changes[0].after.evidence, ['safe:x']);
  for (const patch of [{ id: 'bad' }, { parents: [] }, { confidence: NaN }, { reason: '' }, {}]) {
    await assert.rejects(t.counterfactual(root, patch));
  }
  await assert.rejects(t.replay(leaf, () => {}, { to: root }), /reachable/);
  await assert.rejects(t.replay('missing', () => {}), RangeError);
  await assert.rejects(t.replay(root, () => { throw new Error('stop'); }), /stop/);
  assert.equal(t.get(root).reason, 'safe:policy');
});

test('retrieval stores only source references; provenance is ordered and redacted', () => {
  const t = new AgentTrace({ redact: s => s.replace('private', 'safe') });
  const id = t.recordRetrieval(input, [
    { metadata: { source: 'private' }, pageContent: 'sensitive' }, { id: 'doc-2' }
  ]);
  const child = t.follow(id, { ...input, evidence: ['audit'] });
  assert.deepEqual(t.provenance(child), [
    { decisionId: id, agent: 'review', source: 'safe' },
    { decisionId: id, agent: 'review', source: 'doc-2' },
    { decisionId: child, agent: 'review', source: 'audit' }
  ]);
  assert.doesNotMatch(JSON.stringify(t), /sensitive|private/);
  assert.throws(() => t.recordRetrieval(input, [{}]), TypeError);
  assert.throws(() => t.assertDecision(child, { choice: 'go' }), assert.AssertionError);
  assert.throws(() => t.assertDecision(child, {}), TypeError);
  assert.equal(t.size, 2);
});

test('invoke forwards config and receiver without persisting prompt or output', async () => {
  const t = new AgentTrace();
  const runnable = { prefix: 'reply', async invoke(value, config) {
    return this.prefix + value + config.tag;
  } };
  const run = await t.invoke(input, runnable, 'prompt', { tag: '!' });
  assert.equal(run.result, 'replyprompt!');
  assert.ok(run.durationMs >= 0);
  assert.equal(t.latest().id, run.id);
  await assert.rejects(t.invoke(input, {}, 1), TypeError);
  const failure = new Error('sensitive');
  await assert.rejects(t.invoke(input, { invoke() { throw failure; } }, 1), e => e === failure);
  assert.equal(t.size, 2);
  assert.doesNotMatch(JSON.stringify(t), /prompt|reply|sensitive/);
});

test('replay blocks side effects by default and supports recorded effects', async () => {
  const t = new AgentTrace();
  const root = t.record(input);
  await assert.rejects(t.replay(root, (_event, _parents, context) => {
    context.sideEffect('email', () => { throw new Error('must not send'); });
  }), /Replay blocked side effect/);
  const result = await t.replay(root, (_event, _parents, context) => ({
    reason: context.sideEffect('email')
  }), { mode: 'recorded', effects: { email: 'recorded response' } });
  assert.equal(result.changes[0].after.reason, 'recorded response');
});
