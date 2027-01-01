"""Inspect saved AgentTrace snapshots without running application code."""

import argparse
import json
import sys

from .trace import AgentTrace


def main(argv=None):
    parser = argparse.ArgumentParser(prog="agenttrace", description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    for name in ("summary", "audit", "explain", "export"):
        sub = commands.add_parser(name)
        sub.add_argument("snapshot", help="JSON snapshot file or - for stdin")
        if name == "audit":
            sub.add_argument("--min-confidence", type=float, default=0.5)
            sub.add_argument("--require-score", action="store_true")
            sub.add_argument("--inherited", action="store_true")
        elif name == "explain":
            sub.add_argument("id")
        elif name == "export":
            sub.add_argument("format", choices=["csv", "jsonl", "mermaid"])
    args = parser.parse_args(argv)
    try:
        trace = (
            AgentTrace.loads(sys.stdin.read())
            if args.snapshot == "-"
            else AgentTrace.load(args.snapshot)
        )
        if args.command == "summary":
            print(json.dumps(trace.summary()))
        elif args.command == "audit":
            report = trace.audit(
                min_confidence=args.min_confidence,
                require_score=args.require_score,
                inherited=args.inherited,
            )
            print(json.dumps(report))
            return 0 if report["passed"] else 1
        elif args.command == "explain":
            print(trace.explain(args.id))
        else:
            render = {
                "csv": trace.to_csv,
                "jsonl": trace.to_jsonl,
                "mermaid": trace.to_mermaid,
            }
            sys.stdout.write(render[args.format]())
    except (OSError, ValueError, TypeError) as exc:
        parser.error(str(exc))
    return 0
