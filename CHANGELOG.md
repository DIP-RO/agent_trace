# Release notes

## 1.8.0 - Framework adapters and documentation

- Add dependency-free `wrap`, `wrapModel`, `wrapTool` and `wrapWorkflow` helpers for JavaScript.
- Add matching Python `wrap`, `wrap_model`, `wrap_tool` and `wrap_workflow` helpers with sync/async support.
- Expand the root README with Mermaid architecture diagrams, framework coverage, persistence guidance and a repository map.
- Add a framework cookbook, LinkedIn/PyPI launch post, CI matrix and GitHub contribution templates.
- Make replay side-effect policy explicit: dry-run by default, recorded effects for deterministic tests, and opt-in live effects.

## Python 1.7.0

- Save and restore JSON snapshots, fork selected branches, and combine query filters.
- Audit evidence and confidence in tests or CI, and rank directly cited sources.
- Inspect traces with the agenttrace CLI and export CSV, JSON Lines or Mermaid.

## 1.6.0

- Add the native Python companion, `dipropaul-agenttrace`, with shared JSON snapshots.

- Trace direct and indirect source dependencies and identify decisions missing evidence.
- Count directed handoffs between agents.
- Save several branches together and compare a checkpoint against the current trace.

## 1.5.0

- Inspect direct links, cross-agent handoffs, longest dependency paths and downstream impact.
- Prioritize low-confidence decisions and locate direct evidence citations.
- Export a workflow or one decision's lineage as a Mermaid flowchart.
- No runtime dependencies or snapshot format changes.

## 1.4.0

- Selectively replay a branch or all paths to a target. Compare counterfactual
  decisions without overwriting the recorded version 1 trace.
- Add retrieval source tracking, evidence provenance, decision assertions and
  timed invocation for compatible LangChain and LangGraph runnables.
- Update npm discovery keywords. No runtime dependencies or snapshot migration.

## 1.3.0

- Inspect direct parents, siblings, common ancestors, dependency depth and levels.
- Search redacted decision text and summarize confidence by agent.
- Separate decision validation, graph queries and rendering behind the existing API.

- Reuse agent names, link follow-up decisions, validate batches before insertion,
  and pass decision IDs into synchronous or asynchronous work.
- Inspect roots, leaves, immediate children, latest decisions and shortest paths.
- Export a single branch with all required ancestors for a handoff.
- See [workflow helpers](js/README.md#workflow-helpers-13) for all ten methods.
  No new dependencies or snapshot format changes.

## 1.2.0

This is an update to `@dipropaul/agenttrace`. No package or import changes are required.

- Resume saved version 1 traces with preserved decision IDs and timestamps.
- Filter by agent and inclusive confidence cutoff; count roots, merges and leaves.
- Keep the 1.1 API and extend the TypeScript declarations. See [upgrading](js/README.md#upgrading-from-11).

## Design and verification

The original API could export a graph but not resume it. Reuse record validation
on import, then allow reviewers to locate uncertain decisions and inspect their
downstream impact. Keep the graph in memory without adding a storage dependency.
As in the [OpenTelemetry trace model](https://opentelemetry.io/docs/specs/otel/trace/data-model/),
explicit links describe causality, not timestamp order. This is a decision graph,
not an OpenTelemetry exporter.

Run `npm test` for round trips, invalid imports, redaction, filters, merges and
copy isolation. Run `npm pack --dry-run` to inspect the distribution.
