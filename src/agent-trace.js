'use strict';
const { randomUUID } = require('node:crypto');
const { required, prepare } = require('./model/decision');
const DecisionGraph = require('./queries/decision-graph');
const explain = require('./views/explain');

class AgentTrace {
  #events = new Map();
  #graph = new DecisionGraph(this.#events);
  #redact;
  #id;

  constructor({ traceId = randomUUID(), redact = value => value } = {}) {
    this.#id = required(traceId, 'traceId');
    if (typeof redact !== 'function') throw new TypeError('Expected a redaction function');
    this.#redact = value => required(redact(value), 'redacted text');
  }

  get traceId() { return this.#id; }
  get size() { return this.#events.size; }

  static fromJSON(snapshot, { redact } = {}) {
    if (snapshot?.version !== 1 || !Array.isArray(snapshot.decisions)) {
      throw new TypeError('Expected a version 1 trace snapshot');
    }
    const trace = new AgentTrace({ traceId: required(snapshot.traceId, 'traceId'), redact });
    for (const event of snapshot.decisions) {
      const id = required(event.id, 'id');
      if (trace.#events.has(id)) throw new RangeError('Duplicate decision id');
      const timestamp = required(event.timestamp, 'timestamp');
      if (!Number.isFinite(Date.parse(timestamp)) || new Date(timestamp).toISOString() !== timestamp) {
        throw new TypeError('Expected an ISO timestamp');
      }
      for (const field of ['parents', 'alternatives', 'evidence']) {
        if (!Array.isArray(event[field])) throw new TypeError(field + ' must be an array');
      }
      trace.#insert(event, id, timestamp);
    }
    return trace;
  }

  record(input) {
    return this.#insert(input, randomUUID(), new Date().toISOString());
  }

  agent(name) {
    required(name, 'agent');
    return input => this.record({ ...input, agent: name });
  }

  follow(parent, input) {
    return this.record({ ...input, parents: [parent] });
  }

  recordMany(inputs) {
    if (!Array.isArray(inputs)) throw new TypeError('inputs must be an array');
    // Validate and redact the entire batch before making any entry visible.
    const events = Array.from(inputs, input =>
      prepare(this.#events, this.#redact, input, randomUUID(), new Date().toISOString()));
    for (const event of events) this.#events.set(event.id, event);
    return events.map(event => event.id);
  }

  async run(input, task) {
    if (typeof task !== 'function') throw new TypeError('Expected a task function');
    const id = this.record(input);
    return { id, result: await task(id) };
  }

  #insert(input, id, timestamp) {
    const event = prepare(this.#events, this.#redact, input, id, timestamp);
    this.#events.set(id, event);
    return id;
  }

  get(id) { return this.#graph.get(id); }
  find(filter) { return this.#graph.find(filter); }
  latest(agent) { return this.#graph.latest(agent); }
  search(text) { return this.#graph.search(text); }
  summary() { return this.#graph.summary(); }
  agentStats() { return this.#graph.agentStats(); }
  roots() { return this.#graph.roots(); }
  leaves() { return this.#graph.leaves(); }
  parents(id) { return this.#graph.parents(id); }
  children(id) { return this.#graph.children(id); }
  siblings(id) { return this.#graph.siblings(id); }
  lineage(id) { return this.#graph.lineage(id); }
  descendants(id) { return this.#graph.descendants(id); }
  commonAncestors(left, right) { return this.#graph.commonAncestors(left, right); }
  path(from, to) { return this.#graph.path(from, to); }
  depth(id) { return this.#graph.depth(id); }
  levels() { return this.#graph.levels(); }

  explain(id) {
    return explain(this.lineage(id));
  }

  snapshot(id) {
    return { version: 1, traceId: this.#id, decisions: this.lineage(id) };
  }

  toJSON() {
    return { version: 1, traceId: this.#id, decisions: structuredClone([...this.#events.values()]) };
  }
}

exports.AgentTrace = AgentTrace;
