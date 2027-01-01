from copy import deepcopy
from datetime import datetime, timezone
from inspect import isawaitable, signature
from time import perf_counter
from uuid import uuid4

from .graph import Graph, options, score, text
from .reports import Reports


async def _resolve(value):
    return await value if isawaitable(value) else value


class _ReplayContext:
    def __init__(self, mode="dry-run", effects=None):
        if mode not in {"dry-run", "recorded", "live"}:
            raise TypeError("replay mode must be 'dry-run', 'recorded' or 'live'")
        if effects is not None and not isinstance(effects, dict):
            raise TypeError("replay effects must be a dictionary")
        self.mode = mode
        self.effects = {} if effects is None else effects

    def side_effect(self, name, action=None):
        name = text(name)
        if self.mode == "dry-run":
            raise RuntimeError(f"Replay blocked side effect: {name}; use recorded or live mode")
        if self.mode == "recorded":
            if name not in self.effects:
                raise KeyError(f"Missing recorded effect: {name}")
            return deepcopy(self.effects[name])
        if not callable(action):
            raise TypeError(f"Live effect {name} requires a callable")
        return action()

    sideEffect = side_effect


async def _handler(handler, event, parents, context):
    try:
        parameters = signature(handler).parameters.values()
        accepts_context = any(
            parameter.kind is parameter.VAR_POSITIONAL for parameter in parameters
        ) or len(signature(handler).parameters) >= 3
    except (TypeError, ValueError):
        accepts_context = False
    call = handler(event, parents, context) if accepts_context else handler(event, parents)
    return await _resolve(call)


def _timestamp(dt):
    return dt.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _array(values):
    if not isinstance(values, list):
        raise TypeError("Expected a list")
    return values


def _field(doc, name):
    return doc.get(name) if isinstance(doc, dict) else getattr(doc, name, None)


