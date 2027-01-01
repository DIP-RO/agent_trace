# agenttrace

**[npm](https://www.npmjs.com/package/@dipropaul/agenttrace)** [![Lifetime npm downloads](https://img.shields.io/npm/dt/@dipropaul/agenttrace?label=lifetime%20downloads&color=2e8540)](https://www.npmjs.com/package/@dipropaul/agenttrace) [![Daily npm downloads](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fapi.npmjs.org%2Fdownloads%2Fpoint%2Flast-day%2F%40dipropaul%252Fagenttrace&query=%24.downloads&label=daily%20downloads&color=blue)](https://api.npmjs.org/downloads/point/last-day/@dipropaul%2Fagenttrace)

**[PyPI](https://pypi.org/project/dipropaul-agenttrace/)** [![Lifetime PyPI downloads](https://img.shields.io/pepy/dt/dipropaul-agenttrace?label=lifetime%20downloads&color=2e8540)](https://pepy.tech/projects/dipropaul-agenttrace) [![Daily PyPI downloads](https://img.shields.io/pypi/dd/dipropaul-agenttrace?label=daily%20downloads&color=blue)](https://pypistats.org/packages/dipropaul-agenttrace)

Daily counts reflect the latest day each provider reports. New packages may show “not found” until download data is available.

Trace decisions across agents, inspect evidence and replay selected branches.
Both implementations use the same version 1 JSON snapshot format and have no
runtime dependencies.

## Install

**[JavaScript and TypeScript](js/README.md)** · Node.js 18+

```sh
npm i @dipropaul/agenttrace
```

**[Python](python/README.md)** · Python 3.10+

```sh
pip install dipropaul-agenttrace
```

Python 1.7 adds local snapshots, evidence audits, CSV and JSON Lines exports,
and a command-line interface. See the [Python guide](python/README.md).

## Develop from a clone

Run `npm --prefix js test` for Node.js. For Python, activate a virtual
environment and run `python -m pip install -e ./python`, then
`python -m unittest discover -s python/tests`. The Python suite also checks
the JavaScript implementation when Node.js is available.

See [Contributing](CONTRIBUTING.md) and the [changelog](CHANGELOG.md).
