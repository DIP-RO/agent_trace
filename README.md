# AgentTrace

[![npm version](https://img.shields.io/npm/v/%40dipropaul%2Fagenttrace)](https://www.npmjs.com/package/@dipropaul/agenttrace) [![npm lifetime downloads](https://img.shields.io/npm/dt/%40dipropaul%2Fagenttrace?label=npm%20lifetime%20downloads&color=2e8540)](https://www.npmjs.com/package/@dipropaul/agenttrace) [![npm daily downloads](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fapi.npmjs.org%2Fdownloads%2Fpoint%2Flast-day%2F%40dipropaul%252Fagenttrace&query=%24.downloads&label=npm%20daily%20downloads&color=blue)](https://api.npmjs.org/downloads/point/last-day/%40dipropaul%2Fagenttrace) [![PyPI version](https://img.shields.io/pypi/v/dipropaul-agenttrace)](https://pypi.org/project/dipropaul-agenttrace/) [![PyPI lifetime downloads](https://img.shields.io/pepy/dt/dipropaul-agenttrace?label=PyPI%20lifetime%20downloads&color=2e8540)](https://pepy.tech/projects/dipropaul-agenttrace) [![PyPI daily downloads](https://img.shields.io/pypi/dd/dipropaul-agenttrace?label=PyPI%20daily%20downloads&color=blue)](https://pypistats.org/packages/dipropaul-agenttrace) [![CI](https://github.com/DIP-RO/agent_trace/actions/workflows/test.yml/badge.svg)](https://github.com/DIP-RO/agent_trace/actions/workflows/test.yml) [![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Decision tracing, evidence provenance, graph inspection, selective replay and counterfactual testing for agentic applications. AgentTrace records the decisions your application chooses to expose; it does not collect hidden model reasoning, prompts, credentials or network traffic.

The JavaScript package (`@dipropaul/agenttrace`) and Python package (`dipropaul-agenttrace`) share the same version 1 JSON snapshot format. Both are dependency-free at runtime and work with any framework through duck-typed adapters.

## Why use it?

- Make multi-agent handoffs and merges inspectable.
- Attach retrieval/document IDs as evidence and audit missing or low-confidence decisions.
- Replay one branch in memory without mutating the production trace.
- Compare counterfactual outcomes, export Mermaid/CSV/JSONL, and persist locally.
- Wrap models, tools and workflows without coupling your package to a framework SDK.

## Architecture

```mermaid
flowchart LR
  A[Application / framework] --> B[AgentTrace adapter]
  B --> C[Decision model]
  C --> D[(Insertion-ordered graph)]
  D --> E[Queries & provenance]
  D --> F[Replay / counterfactual]
  D --> G[Snapshots & reports]
  G --> H[JSON / Mermaid / CSV / JSONL]
  I[Redactor] --> C
```

Each decision has an agent, choice, reason, optional parents, evidence, alternatives and confidence. Parents are validated before insertion, making the graph topological and preventing accidental cycles.

## Supported ecosystems

The adapters are dependency-free and select a compatible method (`invoke`, `ainvoke`, `run`, `execute`, `complete`, `generate`, `predict`, `call`, or a plain function) at runtime.

| Language | Models / LLMs | Agents & workflows | Retrieval / tools |
| --- | --- | --- | --- |
| JavaScript / TypeScript | OpenAI, Anthropic, Google Gemini, Vercel AI SDK, LangChain, LangGraph, LlamaIndex, Ollama, custom SDKs | LangGraph, CrewAI JS, Mastra, AutoGen-compatible objects, Temporal, Inngest, custom runners | LangChain retrievers, LlamaIndex, Pinecone, Weaviate, Chroma, Qdrant, custom tools |
| Python | OpenAI, Anthropic, Google Gemini, Ollama, LiteLLM, LangChain, LangGraph, PydanticAI, DSPy | CrewAI, AutoGen, Haystack, Semantic Kernel, LlamaIndex, Prefect, Dagster, Celery, custom runners | LangChain/LlamaIndex retrievers, Haystack, Pinecone, Weaviate, Chroma, Qdrant, custom tools |

No framework package is imported by AgentTrace. If an object exposes a different method, pass `method="your_method"` to an adapter.

## Install

```sh
npm install @dipropaul/agenttrace
pip install dipropaul-agenttrace
```

## Quick start: JavaScript

```js
const { AgentTrace, wrapModel } = require('@dipropaul/agenttrace');
const trace = new AgentTrace({ traceId: 'support-42' });
const search = trace.record({ agent: 'Retriever', choice: 'search', reason: 'Need current policy', evidence: ['policy-index'] });
const answer = trace.follow(search, { agent: 'Writer', choice: 'draft answer', reason: 'Retrieved policy', confidence: 0.92 });
const model = wrapModel(trace, myModel, { input: value => ({ agent: 'Writer', choice: 'call model', reason: 'Generate response', parents: [answer] }) });
const result = await model('Explain the policy');
console.log(trace.explain(answer));
console.log(trace.toMermaid());
```

## Quick start: Python

```python
from dipropaul_agenttrace import AgentTrace, wrap_model

trace = AgentTrace(trace_id="support-42")
search = trace.record(agent="Retriever", choice="search", reason="Need current policy", evidence=["policy-index"])
answer = trace.follow(search, agent="Writer", choice="draft answer", reason="Retrieved policy", confidence=0.92)
model = wrap_model(trace, my_model, input=lambda value, args: {"agent": "Writer", "choice": "call model", "reason": "Generate response", "parents": [answer]})
result = await model("Explain the policy")
print(trace.explain(answer))
print(trace.to_mermaid())
```

## Core workflow

```mermaid
sequenceDiagram
  participant App
  participant T as AgentTrace
  participant F as Framework object
  App->>T: record decision + parents
  T-->>App: decision id
  App->>F: invoke / run / call
  F-->>App: result or error
  App->>T: record child / evidence / handoff
  App->>T: snapshot, query, audit or replay
```

Important methods are shared across both languages: `record`, `follow`, `record_many`/`recordMany`, `invoke`, `snapshot`, `to_json`/`toJSON`, `lineage`, `provenance`, `source_impact`/`sourceImpact`, `review_queue`/`reviewQueue`, `audit`, `replay`, `counterfactual`, `to_mermaid`/`toMermaid`, `save`/`load`, and `diff`.

See the complete guides: [JavaScript](js/README.md), [Python](python/README.md), and the [framework cookbook](docs/frameworks.md).

## Persistence and safety

Snapshots are plain JSON and can move between Node.js and Python. Use a redactor at construction time, never put secrets in decision text, and treat evidence as a reference you supplied—not independent fact verification.

```python
trace.save("trace.json")
restored = AgentTrace.load("trace.json")
report = restored.audit(require_score=True, inherited=True)
```

## Repository layout

```text
js/                         Node.js package, declarations and tests
python/dipropaul_agenttrace Python package, CLI and tests
docs/frameworks.md          framework recipes and adapter contract
LINKEDIN_POST.md            launch post for PyPI/npm
.github/workflows/          CI for Node and Python
```

## Development

```sh
npm --prefix js test
npm --prefix js run test:package
python -m unittest discover -s python/tests
python -m ruff check python
```

Contributions should include tests, updated API declarations (for JS), and documentation for new public methods. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE).
