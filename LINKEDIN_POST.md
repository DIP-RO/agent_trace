# LinkedIn launch post

Shipping a new release of AgentTrace: an open-source, dependency-free way to make agentic workflows explainable and testable.

AgentTrace records the decisions an application chooses to expose, connects multi-agent handoffs into a graph, tracks retrieval evidence, audits missing or low-confidence decisions, and replays selected branches for counterfactual testing. It now has matching JavaScript/TypeScript and Python packages with a shared JSON snapshot format.

The important part: it is framework-neutral. You can wrap LangChain or LangGraph, OpenAI/Anthropic/Gemini clients, LlamaIndex, CrewAI, AutoGen, PydanticAI, Haystack, DSPy, Semantic Kernel, workflow engines, custom tools, and plain functions without adding a framework-specific dependency.

Install:

```bash
npm install @dipropaul/agenttrace
pip install dipropaul-agenttrace
```

Use it when you need to answer practical questions:

- Which agent decision depended on this document?
- What downstream work is affected if evidence changes?
- Which low-confidence decisions need human review?
- What would this branch have done with a different decision?

Repository: https://github.com/DIP-RO/agent_trace
PyPI: https://pypi.org/project/dipropaul-agenttrace/
npm: https://www.npmjs.com/package/@dipropaul/agenttrace

Feedback and contributions are welcome. #Python #JavaScript #LLM #AIAgents #Observability #RAG #OpenSource
