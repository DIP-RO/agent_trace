# AgentTrace for Python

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
`python -m pip install .` in the repository root.

## Trace a workflow

```python
from dipropaul_agenttrace import AgentTrace

trace = AgentTrace(trace_id="order-42")
stock = trace.record(agent="Inventory", choice="Reserve", reason="Available",
                     evidence=["stock-report-17"])
route = trace.follow(stock, agent="Routing", choice="Express",
                     reason="Deadline", confidence=0.8)
print(trace.explain(route))
print(trace.source_impact("stock-report-17"))
print(trace.to_mermaid(route))
```

## Replay safely

```python
import asyncio

async def simulate():
    result = await trace.counterfactual(
        stock, {"choice": "Unavailable"},
        lambda event, parents: {"choice": "Wait"} if parents[0]["choice"] == "Unavailable" else None,
        to=route,
    )
    branch = AgentTrace.from_json(result["snapshot"])
    branch.assert_decision(route, {"choice": "Wait"})
    trace.assert_decision(route, {"choice": "Express"})

asyncio.run(simulate())
```

Replay changes a copy, not the original. Supply your own recomputation logic;
external side effects of callbacks are not rolled back. Only record reasons you
intend to store. A synchronous `redact=` function can filter text at ingestion;
IDs are not filtered. Redactors are not serialized.

## API and interoperability

All [JavaScript API methods](https://github.com/DIP-RO/agent_trace#readme) have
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
