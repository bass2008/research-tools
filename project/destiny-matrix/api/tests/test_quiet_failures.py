"""docs/error-handling.md: a broad catch that keeps the failure to itself either signals or says why it need not."""
from __future__ import annotations

import ast
import re
from pathlib import Path

APP = Path(__file__).resolve().parents[1] / "app"
SIGNAL = re.compile(r"signals\.|failure\(|log\.|logger\.|logging\.|\.exception\(|remember\(|report|print\(|warn|_refused\(|raise")


def quiet_catches() -> list[str]:
    found = []
    for path in sorted(APP.rglob("*.py")):
        lines = path.read_text().splitlines()
        for node in ast.walk(ast.parse("\n".join(lines))):
            if not isinstance(node, ast.ExceptHandler):
                continue
            kinds = [] if node.type is None else node.type.elts if isinstance(node.type, ast.Tuple) else [node.type]
            names = {getattr(kind, "id", getattr(kind, "attr", "")) for kind in kinds}
            if node.type is not None and not names & {"Exception", "BaseException"}:
                continue
            handler = "\n".join(lines[node.lineno - 1:node.end_lineno])
            if "quiet:" in handler or SIGNAL.search("\n".join(lines[node.lineno:node.end_lineno])):
                continue
            found.append(f"{path.relative_to(APP.parent)}:{node.lineno}: {lines[node.lineno - 1].strip()}")
    return found


def test_no_broad_catch_swallows_a_failure_without_a_signal_or_a_reason():
    assert quiet_catches() == [], "signal it (signals.failure) or mark it «# quiet: why» — docs/error-handling.md"
