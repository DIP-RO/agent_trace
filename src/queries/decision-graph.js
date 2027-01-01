'use strict';

const { required } = require('../model/decision');

class DecisionGraph {
  #events;

  constructor(events) {
    this.#events = events;
  }

  #decision(id) {
    const event = this.#events.get(id);
    if (!event) throw new RangeError('Unknown decision');
    return event;
  }

  sourceImpact(source) {
    required(source, 'source');
    const direct = [];
    const indirect = [];
    const reached = new Set();
    for (const event of this.#events.values()) {
      if (event.evidence.includes(source)) direct.push(event);
      else if (event.parents.some(id => reached.has(id))) indirect.push(event);
      else continue;
      reached.add(event.id);
    }
    return structuredClone({ direct, indirect });
  }

  withoutEvidence({ inherited = false } = {}) {
    if (typeof inherited !== 'boolean') throw new TypeError('Expected boolean inherited');
    const supported = new Set();
    const missing = [];
    for (const event of this.#events.values()) {
      if (event.evidence.length || (inherited && event.parents.some(id => supported.has(id)))) {
        supported.add(event.id);
      } else missing.push(event);
    }
    return structuredClone(missing);
  }

  handoffStats() {
    const pairs = new Map();
    const rows = [];
    for (const { from, to } of this.handoffs()) {
      const sender = this.#events.get(from).agent;
      const receiver = this.#events.get(to).agent;
      if (!pairs.has(sender)) pairs.set(sender, new Map());
      const targets = pairs.get(sender);
      if (!targets.has(receiver)) {
        const row = { sender, receiver, count: 0 };
        targets.set(receiver, row);
        rows.push(row);
      }
      targets.get(receiver).count++;
    }
    return rows;
  }

  branches(ids) {
    if (!Array.isArray(ids) || !ids.length) throw new TypeError('Expected nonempty decision IDs');
    const selected = new Set(ids);
    for (const id of selected) {
      for (const parent of this.#decision(id).parents) selected.add(parent);
    }
    return structuredClone([...this.#events.values()].filter(event => selected.has(event.id)));
  }

  edges() {
    const edges = [];
    for (const event of this.#events.values()) {
      for (const from of event.parents) edges.push({ from, to: event.id });
    }
    return edges;
  }

  handoffs() {
    return this.edges().filter(({ from, to }) =>
      this.#events.get(from).agent !== this.#events.get(to).agent);
  }

  longestPath(id) {
    let event = this.#decision(id);
    const depths = this.#depths(id);
    const path = [event];
    while (event.parents.length) {
      const parent = event.parents.reduce((best, key) =>
        depths.get(key) > depths.get(best) ? key : best);
      event = this.#events.get(parent);
      path.push(event);
    }
    return structuredClone(path.reverse());
  }

  impact(id) {
    this.#decision(id);
    const reached = new Set([id]);
    const leaves = new Set();
    const agents = new Set();
    for (const event of this.#events.values()) {
      if (!event.parents.some(parent => reached.has(parent))) continue;
      reached.add(event.id);
      agents.add(event.agent);
      for (const parent of event.parents) leaves.delete(parent);
      leaves.add(event.id);
    }
    return { count: reached.size - 1, agents: [...agents], leafIds: [...leaves] };
  }

  reviewQueue({ threshold = 0.5, includeUnscored = false } = {}) {
    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
      throw new RangeError('threshold must be between 0 and 1');
    }
    if (typeof includeUnscored !== 'boolean') throw new TypeError('Expected boolean includeUnscored');
    const events = [...this.#events.values()].filter(event =>
      event.confidence === undefined ? includeUnscored : event.confidence <= threshold);
    return structuredClone(events.sort((a, b) => (a.confidence ?? 2) - (b.confidence ?? 2)));
  }

  bySource(source) {
    required(source, 'source');
    return structuredClone([...this.#events.values()].filter(event => event.evidence.includes(source)));
  }

  parents(id) {
    return structuredClone(this.#decision(id).parents.map(key => this.#events.get(key)));
  }

  siblings(id) {
    const parents = new Set(this.#decision(id).parents);
    return structuredClone([...this.#events.values()].filter(event =>
      event.id !== id && event.parents.some(key => parents.has(key))));
  }

  commonAncestors(left, right) {
    const shared = new Set(this.lineage(left).map(event => event.id));
    return this.lineage(right).filter(event =>
      event.id !== left && event.id !== right && shared.has(event.id));
  }

  // Parent-before-child insertion makes longest-path depth a single forward pass.
  #depths(stopAt) {
    const depths = new Map();
    for (const event of this.#events.values()) {
      let depth = 0;
      for (const parent of event.parents) depth = Math.max(depth, depths.get(parent) + 1);
      depths.set(event.id, depth);
      if (event.id === stopAt) break;
    }
    return depths;
  }

  depth(id) {
    this.#decision(id);
    return this.#depths(id).get(id);
  }

  levels() {
    const levels = [];
    for (const [id, depth] of this.#depths()) {
      (levels[depth] ??= []).push(this.#events.get(id));
    }
    return structuredClone(levels);
  }

  search(text) {
    const query = required(text, 'text').trim().toLowerCase();
    return structuredClone([...this.#events.values()].filter(event =>
      [event.agent, event.choice, event.reason, ...event.evidence, ...event.alternatives]
        .some(value => value.toLowerCase().includes(query))));
  }

  agentStats() {
    const stats = new Map();
    for (const { agent, confidence } of this.#events.values()) {
      if (!stats.has(agent)) stats.set(agent, { agent, decisions: 0, scored: 0, sum: 0 });
      const row = stats.get(agent);
      row.decisions++;
      if (confidence !== undefined) {
        row.scored++;
        row.sum += confidence;
      }
    }
    return [...stats.values()].map(({ agent, decisions, scored, sum }) => ({
      agent, decisions, scored, averageConfidence: scored ? sum / scored : null
    }));
  }

  roots() {
    return structuredClone([...this.#events.values()].filter(e => !e.parents.length));
  }

  leaves() {
    const ids = new Set(this.#events.keys());
    for (const event of this.#events.values()) {
      for (const parent of event.parents) ids.delete(parent);
    }
    return structuredClone([...ids].map(id => this.#events.get(id)));
  }

  children(id) {
    if (!this.#events.has(id)) throw new RangeError('Unknown decision');
    return structuredClone([...this.#events.values()].filter(e => e.parents.includes(id)));
  }

  latest(agent) {
    if (agent !== undefined) required(agent, 'agent');
    let match;
    for (const event of this.#events.values()) {
      if (agent === undefined || event.agent === agent) match = event;
    }
    return structuredClone(match);
  }

  path(from, to) {
    if (!this.#events.has(from) || !this.#events.has(to)) throw new RangeError('Unknown decision');
    // Breadth-first search backwards through explicit parent links.
    const next = new Map([[to, null]]);
    for (const id of next.keys()) {
      if (id === from) {
        const route = [];
        for (let key = from; key !== null; key = next.get(key)) route.push(this.#events.get(key));
        return structuredClone(route);
      }
      for (const parent of this.#events.get(id).parents) {
        if (!next.has(parent)) next.set(parent, id);
      }
    }
    return [];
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
    return { decisions: this.#events.size, agents: agents.size, roots, merges, leaves: this.#events.size - parents.size };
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
    return this.branches([id]);
  }
}

module.exports = DecisionGraph;
