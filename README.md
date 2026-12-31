# @dipropaul/agent_trace

Trace a decision back through the agents that influenced it. AgentTrace records the reasons you supply, not hidden model reasoning. No dependencies, network calls, or model credentials. Node.js 18+, CommonJS and ESM, with TypeScript declarations.

```sh
npm install @dipropaul/agent_trace
```

```js
import { AgentTrace } from '@dipropaul/agent_trace';

const trace = new AgentTrace({ traceId: 'order-42' });
const stock = trace.record({
  agent: 'Inventory', choice: 'Use warehouse B',
  reason: 'Warehouse A is out of stock', evidence: ['Stock report 17']
});
const route = trace.record({
  agent: 'Routing', choice: 'Ship express', parents: [stock],
  reason: 'Standard delivery from B would arrive two days late',
  alternatives: ['Standard shipping'], confidence: 0.94
});
console.log(trace.explain(route));
```

```text
#1 Inventory: Use warehouse B
  Why: Warehouse A is out of stock
  Evidence: Stock report 17
#2 Routing: Ship express
  Why: Standard delivery from B would arrive two days late
  Based on: #1
  Confidence: 0.94
  Alternative: Standard shipping
```

## Resume a workflow and review decisions

Continue the example above, or load a saved JSON string from your own storage:

```js
const saved = JSON.stringify(trace);
const resumed = AgentTrace.fromJSON(JSON.parse(saved));
const review = resumed.find({ agent: 'Routing', maxConfidence: 0.95 });
console.log(review.map(d => d.choice)); // ['Ship express']
console.log(resumed.summary());
// { decisions: 2, agents: 2, roots: 1, merges: 0, leaves: 1 }
resumed.record({ agent: 'Dispatch', choice: 'Book courier',
  reason: 'Express route approved', parents: [route] });
```

- `AgentTrace.fromJSON(snapshot, { redact }?)` accepts a parsed version 1 snapshot, preserving IDs, ISO timestamps and order. Parents must appear first. Invalid records, duplicate IDs, forward links and unsupported versions throw. Redaction, if supplied, runs on both imported and future records. Functions are not saved; supply the redactor again on restore.
- `find({ agent, maxConfidence }?)` returns detached decisions in insertion order. Filters combine with AND. Agent names match stored text exactly. The inclusive 0–1 cutoff excludes decisions without a score. Omit both filters to list all decisions.
- `summary()` counts decisions, distinct stored agent names, roots (no parents), merges (multiple parents) and leaves (no children). A standalone decision is both a root and a leaf.

## Migrating from @dipropaul/agenttrace 1.1

Install the new package as above and change the import path. For CommonJS use
`const { AgentTrace } = require('@dipropaul/agent_trace');`. The class and previous methods
are unchanged. Existing version 1 snapshots work without conversion. After
updating imports, remove the old dependency with `npm uninstall @dipropaul/agenttrace`.

## Working with traces

Create one instance per workflow. Pass decision IDs between agents explicitly. To merge parallel branches, supply both IDs in `parents: [stock, payment]`. Parents must be distinct and already recorded on this instance, preventing cycles.

- `record(input)` returns a UUID. Agent, choice and reason are required nonblank strings. Evidence and alternatives are optional string arrays. Confidence is an optional number from 0 to 1.
- `get(id)` returns a detached decision or `undefined` for an unknown ID.
- `descendants(id)` returns all downstream decisions in insertion order, excluding the starting decision and counting merges once. Unknown IDs throw. For example, `trace.descendants(stock)` returns the routing decision.
- `lineage(id)` returns the decision and its ancestors in insertion order, with shared ancestors included once. Unknown IDs throw.
- `explain(id)` renders that lineage as plain text. Reference numbers are local to each explanation.
- `traceId` defaults to a UUID. `size` counts all decisions. Persist a snapshot with `JSON.stringify(trace)` or use `toJSON()` for a detached object containing version, traceId and decisions with ISO timestamps.

Data stays in memory until the instance is discarded. For distributed agents, record their results at a central orchestrator. No automatic sanitization: omit secrets and use a synchronous option like `{ redact: text => text.replaceAll('customer-42', '[customer]') }` to filter agent names, choices, reasons, evidence and alternatives before storage. IDs are not filtered.
