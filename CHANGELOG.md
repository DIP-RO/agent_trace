# Release notes

## 1.2.0

The npm package name is `@dipropaul/agent_trace`. The original unscoped GitHub
archive was not published to npm. Use the scoped archive for new installations.

- Resume saved version 1 traces with preserved decision IDs and timestamps.
- Filter by agent and inclusive confidence cutoff; count roots, merges and leaves.
- Keep the 1.1 API and TypeScript declarations. See [migration](README.md#migrating-from-dipropaulagenttrace-11).

## Design and verification

The original API could export a graph but not resume it. Reuse record validation
on import, then allow reviewers to locate uncertain decisions and inspect their
downstream impact. Keep the graph in memory without adding a storage dependency.
As in the [OpenTelemetry trace model](https://opentelemetry.io/docs/specs/otel/trace/data-model/),
explicit links describe causality, not timestamp order. This is a decision graph,
not an OpenTelemetry exporter.

Run `npm test` for round trips, invalid imports, redaction, filters, merges and
copy isolation. Run `npm pack --dry-run` to inspect the distribution.
