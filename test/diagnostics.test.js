'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { AgentTrace } = require('..');
const input = { agent: 'Search', choice: 'read', reason: 'check' };
const ids = events => events.map(event => event.id);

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
