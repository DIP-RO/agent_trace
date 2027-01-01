const test = require('node:test');
const assert = require('node:assert/strict');
const { AgentTrace, wrapModel, wrapTool, wrap } = require('..');

const decision = agent => ({ agent, choice: 'execute', reason: 'test' });

test('framework adapters select common methods and preserve results', async () => {
  const trace = new AgentTrace();
  const model = wrapModel(trace, { invoke: async value => value.toUpperCase() }, {
    input: value => decision('model')
  });
  assert.equal(await model('hello'), 'HELLO');
  const tool = wrapTool(trace, { execute: value => value + 1 }, { input: decision('tool') });
  assert.equal(tool(2), 3);
  const custom = wrap(trace, { process: value => value * 2 }, { method: 'process', input: decision('worker') });
  assert.equal(custom(4), 8);
  assert.deepEqual(trace.find().map(event => event.agent), ['model', 'tool', 'worker']);
});

test('adapter records attempted calls and rethrows failures', () => {
  const trace = new AgentTrace();
  const wrapped = wrapModel(trace, { invoke: () => { throw new Error('boom'); } }, { input: decision('model') });
  assert.throws(() => wrapped('x'), /boom/);
  assert.equal(trace.size, 1);
});
