"""Local snapshots and review tools. No external service or database required."""

import csv
import io
import json
import os
from collections import Counter
from pathlib import Path
from tempfile import NamedTemporaryFile

from .graph import score, text


class Reports:
    def dumps(self, *, indent=None):
        """Serialize a version 1 snapshot, including its trace ID."""
        return json.dumps(
            self.to_json(), ensure_ascii=False, allow_nan=False, indent=indent
        )

    @classmethod
    def loads(cls, payload, *, redact=None):
        return cls.from_json(json.loads(payload), redact=redact)

    def save(self, path):
        """Atomically replace a JSON file after writing the complete snapshot."""
        path = Path(path)
        temp = None
        try:
            with NamedTemporaryFile(dir=path.parent, delete=False) as stream:
                temp = Path(stream.name)
                stream.write(self.dumps().encode("utf-8"))
            os.replace(temp, path)
        finally:
            if temp is not None:
                temp.unlink(missing_ok=True)

    @classmethod
    def load(cls, path, *, redact=None):
        return cls.loads(Path(path).read_bytes(), redact=redact)

    def fork(self, ids=None):
        """Copy all or selected branches without redacting stored text twice."""
        snapshot = self.to_json() if ids is None else self.snapshot_many(ids)
        branch = type(self).from_json(snapshot)
        branch._redact = self._redact
        return branch

    def source_stats(self):
        """Count distinct directly citing decisions per source."""
        counts = Counter(
            source
            for event in self._events.values()
            for source in dict.fromkeys(event["evidence"])
        )
        return [
            {"source": source, "decisions": count}
            for source, count in counts.most_common()
        ]

    def query(
        self,
        *,
        agent=None,
        source=None,
        min_confidence=None,
        max_confidence=None,
        leaves_only=False,
    ):
        """Combine exact filters. A score bound excludes unscored decisions."""
        if agent is not None:
            text(agent)
        if source is not None:
            text(source)
        if min_confidence is not None:
            score(min_confidence)
        if max_confidence is not None:
            score(max_confidence)
        if (
            min_confidence is not None
            and max_confidence is not None
            and min_confidence > max_confidence
        ):
            raise ValueError("Minimum confidence exceeds maximum")
        if not isinstance(leaves_only, bool):
            raise TypeError("Expected boolean leaves_only")
        parents = (
            {p for e in self._events.values() for p in e["parents"]}
            if leaves_only
            else set()
        )
        return self._select(
            lambda e: (
                e["id"] not in parents
                and (agent is None or e["agent"] == agent)
                and (source is None or source in e["evidence"])
                and (
                    min_confidence is None or e.get("confidence", -1) >= min_confidence
                )
                and (max_confidence is None or e.get("confidence", 2) <= max_confidence)
            )
        )

    def audit(self, *, min_confidence=0.5, require_score=False, inherited=False):
        """Report evidence gaps and confidence violations without copying payloads."""
        score(min_confidence)
        if not isinstance(require_score, bool):
            raise TypeError("Expected boolean require_score")
        missing = {e["id"] for e in self.without_evidence(inherited=inherited)}
        findings = []
        for key, event in self._events.items():
            issues = []
            if key in missing:
                issues.append("missing_evidence")
            if "confidence" not in event:
                if require_score:
                    issues.append("missing_confidence")
            elif event["confidence"] < min_confidence:
                issues.append("low_confidence")
            if issues:
                findings.append({"id": key, "issues": issues})
        return {"passed": not findings, "checked": self.size, "findings": findings}

    def assert_quality(self, **policy):
        result = self.audit(**policy)
        if not result["passed"]:
            raise AssertionError(
                f"{len(result['findings'])} decisions failed review", result
            )
        return result

    def to_jsonl(self):
        """Export one decision per line, not a restorable trace envelope."""
        return "".join(
            json.dumps(event, ensure_ascii=False) + "\n"
            for event in self._events.values()
        )

    def to_csv(self):
        """Export a spreadsheet-oriented report; list fields are JSON arrays."""
        output = io.StringIO(newline="")
        writer = csv.writer(output)
        fields = [
            "id",
            "timestamp",
            "agent",
            "choice",
            "reason",
            "confidence",
            "parents",
            "evidence",
            "alternatives",
        ]
        writer.writerow(fields)
        for event in self._events.values():
            row = []
            for field in fields:
                value = event.get(field, "")
                if isinstance(value, list):
                    value = json.dumps(value, ensure_ascii=False)
                elif isinstance(value, str) and value.lstrip().startswith(
                    ("=", "+", "-", "@")
                ):
                    value = "'" + value
                row.append(value)
            writer.writerow(row)
        return output.getvalue()
