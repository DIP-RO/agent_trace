"""Read-only queries on insertion-ordered, parent-first decisions."""

import re
from collections import Counter, deque
from copy import deepcopy


def text(value):
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Expected nonblank text")
    return value


def score(value):
    if type(value) not in (int, float) or not 0 <= value <= 1:
        raise ValueError("Expected a score from zero to one")
    return value


def options(opts, kwargs):
    return {**({} if opts is None else opts), **kwargs}


class Graph:
    def _one(self, key):
        if key not in self._events:
            raise ValueError("Unknown decision")
        return self._events[key]

    def _select(self, predicate):
        return deepcopy([e for e in self._events.values() if predicate(e)])

    def get(self, key):
        return deepcopy(self._events.get(key))

    def find(self, filters=None, **kwargs):
        f = options(filters, kwargs)
        agent = text(f["agent"]) if "agent" in f else None
        limit = f.get("maxConfidence", f.get("max_confidence"))
        if limit is not None:
            score(limit)
        return self._select(
            lambda e: (
                (agent is None or e["agent"] == agent)
                and (limit is None or e.get("confidence", 2) <= limit)
            )
        )

    def latest(self, agent=None):
        if agent is not None:
            text(agent)
        return next(
            (
                deepcopy(e)
                for e in reversed(self._events.values())
                if agent is None or agent == e["agent"]
            ),
            None,
        )

    def edges(self):
        return [
            {"from": p, "to": e["id"]}
            for e in self._events.values()
            for p in e["parents"]
        ]

    def handoffs(self):
        return [
            link
            for link in self.edges()
            if self._one(link["from"])["agent"] != self._one(link["to"])["agent"]
        ]

    def handoff_stats(self):
        counts = Counter(
            (self._one(link["from"])["agent"], self._one(link["to"])["agent"])
            for link in self.handoffs()
        )
        return [
            {"sender": a, "receiver": b, "count": n} for (a, b), n in counts.items()
        ]

    def roots(self):
        return self._select(lambda e: not e["parents"])

    def leaves(self):
        parents = {p for e in self._events.values() for p in e["parents"]}
        return self._select(lambda e: e["id"] not in parents)

    def parents(self, key):
        return [self.get(p) for p in self._one(key)["parents"]]

    def children(self, key):
        self._one(key)
        return self._select(lambda e: key in e["parents"])

    def siblings(self, key):
        parents = set(self._one(key)["parents"])
        return self._select(
            lambda e: e["id"] != key and not parents.isdisjoint(e["parents"])
        )

    def _ancestors(self, keys):
        pending = list(keys)
        seen = set()
        while pending:
            key = pending.pop()
            if key not in seen:
                seen.add(key)
                pending.extend(self._one(key)["parents"])
        return seen

    def lineage(self, key):
        return self.snapshot_many([key])["decisions"]

    def common_ancestors(self, left, right):
        shared = (self._ancestors([left]) & self._ancestors([right])) - {left, right}
        return self._select(lambda e: e["id"] in shared)

    def descendants(self, key):
        self._one(key)
        reached = {key}
        for e in self._events.values():
            if not reached.isdisjoint(e["parents"]):
                reached.add(e["id"])
        reached.remove(key)
        return self._select(lambda e: e["id"] in reached)

    def impact(self, key):
        events = self.descendants(key)
        parents = {p for e in events for p in e["parents"]}
        return {
            "count": len(events),
            "agents": list(dict.fromkeys(e["agent"] for e in events)),
            "leafIds": [e["id"] for e in events if e["id"] not in parents],
        }

    def path(self, start, end):
        self._one(start)
        self._one(end)
        queue = deque([end])
        nxt = {end: None}
        while queue:
            key = queue.popleft()
            if key == start:
                result = []
                while key is not None:
                    result.append(self.get(key))
                    key = nxt[key]
                return result
            for parent in self._one(key)["parents"]:
                if parent not in nxt:
                    nxt[parent] = key
                    queue.append(parent)
        return []

    def _depths(self):
        depths = {}
        for key, e in self._events.items():
            depths[key] = 1 + max((depths[p] for p in e["parents"]), default=-1)
        return depths

    def depth(self, key):
        self._one(key)
        return self._depths()[key]

    def levels(self):
        groups = []
        for key, depth in self._depths().items():
            if depth == len(groups):
                groups.append([])
            groups[depth].append(self.get(key))
        return groups

    def longest_path(self, key):
        depths = self._depths()
        path = []
        while True:
            parents = self._one(key)["parents"]
            path.append(self.get(key))
            if not parents:
                return path[::-1]
            key = max(parents, key=depths.__getitem__)

    def search(self, query):
        q = text(query).strip().lower()
        return self._select(
            lambda e: any(
                q in s.lower()
                for s in [
                    e["agent"],
                    e["choice"],
                    e["reason"],
                    *e["evidence"],
                    *e["alternatives"],
                ]
            )
        )

    def by_source(self, source):
        text(source)
        return self._select(lambda e: source in e["evidence"])

    def source_impact(self, source):
        text(source)
        direct, indirect, reached = [], [], set()
        for e in self._events.values():
            if source in e["evidence"]:
                direct.append(e)
            elif not reached.isdisjoint(e["parents"]):
                indirect.append(e)
            else:
                continue
            reached.add(e["id"])
        return deepcopy({"direct": direct, "indirect": indirect})

    def without_evidence(self, opts=None, **kwargs):
        inherited = options(opts, kwargs).get("inherited", False)
        if not isinstance(inherited, bool):
            raise TypeError("Expected boolean inherited")
        supported = set()
        for e in self._events.values():
            if e["evidence"] or (inherited and not supported.isdisjoint(e["parents"])):
                supported.add(e["id"])
        return self._select(lambda e: e["id"] not in supported)

    def review_queue(self, opts=None, **kwargs):
        opts = options(opts, kwargs)
        limit = score(opts.get("threshold", 0.5))
        include = opts.get("includeUnscored", opts.get("include_unscored", False))
        if not isinstance(include, bool):
            raise TypeError("Expected boolean include_unscored")
        return sorted(
            self._select(
                lambda e: e["confidence"] <= limit if "confidence" in e else include
            ),
            key=lambda e: e.get("confidence", 2),
        )

    def summary(self):
        events = self._events.values()
        return {
            "decisions": len(events),
            "agents": len({e["agent"] for e in events}),
            "roots": len(self.roots()),
            "merges": sum(len(e["parents"]) > 1 for e in events),
            "leaves": len(self.leaves()),
        }

    def agent_stats(self):
        counts = Counter()
        scores = {}
        for event in self._events.values():
            agent = event["agent"]
            counts[agent] += 1
            values = scores.setdefault(agent, [])
            if "confidence" in event:
                values.append(event["confidence"])
        return [
            {
                "agent": a,
                "decisions": counts[a],
                "scored": len(v),
                "averageConfidence": sum(v) / len(v) if v else None,
            }
            for a, v in scores.items()
        ]

    def provenance(self, key):
        return [
            {"decisionId": e["id"], "agent": e["agent"], "source": s}
            for e in self.lineage(key)
            for s in e["evidence"]
        ]

    def to_mermaid(self, key=None):
        lines = ["flowchart TD"]
        names = {}
        for e in self._events.values() if key is None else self.lineage(key):
            name = "d" + str(len(names))
            names[e["id"]] = name
            label = re.sub(
                "[^a-zA-Z0-9 ]",
                lambda m: "#" + str(ord(m.group())) + ";",
                e["agent"] + ": " + e["choice"],
            )
            lines.append(f'  {name}["{label}"]')
            lines.extend(f"  {names[p]} --> {name}" for p in e["parents"])
        return "\n".join(lines)

    def explain(self, key):
        lines = []
        refs = {}
        for i, e in enumerate(self.lineage(key), 1):
            refs[e["id"]] = f"#{i}"
            lines.extend([f"#{i} {e['agent']}: {e['choice']}", "  Why: " + e["reason"]])
            if e["parents"]:
                lines.append("  Based on: " + ", ".join(refs[p] for p in e["parents"]))
            if "confidence" in e:
                value = e["confidence"]
                lines.append(
                    "  Confidence: " + str(int(value) if value in (0, 1) else value)
                )
            lines.extend("  Evidence: " + s for s in e["evidence"])
            lines.extend("  Alternative: " + s for s in e["alternatives"])
        return "\n".join(lines)
