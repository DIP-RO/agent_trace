'use strict';
const { randomUUID } = require('node:crypto');

function required(value, field) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError(field + ' must be a nonempty string');
  }
  return value;
}

function list(values, field, transform) {
  if (!Array.isArray(values)) throw new TypeError(field + ' must be an array');
  return Array.from(values, value => transform(required(value, field)));
}

class AgentTrace {
  #events = new Map();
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

  #insert({ agent, choice, reason, parents = [], alternatives = [], evidence = [], confidence }, id, timestamp) {
    const links = list(parents, 'parents', id => {
      if (!this.#events.has(id)) throw new RangeError('Unknown parent decision');
      return id;
    });
    if (new Set(links).size !== links.length) throw new RangeError('Duplicate parent');
    if (confidence !== undefined &&
        (!Number.isFinite(confidence) || confidence < 0 || confidence > 1)) {
      throw new RangeError('confidence must be between 0 and 1');
    }
    const clean = this.#redact;
    const event = {
      id, timestamp,
      agent: clean(required(agent, 'agent')),
      choice: clean(required(choice, 'choice')),
      reason: clean(required(reason, 'reason')),
      parents: links,
      alternatives: list(alternatives, 'alternatives', clean),
      evidence: list(evidence, 'evidence', clean),
      ...(confidence === undefined ? {} : { confidence })
    };
    this.#events.set(event.id, event);
    return event.id;
  }

  find({ agent, maxConfidence } = {}) {
    if (agent !== undefined) required(agent, 'agent');
    if (maxConfidence !== undefined &&
        (!Number.isFinite(maxConfidence) || maxConfidence < 0 || maxConfidence > 1)) {
      throw new RangeError('maxConfidence must be between 0 and 1');
    }
    return structuredClone([...this.#events.values()].filter(event =>
      (agent === undefined || event.agent === agent) &&
      (maxConfidence === undefined || event.confidence <= maxConfidence)));
  }

  summary() {
    const agents = new Set();
    const parents = new Set();
    let roots = 0;
    let merges = 0;
    for (const event of this.#events.values()) {
      agents.add(event.agent);
      if (!event.parents.length) roots++;
      if (event.parents.length > 1) merges++;
      for (const parent of event.parents) parents.add(parent);
    }
    return { decisions: this.size, agents: agents.size, roots, merges, leaves: this.size - parents.size };
  }

  get(id) {
    return structuredClone(this.#events.get(id));
  }

  descendants(id) {
    if (!this.#events.has(id)) throw new RangeError('Unknown decision');
    const reached = new Set([id]);
    const results = [];
    // Parents always precede their children, so one pass covers every branch.
    for (const event of this.#events.values()) {
      if (event.parents.some(parent => reached.has(parent))) {
        reached.add(event.id);
        results.push(event);
      }
    }
    return structuredClone(results);
  }

  lineage(id) {
    if (!this.#events.has(id)) throw new RangeError('Unknown decision');
    const visited = new Set([id]);
    for (const key of visited) {
      for (const parent of this.#events.get(key).parents) visited.add(parent);
    }
    return structuredClone([...this.#events.values()].filter(e => visited.has(e.id)));
  }

  explain(id) {
    const numbers = new Map();
    return this.lineage(id).map((event, index) => {
      numbers.set(event.id, index + 1);
      const refs = event.parents.map(key => '#' + numbers.get(key));
      return [
        '#' + (index + 1) + ' ' + event.agent + ': ' + event.choice,
        '  Why: ' + event.reason,
        refs.length && '  Based on: ' + refs.join(', '),
        event.confidence !== undefined && '  Confidence: ' + event.confidence,
        ...event.evidence.map(item => '  Evidence: ' + item),
        ...event.alternatives.map(item => '  Alternative: ' + item)
      ].filter(Boolean).join('\n');
    }).join('\n');
  }

  toJSON() {
    return { version: 1, traceId: this.#id, decisions: structuredClone([...this.#events.values()]) };
  }
}

exports.AgentTrace = AgentTrace;
