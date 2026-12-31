const test = require('node:test');
const assert = require('node:assert/strict');
const { AgentTrace } = require('..');

const input = { agent: 'planner', choice: 'book', reason: 'in stock' };
const ids = events => events.map(event => event.id);

test('shared parents and ancestor queries handle merges without duplicates', () => {
  const t = new AgentTrace();
  const [a, b] = t.recordMany([input, input]);
  const c = t.record({ ...input, parents: [b, a] });
  const d = t.record({ ...input, parents: [a, b] });
  assert.deepEqual(ids(t.parents(c)), [b, a]);
  assert.deepEqual(ids(t.siblings(c)), [d]);
  assert.deepEqual(t.siblings(a), []);
  assert.deepEqual(ids(t.commonAncestors(c, d)), [a, b]);
  assert.deepEqual(t.commonAncestors(a, c), []);
  assert.deepEqual(ids(t.commonAncestors(c, c)), [a, b]);
  t.siblings(c)[0].parents.pop();
  assert.equal(t.parents(d).length, 2);
});

test('depth uses the longest dependency path even after restoring a snapshot', () => {
  const t = new AgentTrace();
  assert.deepEqual(t.levels(), []);
  const root = t.record(input);
  const next = t.follow(root, input);
  const other = t.record(input);
  const end = t.record({ ...input, parents: [root, next] });
  const restored = AgentTrace.fromJSON(t.toJSON());
  assert.equal(restored.depth(root), 0);
  assert.equal(restored.depth(end), 2);
  assert.deepEqual(restored.levels().map(ids), [[root, other], [next], [end]]);
  for (const method of ['parents', 'siblings', 'depth']) {
    assert.throws(() => t[method]('unknown'), RangeError);
  }
  assert.throws(() => t.commonAncestors(root, 'missing'), RangeError);
});

test('literal search sees only stored text and returns detached matches', () => {
  const t = new AgentTrace({ redact: text => text.replaceAll('secret', 'hidden') });
  const id = t.record({ ...input, evidence: ['secret [7]'], alternatives: ['WAIT'] });
  for (const text of ['planner', 'Book', 'stock', '[7]', 'hidden', ' wait ']) {
    assert.deepEqual(ids(t.search(text)), [id]);
  }
  t.search('wait')[0].alternatives.pop();
  assert.deepEqual(t.search('secret'), []);
  assert.deepEqual(t.get(id).alternatives, ['WAIT']);
  assert.throws(() => t.search(' '), TypeError);
});

test('agent statistics distinguish zero from absent scores', () => {
  const t = new AgentTrace();
  assert.deepEqual(t.agentStats(), []);
  t.recordMany([input, { ...input, confidence: 0 }, { ...input, confidence: 1 },
    { ...input, agent: '__proto__' }]);
  assert.deepEqual(t.agentStats(), [
    { agent: 'planner', decisions: 3, scored: 2, averageConfidence: 0.5 },
    { agent: '__proto__', decisions: 1, scored: 0, averageConfidence: null }
  ]);
});
