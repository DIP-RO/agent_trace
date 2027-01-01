import json
import subprocess
import unittest
from pathlib import Path
from shutil import which
from types import SimpleNamespace

from dipropaul_agenttrace import AgentTrace, wrap_model, wrap_tool

JS_ROOT = Path(__file__).resolve().parents[2] / "js"
INPUT = {"agent": "A", "choice": "read", "reason": "policy"}


class TraceTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.t = t = AgentTrace(trace_id="case")
        self.a = t.record_retrieval(
            INPUT, [SimpleNamespace(metadata={"source": "doc"}, page_content="private")]
        )
        self.b = t.follow(self.a, **{**INPUT, "agent": "B", "confidence": 0})
        self.c = t.agent("C")(
            choice="check", reason="verify", parents=[self.a], confidence=0.8
        )
        self.d = t.record(**INPUT, parents=[self.b, self.c], alternatives=["wait"])
        self.other = t.record(INPUT)

    def test_atomic(self):
        for bad in [
            {"confidence": True},
            {"confidence": -1},
            {"parents": [self.a] * 2},
            {"parents": ["missing"]},
            {"evidence": [1]},
        ]:
            with self.assertRaises((ValueError, TypeError)):
                self.t.record_many([INPUT, {**INPUT, **bad}])
        self.assertEqual(self.t.size, 5)

    def test_restore(self):
        state = self.t.to_json()
        fork = AgentTrace.fromJSON(json.loads(json.dumps(state)))
        self.assertEqual(state, fork.toJSON())
        self.assertNotIn("private", str(state))
        for patch in [
            {"timestamp": "bad"},
            {"parents": [self.a]},
            {"id": ""},
            {"confidence": float("nan")},
        ]:
            with self.assertRaises(ValueError):
                AgentTrace.from_json(
                    {**state, "decisions": [{**state["decisions"][0], **patch}]}
                )
        with self.assertRaises(ValueError):
            AgentTrace.from_json({**state, "decisions": state["decisions"] * 2})

    def test_isolation(self):
        self.t.parents(self.b)[0]["evidence"].clear()
        self.assertEqual(self.t.provenance(self.d)[0]["source"], "doc")
        self.assertEqual(self.t.path(self.other, self.d), [])
        self.assertEqual(self.t.depth(self.d), 2)
        self.assertEqual(len(self.t.source_impact("doc")["indirect"]), 3)
        self.assertEqual(len(self.t.without_evidence(inherited=True)), 1)
        self.assertEqual(
            self.t.snapshot_many([self.b, self.c])["decisions"], self.t.find()[:3]
        )
        with self.assertRaises(AssertionError):
            self.t.assert_decision(self.a, {"choice": "wrong"})

    async def test_replay(self):
        async def update(event, parents):
            return {"choice": "+".join(p["choice"] for p in parents)}

        outcome = await self.t.counterfactual(
            self.a, {"choice": "ok"}, update, to=self.d
        )
        self.assertEqual(outcome["visited"], [self.a, self.b, self.c, self.d])
        variant = AgentTrace.from_json(outcome["snapshot"])
        variant.assert_decision(self.d, {"choice": "ok+ok"})
        self.assertEqual(len(variant.diff(self.t.to_json())["changed"]), 4)
        self.t.assert_decision(self.d, {"choice": "read"})
        with self.assertRaises(ValueError):
            await self.t.replay(self.b, update, to=self.other)
        with self.assertRaises(ValueError):
            await self.t.counterfactual(self.a, {"parents": []})

    async def test_replay_side_effect_policy(self):
        async def blocked(event, parents, context):
            context.side_effect("email", lambda: "sent")

        with self.assertRaises(RuntimeError):
            await self.t.replay(self.a, blocked)
        result = await self.t.replay(
            self.a,
            lambda event, parents, context: {"reason": context.side_effect("email")},
            opts={"mode": "recorded", "effects": {"email": "recorded response"}},
        )
        self.assertEqual(result["changes"][0]["after"]["reason"], "recorded response")

    async def test_redaction(self):
        t = AgentTrace(redact=lambda s: s.replace("secret", "hidden"))
        key = t.record(**{**INPUT, "reason": "secret"})
        result = await t.counterfactual(key, {"choice": "secret"})
        self.assertNotIn("secret", str(result))

    async def test_workflows(self):
        async def call(value, config):
            return value + config["n"]

        run = await self.t.invoke(INPUT, SimpleNamespace(ainvoke=call), 2, {"n": 3})
        self.assertEqual(run["result"], 5)
        self.assertGreaterEqual(run["durationMs"], 0)
        result = await self.t.run(INPUT, lambda key: self.t.follow(key, INPUT))
        self.assertEqual(self.t.parents(result["result"])[0]["id"], result["id"])
        with self.assertRaises(ZeroDivisionError):
            await self.t.run(INPUT, lambda key: 1 / 0)

    async def test_framework_adapters(self):
        async def ainvoke(self, value):
            return value.upper()

        model = wrap_model(
            self.t,
            type("Model", (), {"ainvoke": ainvoke})(),
            input=lambda value, args: {"agent": "model", "choice": "invoke", "reason": "test"},
        )
        self.assertEqual(await model("hello"), "HELLO")
        tool = wrap_tool(
            self.t,
            lambda value: value + 1,
            input={"agent": "tool", "choice": "run", "reason": "test"},
        )
        self.assertEqual(tool(2), 3)

    @unittest.skipUnless(
        which("node") and (JS_ROOT / "index.js").exists(),
        "Requires repository and Node",
    )
    def test_node_parity(self):
        a, b, c, d = self.a, self.b, self.c, self.d
        calls = {
            "edges": [],
            "handoffs": [],
            "handoffStats": [],
            "agentStats": [],
            "summary": [],
            "levels": [],
            "roots": [],
            "leaves": [],
            "reviewQueue": [{"includeUnscored": True}],
            "sourceImpact": ["doc"],
            "bySource": ["doc"],
            "search": ["policy"],
            "withoutEvidence": [{"inherited": True}],
            "snapshotMany": [[b, c]],
            "get": [a],
            "find": [{"maxConfidence": 0.5}],
            "latest": ["A"],
            "parents": [d],
            "siblings": [c],
            "commonAncestors": [b, c],
            "path": [a, d],
            "children": [a],
            "descendants": [a],
            "impact": [a],
            "depth": [d],
            "longestPath": [d],
            "snapshot": [d],
            "lineage": [d],
            "explain": [d],
            "provenance": [d],
            "toMermaid": [d],
            "toJSON": [],
            "diff": [self.t.snapshot(b)],
        }
        js = """
        const {AgentTrace}=require('.');
        const {state,calls}=JSON.parse(require('fs').readFileSync(0,'utf8'));
        const t=AgentTrace.fromJSON(state);
        const results=Object.fromEntries(Object.entries(calls).map(([name,args])=>[name,t[name](...args)]));
        console.log(JSON.stringify({results,methods:Object.getOwnPropertyNames(AgentTrace.prototype)}));
        """
        response = json.loads(
            subprocess.check_output(
                ["node", "-e", js],
                cwd=JS_ROOT,
                input=json.dumps({"state": self.t.to_json(), "calls": calls}),
                text=True,
            )
        )
        for name in response["methods"]:
            if name != "constructor":
                self.assertTrue(hasattr(self.t, name), name)
        for name, args in calls.items():
            with self.subTest(name=name):
                self.assertEqual(
                    getattr(self.t, name)(*args), response["results"][name]
                )
        self.assertEqual(
            AgentTrace.from_json(response["results"]["toJSON"]).to_json(),
            self.t.to_json(),
        )
