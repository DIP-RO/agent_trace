# AgentTrace for Python

[![PyPI version](https://img.shields.io/pypi/v/dipropaul-agenttrace)](https://pypi.org/project/dipropaul-agenttrace/)
[![Lifetime PyPI downloads](https://img.shields.io/pepy/dt/dipropaul-agenttrace?label=lifetime%20downloads&color=2e8540)](https://pepy.tech/projects/dipropaul-agenttrace) [![Daily PyPI downloads](https://img.shields.io/pypi/dd/dipropaul-agenttrace?label=daily%20downloads&color=blue)](https://pypistats.org/packages/dipropaul-agenttrace)

Native Python 3.10+ decision tracing with no runtime dependencies or Node.js requirement.
This is the Python companion to [@dipropaul/agenttrace](https://www.npmjs.com/package/@dipropaul/agenttrace).
The unrelated PyPI project named `agenttrace` is not this library.

## Install

From [PyPI](https://pypi.org/project/dipropaul-agenttrace/):

```sh
pip install dipropaul-agenttrace
```

The distribution name for PyPI is `dipropaul-agenttrace`. From a local clone use
`python -m pip install ./python` in the repository root or `python -m pip install .` inside this directory.

## Trace a workflow

```python
from dipropaul_agenttrace import AgentTrace

trace = AgentTrace(trace_id="order-42")
stock = trace.record(
    agent="Inventory",
    choice="Reserve",
    reason="Available",
    evidence=["stock-report-17"],
)
route = trace.follow(
    stock, agent="Routing", choice="Express", reason="Deadline", confidence=0.8
)
print(trace.explain(route))
print(trace.source_impact("stock-report-17"))
print(trace.to_mermaid(route))
```

## Save, inspect and review a trace (Python 1.7)

Continue the example above. No database or running server is required.

```python
trace.save("order.json")
saved = AgentTrace.load("order.json")
print(saved.query(agent="Routing", min_confidence=0.7, leaves_only=True))
print(saved.source_stats())  # [{'source': 'stock-report-17', 'decisions': 1}]
print(saved.audit(inherited=True))
branch = saved.fork([route])
branch.assert_quality(inherited=True, min_confidence=0.7)
```

| Method | Behavior |
| --- | --- |
| `save(path)`, `AgentTrace.load(path)` | Atomically replace a UTF-8 snapshot or validate and restore one. The directory must exist. |
| `dumps()`, `AgentTrace.loads(payload)` | Convert between a trace and JSON text. Unlike `to_json()`, `dumps()` returns a string. |
| `fork(ids=None)` | Copy all decisions or selected IDs with ancestors. Retains the trace ID and redactor without filtering stored text twice. |
| `query(...)` | Combine exact agent and source matches, inclusive min/max confidence and leaf-only selection. Bounds exclude unscored decisions. |
| `source_stats()` | Rank evidence by directly citing decisions, ignoring repeated citations within a decision. |
| `audit(...)` | Flag missing evidence and scores below 0.5 by default. Set `inherited=True` to accept ancestor evidence and `require_score=True` to flag unscored decisions. |
| `assert_quality(...)` | Apply the same rules and raise `AssertionError` on violations. These checks cannot verify factual accuracy. |
| `to_csv()`, `to_jsonl()` | Return report text, not restorable snapshots. CSV list cells contain JSON; formula-like scalar text gets a leading apostrophe. |

### Command line

```sh
agenttrace summary order.json
agenttrace audit order.json --inherited --min-confidence 0.7
agenttrace export order.json csv > decisions.csv
agenttrace export order.json jsonl > decisions.jsonl
agenttrace export order.json mermaid > graph.mmd
```

Use `agenttrace explain order.json DECISION_ID` with an ID from the report.
Use `-` instead of a filename for standard input. Exit status is 0 for success,
1 for audit findings and 2 for invalid input. If the command name conflicts with
another tool, use `python -m dipropaul_agenttrace` instead.
Exports include stored text. When restoring from disk, pass `redact=` again
if needed; it also filters imported text.

## Replay safely

```python
import asyncio


async def simulate():
    result = await trace.counterfactual(
        stock,
        {"choice": "Unavailable"},
        lambda event, parents: (
            {"choice": "Wait"} if parents[0]["choice"] == "Unavailable" else None
        ),
        to=route,
    )
    branch = AgentTrace.from_json(result["snapshot"])
    branch.assert_decision(route, {"choice": "Wait"})
    trace.assert_decision(route, {"choice": "Express"})


asyncio.run(simulate())
```

Replay changes a copy, not the original. Supply your own recomputation logic;
external side effects of callbacks are not rolled back. Replay defaults to a
dry-run context: a handler's third `context` argument exposes
`context.side_effect(name, action)`, which raises before running the action.
Use `opts={"mode": "recorded", "effects": {"email": result}}` to replay saved
tool results, or `mode: "live"` only when deliberately re-running a side effect.
Only record reasons you intend to store. A synchronous `redact=` function can filter text at ingestion;
IDs are not filtered. Redactors are not serialized.

## API and interoperability

All [JavaScript API methods](https://github.com/DIP-RO/agent_trace/tree/main/js#readme) have
Python equivalents. Use snake_case or the original JS method names. Pass decisions
as dictionaries or keyword fields to `record`, `follow` and bound agent functions.
Query results are detached dictionaries and lists, with the original JSON field names.

- **Recording:** `agent`, `record`, `follow`, `record_many`, `record_retrieval`.
- **Graph:** `get`, `find`, `search`, `latest`, `parents`, `children`, `roots`, `leaves`,
  `siblings`, `lineage`, `descendants`, `common_ancestors`, `path`, `longest_path`,
  `edges`, `depth`, `levels`, `impact`, `handoffs`, `handoff_stats`.
- **Review:** `summary`, `agent_stats`, `review_queue`, `assert_decision`, `by_source`,
  `provenance`, `source_impact`, `without_evidence`, `explain`, `to_mermaid`.
- **Checkpoints:** `snapshot`, `snapshot_many`, `diff`, `to_json`, `from_json`.
  Transfer a version 1 snapshot with `json.dumps(trace.to_json())` and restore with
  `AgentTrace.from_json(json.loads(payload))`. Node can read the same JSON via
  `AgentTrace.fromJSON(JSON.parse(payload))`.
- **Async:** await `run`, `invoke`, `replay` and `counterfactual`. Handlers may
  return values or awaitables. For LangChain/LangGraph use
  `await trace.invoke(decision_dict, runnable, value, config)`. The adapter prefers
  `ainvoke` and falls back to `invoke`; synchronous work runs inline.
