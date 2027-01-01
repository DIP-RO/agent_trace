'use strict';

// Small, dependency-free bridges for the calling conventions used by popular
// agent, model, tool and workflow libraries. The wrapped object remains owned
// by the caller; AgentTrace only records the decision envelope and timing.
const { performance } = require('node:perf_hooks');

const METHODS = {
  model: ['invoke', 'ainvoke', 'complete', 'generate', 'predict', 'run', 'call'],
  tool: ['invoke', 'run', 'execute', 'call'],
  workflow: ['invoke', 'run', 'execute', 'call', 'stream'],
  generic: ['invoke', 'run', 'execute', 'complete', 'generate', 'predict', 'call']
};

function pick(target, method, kind) {
  if (typeof target === 'function') return target;
  const names = method ? [method] : METHODS[kind] || METHODS.generic;
  const name = names.find(key => typeof target?.[key] === 'function');
  if (!name) throw new TypeError(`Expected a callable target (${names.join(', ')})`);
  return target[name].bind(target);
}

function makeInput(options, value, args) {
  const input = typeof options.input === 'function' ? options.input(value, args) : options.input;
  if (!input || typeof input !== 'object') {
    throw new TypeError('Integration input must be an object or input function');
  }
  return input;
}

function wrap(trace, target, options = {}) {
  if (!trace || typeof trace.record !== 'function') throw new TypeError('Expected an AgentTrace');
  const call = pick(target, options.method, options.kind || 'generic');
  const wrapped = function (...args) {
    const value = args[0];
    const id = trace.record(makeInput(options, value, args));
    const started = performance.now();
    const result = call(...args);
    const finish = output => {
      options.onResult?.({ id, result: output, durationMs: performance.now() - started });
      return output;
    };
    return result && typeof result.then === 'function' ? result.then(finish) : finish(result);
  };
  return wrapped;
}

const wrapModel = (trace, model, options = {}) => wrap(trace, model, { kind: 'model', ...options });
const wrapTool = (trace, tool, options = {}) => wrap(trace, tool, { kind: 'tool', ...options });
const wrapWorkflow = (trace, workflow, options = {}) => wrap(trace, workflow, { kind: 'workflow', ...options });

module.exports = { wrap, wrapModel, wrapTool, wrapWorkflow };
