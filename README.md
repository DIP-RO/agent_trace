# agenttrace

**[npm](https://www.npmjs.com/package/@dipropaul/agenttrace)** [![Lifetime npm downloads](https://img.shields.io/npm/dt/@dipropaul/agenttrace?label=lifetime%20downloads&color=2e8540)](https://www.npmjs.com/package/@dipropaul/agenttrace) [![Daily npm downloads](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fapi.npmjs.org%2Fdownloads%2Fpoint%2Flast-day%2F%40dipropaul%252Fagenttrace&query=%24.downloads&label=daily%20downloads&color=blue)](https://api.npmjs.org/downloads/point/last-day/@dipropaul%2Fagenttrace)

**[PyPI](https://pypi.org/project/dipropaul-agenttrace/)** [![Lifetime PyPI downloads](https://img.shields.io/pepy/dt/dipropaul-agenttrace?label=lifetime%20downloads&color=2e8540)](https://pepy.tech/projects/dipropaul-agenttrace) [![Daily PyPI downloads](https://img.shields.io/pypi/dd/dipropaul-agenttrace?label=daily%20downloads&color=blue)](https://pypistats.org/packages/dipropaul-agenttrace)

Daily counts reflect the latest day each provider reports. New packages may show “not found” until download data is available.

Trace a decision back through the agents that influenced it. AgentTrace records the reasons you supply, not hidden model reasoning. No dependencies, network calls, or model credentials. Node.js 18+, CommonJS and ESM, with TypeScript declarations.

## Install

**Python 3.10+:** [Python installation and examples](https://github.com/DIP-RO/agent_trace/tree/main/python).

```sh
pip install dipropaul-agenttrace
```

The Python and Node.js libraries share the same version 1 JSON snapshot format.

**Node.js:**

```sh
npm i @dipropaul/agenttrace
```

```js
import { AgentTrace } from '@dipropaul/agenttrace';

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

## Audit evidence and compare checkpoints (1.6)

If a stock report turns out to be stale, find which decisions cite it and
which later decisions relied on those citations. Continuing the example above:

```js
const affected = trace.sourceImpact('Stock report 17');
console.log(affected.direct.map(d => d.agent));   // ['Inventory']
console.log(affected.indirect.map(d => d.agent)); // ['Routing']
const checkpoint = trace.snapshotMany([stock, route]);
trace.follow(route, { agent: 'Dispatch', choice: 'Pause', reason: 'Recheck stock' });
console.log(trace.diff(checkpoint).added.map(d => d.agent)); // ['Dispatch']
```

- `sourceImpact(source)` matches exact stored evidence strings. Direct citations
  take precedence over indirect dependencies. Each decision appears once.
- `withoutEvidence()` lists decisions with no direct evidence. Pass
  `{ inherited: true }` to exclude decisions with evidence on any ancestor.
  Evidence presence does not establish accuracy.
- `handoffStats()` counts cross-agent links by sender and receiver, in first-seen
  order. A merge can contribute multiple links.
- `snapshotMany(ids)` exports the selected decisions and all their ancestors in
  recording order. Supply at least one known ID. Restore with `AgentTrace.fromJSON`.
- `diff(baseline)` compares a version 1 snapshot with the current trace by ID.
  It returns detached `added`, `removed` and `changed` (before/after) records.
  Trace IDs must match. A partial baseline counts omitted decisions as additions.
  Baseline text is returned as supplied; redact sensitive data before comparison.

## Debug a workflow (1.5)

Using the inventory and routing decisions above:

```js
console.log(trace.impact(stock)); // count: 1, agents: ['Routing'], leafIds: [route]
console.log(trace.bySource('Stock report 17')[0].agent); // Inventory
console.log(trace.longestPath(route).map(d => d.agent)); // ['Inventory', 'Routing']
console.log(trace.toMermaid(route)); // paste into a Mermaid code block
```

| Method | Result |
| --- | --- |
| `edges()` | All direct links as `{ from, to }` IDs, in child insertion and parent declaration order. |
| `handoffs()` | Only links between different stored agent names. |
| `longestPath(id)` | A root-to-decision path with the most edges, not the longest elapsed time. Ties prefer the first listed parent. |
| `impact(id)` | Unique downstream decision count, distinct agent names and terminal IDs, excluding the starting decision. This describes dependencies, not guaranteed outcome changes. |
| `reviewQueue({ threshold, includeUnscored }?)` | Scores at or below the threshold (default 0.5), lowest first. Ties retain insertion order. Set `includeUnscored: true` to append unscored decisions. |
| `bySource(source)` | Decisions that cite an exact stored evidence string directly. Use `impact` to investigate indirect effects. |
| `toMermaid(id?)` | Flowchart of the whole graph or one decision and its ancestors. Labels contain stored agent names and choices; review before sharing. |

## Replay a decision without changing the original (1.4)

This standalone example uses a deterministic rule instead of a live model.
It changes one decision and reruns only the steps on the way to the target.

```js
import { AgentTrace } from '@dipropaul/agenttrace';

const trace = new AgentTrace();
const source = trace.recordRetrieval({
  agent: 'Search', choice: 'outdated', reason: 'Old revision'
}, [{ metadata: { source: 'policy-v1' } }]);
const answer = trace.follow(source, {
  agent: 'Writer', choice: 'abstain', reason: 'Stale evidence'
});
const scenario = await trace.counterfactual(
  source,
  { choice: 'current', reason: 'New revision', evidence: ['policy-v2'] },
  (decision, [parent]) => parent.choice === 'current'
    ? { choice: 'answer', reason: 'Current evidence' } : undefined,
  { to: answer }
);
const variant = AgentTrace.fromJSON(scenario.snapshot);
trace.assertDecision(answer, { choice: 'abstain' });
variant.assertDecision(answer, { choice: 'answer' });
console.log(variant.provenance(answer)[0].source); // policy-v2
console.log(scenario.changes.length); // 2
```

### Replay and testing API

- `await trace.replay(start, handler, { to }?)` calls a sync or async handler
  once per selected decision, starting at `start`, in insertion order. By default
  this includes all descendants. A reachable `to` limits it to all paths between
  the endpoints. The handler receives detached copies of the original decision
  and its current parents in declared order, including unchanged outside parents.
- Return a patch to replace choice, reason, evidence, alternatives or confidence.
  Return nothing to retain the decision. IDs, timestamps, agents and links are
  fixed. New text passes through the trace redactor. An invalid patch or rejected
  handler rejects the replay. External actions by a handler cannot be undone.
- `await trace.counterfactual(start, patch, recompute?, options?)` applies the
  initial patch and calls the optional handler only for selected descendants.
  Without a handler, downstream decisions stay unchanged. The library does not
  infer alternate outcomes or automatically rerun model calls.
- Both return `{ snapshot, visited, changes }`: a full detached version 1 trace,
  ordered visited IDs and changed `{ before, after }` pairs. Unselected branches
  retain recorded outcomes, even if their inputs changed. Use full downstream
  replay when testing the impact on every branch.
- `trace.assertDecision(id, expected)` deep-compares each supplied field, returning
  the detached decision or throwing an assertion error. Supply at least one field.
- `trace.recordRetrieval(input, documents)` builds evidence from each document's
  nonblank string `metadata.source` or, when absent, its string `id`. Document
  bodies are not copied. Supply an input without evidence. `trace.provenance(id)`
  returns all recorded evidence in lineage order as `{ decisionId, agent, source }`.
  These are supplied references, not independent verification of factual accuracy.

### LangChain, LangGraph and LLM calls

Use any object with an `invoke(value, config)` method, including a LangChain
runnable or a compiled LangGraph. Bring your own configured model or graph:

```js
const { id, result, durationMs } = await trace.invoke(
  { agent: 'Writer', choice: 'Draft', reason: 'Evidence reviewed' },
  runnable, prompt, { tags: ['draft'] }
);
```

The call records the decision first and returns elapsed milliseconds on success.
Failures propagate unchanged and leave the attempted decision in the trace.
Prompts, outputs, configuration, timing and errors are not persisted automatically.
The runnable may send data over the network. Use one wrapper per node if you
need individual node decisions; wrapping a graph records one invocation.

## Workflow helpers (1.3)

This standalone ESM example records two parallel checks and passes their IDs
to a dispatcher. No global “current agent” is needed.

```js
import { AgentTrace } from '@dipropaul/agenttrace';

const trace = new AgentTrace();
const plan = trace.agent('Planner');
const start = plan({ choice: 'Check order', reason: 'New order received' });
const checks = trace.recordMany([
  { agent: 'Stock', choice: 'Reserve', reason: 'In stock', parents: [start] },
  { agent: 'Billing', choice: 'Approve', reason: 'Paid', parents: [start] }
]);
const { id, result } = await trace.run({
  agent: 'Dispatch', choice: 'Ship', reason: 'Both checks passed', parents: checks
}, async parent => {
  // Replace this example with your carrier call.
  return trace.follow(parent, { agent: 'Courier', choice: 'Collect', reason: 'Booked' });
});
console.log(trace.path(id, result).map(d => d.agent)); // ['Dispatch', 'Courier']
const handoff = AgentTrace.fromJSON(trace.snapshot(result));
console.log(handoff.latest('Courier').choice); // Collect
```

| Helper | Behavior |
| --- | --- |
| `agent(name)` | Returns a reusable record function. Supply everything except the agent name. |
| `follow(parent, input)` | Records a decision with one parent and returns its ID. Use `record` for merges. |
| `recordMany(inputs)` | Returns IDs in input order. All entries must pass validation and redaction before any are inserted. Parents must already exist. |
| `run(input, task)` | Records the decision before calling `task(id)`. Resolves to `{ id, result }`. On failure the decision remains and the original error propagates. Neither results nor errors are automatically stored. |
| `roots()` | Lists decisions with no parents. |
| `leaves()` | Lists decisions with no children, including isolated decisions. |
| `children(id)` | Lists direct children only, unlike `descendants`. |
| `latest(agent?)` | Returns the last inserted decision overall or for an exact stored agent name, or `undefined`. |
| `path(from, to)` | Returns one shortest directed route including both endpoints, or an empty array if disconnected. Ties follow parent order searching backward. |
| `snapshot(id)` | Exports just the decision and all its ancestors as a restorable version 1 snapshot, retaining the trace ID. |

Queries return detached copies. Lists use insertion order except for paths,
which use traversal order. Unknown IDs in these helpers throw a RangeError.
For a handoff, use a snapshot rather than a path: a path may omit a merge parent.

## Inspect a workflow

Using the planner and dispatch example above:

```js
console.log(trace.parents(id).map(d => d.agent)); // ['Stock', 'Billing']
console.log(trace.siblings(checks[0]).map(d => d.agent)); // ['Billing']
console.log(trace.commonAncestors(...checks).map(d => d.agent)); // ['Planner']
console.log(trace.depth(result)); // 3
console.log(trace.levels().map(group => group.length)); // [1, 2, 1, 1]
console.log(trace.search('paid').map(d => d.agent)); // ['Billing']
console.log(trace.agentStats()[0]);
// { agent: 'Planner', decisions: 1, scored: 0, averageConfidence: null }
```

Direct parents follow the supplied parent order. Siblings share at least one
direct parent and appear once; unrelated roots are not siblings. Common ancestors
exclude both requested decisions. Unknown decision IDs throw a RangeError.

Depth counts edges on the **longest** path from any root, starting at zero.
Levels group decisions by depth in insertion order, not by execution time.
Search accepts a nonblank, case-insensitive literal substring and checks stored
agent names, choices, reasons, evidence and alternatives after redaction.
Agent statistics follow first appearance and average only supplied scores,
including zero. All returned data is detached from storage.

## Resume a workflow and review decisions

Continue the first example with Inventory and Routing, or load a saved JSON string from your own storage:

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

## Upgrading from 1.1

Keep your existing imports. For CommonJS use
`const { AgentTrace } = require('@dipropaul/agenttrace');`.
Version 1.2 adds snapshot restoration, filtering and summaries without changing
the 1.1 API. Existing version 1 snapshots work without conversion.

## Working with traces

Create one instance per workflow. Pass decision IDs between agents explicitly. To merge parallel branches, supply both IDs in `parents: [stock, payment]`. Parents must be distinct and already recorded on this instance, preventing cycles.

- `record(input)` returns a UUID. Agent, choice and reason are required nonblank strings. Evidence and alternatives are optional string arrays. Confidence is an optional number from 0 to 1.
- `get(id)` returns a detached decision or `undefined` for an unknown ID.
- `descendants(id)` returns all downstream decisions in insertion order, excluding the starting decision and counting merges once. Unknown IDs throw. For example, `trace.descendants(stock)` returns the routing decision.
- `lineage(id)` returns the decision and its ancestors in insertion order, with shared ancestors included once. Unknown IDs throw.
- `explain(id)` renders that lineage as plain text. Reference numbers are local to each explanation.
- `traceId` defaults to a UUID. `size` counts all decisions. Persist a snapshot with `JSON.stringify(trace)` or use `toJSON()` for a detached object containing version, traceId and decisions with ISO timestamps.

Data stays in memory until the instance is discarded. For distributed agents, record their results at a central orchestrator. No automatic sanitization: omit secrets and use a synchronous option like `{ redact: text => text.replaceAll('customer-42', '[customer]') }` to filter agent names, choices, reasons, evidence and alternatives before storage. IDs are not filtered.
