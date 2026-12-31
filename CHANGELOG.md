# Release notes

## 1.2.0

This is an update to `@dipropaul/agenttrace`. No package or import changes are required.

- Resume saved version 1 traces with preserved decision IDs and timestamps.
- Filter by agent and inclusive confidence cutoff; count roots, merges and leaves.
- Keep the 1.1 API and extend the TypeScript declarations. See [upgrading](README.md#upgrading-from-11).

## Design and verification

The original API could export a graph but not resume it. Reuse record validation
on import, then allow reviewers to locate uncertain decisions and inspect their
downstream impact. Keep the graph in memory without adding a storage dependency.
As in the [OpenTelemetry trace model](https://opentelemetry.io/docs/specs/otel/trace/data-model/),
explicit links describe causality, not timestamp order. This is a decision graph,
not an OpenTelemetry exporter.

Run `npm test` for round trips, invalid imports, redaction, filters, merges and
copy isolation. Run `npm pack --dry-run` to inspect the distribution.
