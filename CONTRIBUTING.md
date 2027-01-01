# Working on AgentTrace

## Python

Use Python 3.10+ in a virtual environment. Install development tools with
`python -m pip install build twine ruff`. Run
`PYTHONPATH=python python -m unittest discover -s python/tests` from the root.
With Node available, this compares Python results to the JavaScript implementation.
Run `ruff check python`, `python -m build` and `python -m twine check --strict dist/*`.
Keep the version 1 snapshot schema and both public method spellings compatible.

## Node.js

Use Node.js 18 or later. There is no build step or runtime dependency.
Run `npm test` and `npm run test:package` before opening a pull request.
The latter installs the packed archive in a temporary directory and tests
both import styles offline. With TypeScript installed, run
`tsc --strict --noEmit --module nodenext checks/types.ts`.

## Architecture

- [Public entry](index.js) keeps the named CommonJS and ESM export stable.
- [AgentTrace](src/agent-trace.js) owns the insertion-ordered map and controls
  writes, workflow helpers, snapshot restoration and serialization.
- [Decision model](src/model/decision.js) validates and redacts inputs before
  insertion. Parents must already exist, so insertion order is topological.
- [Graph queries](src/queries/decision-graph.js) read the same map without
  mutating it. Never expose references to stored decisions.
- [Explanation view](src/views/explain.js) formats a detached lineage. Keep
  presentation independent of validation and storage.

For each new method update the [types](index.d.ts), [tests](test/), README
and changelog. Include invalid inputs, shared parents and mutation isolation
where applicable. Do not commit credentials or generated package archives.
