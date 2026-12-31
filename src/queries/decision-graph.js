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
    if (!this.#events.has(id)) throw new RangeError('Unknown decision');
    const visited = new Set([id]);
    for (const key of visited) {
      for (const parent of this.#events.get(key).parents) visited.add(parent);
    }
    return structuredClone([...this.#events.values()].filter(e => visited.has(e.id)));
  }
}

module.exports = DecisionGraph;
