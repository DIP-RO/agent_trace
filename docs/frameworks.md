# Framework cookbook

AgentTrace does not install or import framework SDKs. The adapter contract is simple: record a decision before a call, invoke the object using its native method, and optionally record the returned decision as a child.

## JavaScript / TypeScript

```js
const { AgentTrace, wrap, wrapModel, wrapTool, wrapWorkflow } = require('@dipropaul/agenttrace');
const trace = new AgentTrace();
const input = value => ({ agent: 'runtime', choice: 'execute', reason: 'workflow step' });

const openai = wrapModel(trace, client.responses, { method: 'create', input });
const langchain = wrapModel(trace, chain, { input }); // invoke()
const langgraph = wrapWorkflow(trace, graph, { input }); // invoke()
const tool = wrapTool(trace, searchTool, { input }); // invoke/run/execute/call
const custom = wrap(trace, worker, { method: 'process', input });
```

`wrap` preserves synchronous and Promise return values. The decision ID is available in `onResult({ id, result, durationMs })`; failed calls leave the attempted decision in the trace and rethrow the original error.

## Python

```python
from dipropaul_agenttrace import wrap, wrap_model, wrap_tool, wrap_workflow

model = wrap_model(trace, model, input=lambda value, args: decision("model"))
graph = wrap_workflow(trace, compiled_graph, input=lambda value, args: decision("graph"))
tool = wrap_tool(trace, tool, input=lambda value, args: decision("tool"))
custom = wrap(trace, worker, method="process", input=lambda value, args: decision("worker"))
```

The Python wrapper keeps sync functions sync and returns a coroutine for async functions. It recognizes `ainvoke`, `invoke`, `run`, `execute`, `complete`, `generate`, `predict` and `call`. Use `method=` for an SDK-specific method.

## Framework mapping

| Framework family | Recommended boundary | Useful evidence |
| --- | --- | --- |
| LangChain / LangGraph | Wrap each runnable/node, not only the entire graph | retriever document metadata, tool name |
| OpenAI / Anthropic / Gemini / Ollama / LiteLLM | Wrap the client call or model adapter | model/version, prompt template ID |
| Vercel AI SDK | Wrap `generateText`, `streamText` orchestration | tool call IDs, request ID |
| CrewAI / AutoGen / PydanticAI | Wrap agent/task execution boundaries | task ID, delegation target |
| LlamaIndex / Haystack / DSPy / Semantic Kernel | Wrap query, pipeline or module calls | index, component, evaluator |
| Prefect / Dagster / Temporal / Celery | Wrap task/activity boundaries | run ID, upstream task IDs |
| Any RAG/vector store | Use `recordRetrieval`/`record_retrieval` with stable source IDs | URI, document ID, revision |

Use explicit `parents` to represent causality. A timestamp is not a dependency; the graph should describe why a decision depended on another decision.

## Side-effect policy

Replay is a detached decision transformation, not an automatic re-execution of
tools. It defaults to `dry-run`. Wrap any email, payment, database mutation or
external API boundary behind `context.sideEffect(...)`/`context.side_effect(...)`:

```js
await trace.replay(start, (event, parents, context) => {
  const response = context.sideEffect('search:42'); // blocked in dry-run
  return { reason: response };
}, { mode: 'recorded', effects: { 'search:42': 'saved result' } });
```

Recorded mode is deterministic with respect to supplied tool results. Live mode
is explicit and should be reserved for idempotent test doubles or isolated
staging systems. AgentTrace cannot prevent a callback from directly calling a
service, so callbacks should route side effects through this context.