class AgentTrace(Graph, Reports):
    """One in-memory workflow. Returned records are detached copies."""

    def __init__(self, opts=None, *, trace_id=None, redact=None):
        opts = options(opts, {})
        self._id = text(
            opts.get("traceId", str(uuid4()) if trace_id is None else trace_id)
        )
        self._redact = opts.get("redact", redact if redact is not None else str)
        if not callable(self._redact):
            raise TypeError("Expected redaction function")
        self._events = {}

    @property
    def trace_id(self):
        return self._id

    traceId = trace_id

    @property
    def size(self):
        return len(self._events)

    def _clean(self, value):
        return text(self._redact(text(value)))

    def _patch(self, patch):
        if not isinstance(patch, dict):
            raise TypeError("Expected decision patch")
        result = {}
        for key, value in patch.items():
            if key in ("choice", "reason"):
                result[key] = self._clean(value)
            elif key in ("evidence", "alternatives"):
                result[key] = [self._clean(v) for v in _array(value)]
            elif key == "confidence":
                result[key] = score(value)
            else:
                raise ValueError("Unsupported replay field: " + key)
        return result

    def _prepare(self, data):
        parents = [text(p) for p in _array(data.get("parents", []))]
        if len(set(parents)) != len(parents) or any(
            p not in self._events for p in parents
        ):
            raise ValueError("Duplicate or unknown parent")
        fields = {k: data.get(k) for k in ("choice", "reason")}
        fields.update({k: data.get(k, []) for k in ("alternatives", "evidence")})
        if "confidence" in data:
            fields["confidence"] = data["confidence"]
        return dict(
            id=str(uuid4()),
            timestamp=_timestamp(datetime.now(timezone.utc)),
            parents=parents,
            agent=self._clean(data.get("agent")),
            **self._patch(fields),
        )

    def record(self, data=None, **kwargs):
        event = self._prepare(options(data, kwargs))
        self._events[event["id"]] = event
        return event["id"]

    def record_many(self, inputs):
        events = [self._prepare(data) for data in _array(inputs)]
        self._events.update((event["id"], event) for event in events)
        return [event["id"] for event in events]

    def agent(self, name):
        text(name)

        def record(data=None, **kwargs):
            return self.record(options(data, kwargs), agent=name)

        return record

    def follow(self, parent, data=None, **kwargs):
        return self.record(options(data, kwargs), parents=[parent])

    def record_retrieval(self, data, documents):
        sources = []
        for doc in _array(documents):
            source = _field(_field(doc, "metadata"), "source")
            sources.append(text(_field(doc, "id") if source is None else source))
        return self.record(data, evidence=sources)

    def assert_decision(self, key, expected):
        event = self.get(key)
        if event is None:
            raise AssertionError("Unknown decision")
        if not isinstance(expected, dict) or not expected:
            raise ValueError("Expected at least one decision field")
        for field, value in expected.items():
            if (
                field not in event
                or event[field] != value
                or isinstance(event[field], bool) != isinstance(value, bool)
            ):
                raise AssertionError("Decision mismatch: " + field)
        return event

    async def run(self, data, task):
        if not callable(task):
            raise TypeError("Expected task function")
        key = self.record(data)
        return {"id": key, "result": await _resolve(task(key))}

    async def invoke(self, data, runnable, value, config=None):
        call = getattr(runnable, "ainvoke", None) or getattr(runnable, "invoke", None)
        if not callable(call):
            raise TypeError("Expected invoke or ainvoke")
        key = self.record(data)
        start = perf_counter()
        output = await _resolve(call(value) if config is None else call(value, config))
        return {
            "id": key,
            "result": output,
            "durationMs": (perf_counter() - start) * 1000,
        }

    def to_json(self):
        return {
            "version": 1,
            "traceId": self.trace_id,
            "decisions": deepcopy(list(self._events.values())),
        }

    def snapshot_many(self, ids):
        if not _array(ids):
            raise ValueError("Expected decision IDs")
        selected = self._ancestors(ids)
        return {
            "version": 1,
            "traceId": self.trace_id,
            "decisions": self._select(lambda e: e["id"] in selected),
        }

    def snapshot(self, key):
        return self.snapshot_many([key])

    @classmethod
    def from_json(cls, snapshot, opts=None, *, redact=None):
        if (
            not isinstance(snapshot, dict)
            or type(snapshot.get("version")) is not int
            or snapshot["version"] != 1
        ):
            raise ValueError("Expected version 1 snapshot")
        trace = cls(
            trace_id=text(snapshot.get("traceId")),
            redact=options(opts, {}).get("redact", redact),
        )
        for item in _array(snapshot.get("decisions")):
            if not isinstance(item, dict):
                raise TypeError("Expected a decision object")
            key = text(item.get("id"))
            if key in trace._events:
                raise ValueError("Duplicate ID")
            stamp = text(item.get("timestamp"))
            if (
                not stamp.endswith("Z")
                # Python 3.10 does not parse the trailing Z form directly.
                or _timestamp(datetime.fromisoformat(stamp[:-1] + "+00:00")) != stamp
            ):
                raise ValueError("Invalid UTC timestamp")
            for field in ("parents", "alternatives", "evidence"):
                _array(item.get(field))
            trace._events[key] = {**trace._prepare(item), "id": key, "timestamp": stamp}
        return trace

    def diff(self, snapshot):
        before = self.from_json(snapshot)
        if self.trace_id != before.trace_id:
            raise ValueError("Different trace ID")
        added = self._select(lambda e: e["id"] not in before._events)
        removed = before._select(lambda e: e["id"] not in self._events)
        changed = [
            {"before": before.get(k), "after": self.get(k)}
            for k, e in self._events.items()
            if k in before._events and before._events[k] != e
        ]
        return {"added": added, "removed": removed, "changed": changed}

    async def replay(self, start, handler, opts=None, *, to=None):
        if not callable(handler):
            raise TypeError("Expected replay handler")
        self._one(start)
        settings = options(opts, {})
        to = settings.get("to", to)
        context = _ReplayContext(settings.get("mode", "dry-run"), settings.get("effects"))
        allowed = None if to is None else self._ancestors([to])
        if allowed is not None and start not in allowed:
            raise ValueError("Unreachable target")
        # Freeze input before the first await. Preserve outside parents at merges.
        events = deepcopy(self._events)
        visited = {}
        changes = []
        for key, event in events.items():
            if allowed is not None and key not in allowed:
                continue
            if key != start and not any(p in visited for p in event["parents"]):
                continue
            parents = [events[p] for p in event["parents"]]
            patch = await _handler(handler, deepcopy(event), deepcopy(parents), context)
            visited[key] = None
            if patch is not None:
                updated = {**event, **self._patch(patch)}
                if updated != event:
                    changes.append({"before": event, "after": deepcopy(updated)})
                    events[key] = updated
        snapshot = {
            "version": 1,
            "traceId": self.trace_id,
            "decisions": list(events.values()),
        }
        return {"snapshot": snapshot, "visited": list(visited), "changes": changes}

    async def counterfactual(self, start, patch, recompute=None, opts=None, *, to=None):
        if not isinstance(patch, dict) or not patch:
            raise ValueError("Expected nonempty patch")
        if recompute is not None and not callable(recompute):
            raise TypeError("Expected recompute function")

        async def handler(event, parents, context):
            if event["id"] == start:
                return patch
            if recompute is not None:
                return await _handler(recompute, event, parents, context)

        return await self.replay(start, handler, opts, to=to)

    # Preserve the JS spellings for shared examples and migration.
    fromJSON = from_json
    toJSON = to_json
    recordMany = record_many
    recordRetrieval = record_retrieval
    assertDecision = assert_decision
    snapshotMany = snapshot_many
    sourceImpact = Graph.source_impact
    withoutEvidence = Graph.without_evidence
    handoffStats = Graph.handoff_stats
    longestPath = Graph.longest_path
    reviewQueue = Graph.review_queue
    bySource = Graph.by_source
    toMermaid = Graph.to_mermaid
    commonAncestors = Graph.common_ancestors
    agentStats = Graph.agent_stats
