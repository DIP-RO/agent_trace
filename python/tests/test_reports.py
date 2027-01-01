import csv
import io
import json
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch

from dipropaul_agenttrace import AgentTrace
from dipropaul_agenttrace.cli import main


class ReportTests(unittest.TestCase):
    def setUp(self):
        self.t = t = AgentTrace(trace_id="demo")
        self.a = t.record(
            agent="A",
            choice="check",
            reason="policy",
            confidence=0.5,
            evidence=["π", "π"],
        )
        self.b = t.follow(
            self.a, agent="B", choice=" =1+1", reason="one,\ntwo", confidence=0
        )
        self.c = t.record(
            agent="C", choice="review", reason="check", evidence=["π", "doc"]
        )

    def test_json(self):
        self.assertEqual(AgentTrace.loads(self.t.dumps()).to_json(), self.t.to_json())
        with self.assertRaises(TypeError):
            AgentTrace.loads('{"version":1,"traceId":"x","decisions":[null]}')

    def test_atomic_save(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "snapshot.json"
            self.t.save(path)
            self.assertEqual(AgentTrace.load(path).to_json(), self.t.to_json())
            with patch("os.replace", side_effect=OSError), self.assertRaises(OSError):
                AgentTrace().save(path)
            self.assertEqual(list(Path(folder).iterdir()), [path])
            self.assertEqual(AgentTrace.load(path).trace_id, "demo")

    def test_fork(self):
        t = AgentTrace(redact=lambda s: "safe:" + s)
        key = t.record(agent="A", choice="test", reason="check")
        fork = t.fork([key])
        self.assertEqual(fork.to_json(), t.to_json())
        fork.follow(key, agent="B", choice="test", reason="check")
        self.assertEqual(fork.latest()["agent"], "safe:B")
        self.assertEqual(t.size, 1)
        self.assertEqual(self.t.fork([self.b]).size, 2)

    def test_filter(self):
        self.assertEqual(
            self.t.query(
                agent="B", leaves_only=True, min_confidence=0, max_confidence=0
            ),
            [self.t.get(self.b)],
        )
        self.assertEqual(
            self.t.query(source="π", leaves_only=True), [self.t.get(self.c)]
        )
        with self.assertRaises(ValueError):
            self.t.query(min_confidence=1, max_confidence=0)
        self.assertEqual(
            self.t.source_stats(),
            [{"source": "π", "decisions": 2}, {"source": "doc", "decisions": 1}],
        )

    def test_audit(self):
        report = self.t.audit(require_score=True)
        self.assertEqual(
            report["findings"],
            [
                {"id": self.b, "issues": ["missing_evidence", "low_confidence"]},
                {"id": self.c, "issues": ["missing_confidence"]},
            ],
        )
        with self.assertRaises(AssertionError):
            self.t.assert_quality()
        self.assertTrue(
            self.t.assert_quality(inherited=True, min_confidence=0)["passed"]
        )
        with self.assertRaises(ValueError):
            self.t.audit(min_confidence=True)

    def test_exports(self):
        rows = list(csv.DictReader(io.StringIO(self.t.to_csv())))
        self.assertEqual(rows[1]["choice"], "' =1+1")
        self.assertEqual(rows[1]["reason"], "one,\ntwo")
        self.assertEqual(json.loads(rows[0]["evidence"]), ["π", "π"])
        self.assertEqual(
            [json.loads(line) for line in self.t.to_jsonl().splitlines()], self.t.find()
        )

    def test_cli(self):
        for args, status, expected in [
            (["summary", "-"], 0, "decisions"),
            (["explain", "-", self.a], 0, "policy"),
            (["audit", "-"], 1, "low_confidence"),
            (["export", "-", "mermaid"], 0, "flowchart"),
            (["export", "-", "jsonl"], 0, "timestamp"),
            (["export", "-", "csv"], 0, "id,timestamp"),
        ]:
            with (
                patch("sys.stdin", io.StringIO(self.t.dumps())),
                redirect_stdout(io.StringIO()) as output,
            ):
                self.assertEqual(main(args), status)
                self.assertIn(expected, output.getvalue())
        with (
            patch("sys.stdin", io.StringIO("broken")),
            redirect_stderr(io.StringIO()),
            self.assertRaises(SystemExit) as caught,
        ):
            main(["summary", "-"])
        self.assertEqual(caught.exception.code, 2)
