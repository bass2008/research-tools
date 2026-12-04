import re

# the app's version as people see it: three numbers, the JS update counted in the third (docs/mobile-requirements.md
# «Версии и обновления»); apps before 1.0.1 sent «1.0.0 (1)» or «1.0.0+7 (1)», with the store's build number
_OLD = re.compile(r"^(\d+)\.(\d+)\.(\d+)(?:\+(\d+))?(?: \(\d+\))?$")


def version_label(raw: str) -> str:
    match = _OLD.match(raw)
    if not match:
        return re.sub(r" \(\d+\)$", "", raw)
    major, minor, patch, update = match.groups()
    return f"{major}.{minor}.{int(patch) + int(update or 0)}"
