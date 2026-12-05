import re

# the app's version as people see it: three numbers, the JS update counted in the third (docs/mobile-requirements.md
# «Версии и обновления»); apps before 1.0.1 sent the build's version with the update and the store's build numbers
_OLD = re.compile(r"^(\d+)\.(\d+)\.(\d+)(?:\+(\d+))?(?: \(\d+\))?$")


def version_label(raw: str) -> str:
    match = _OLD.match(raw)
    if not match:
        return re.sub(r" \(\d+\)$", "", raw)
    major, minor, patch, update = match.groups()
    return f"{major}.{minor}.{int(patch) + int(update or 0)}"


def update_label(runtime: str, number: int | None) -> str:
    # update 2 on build 1.0.0 is «1.0.2» in every store, in Hawk, the admin and the command line
    match = re.match(r"^(\d+)\.(\d+)\.(\d+)$", runtime)
    if not number or not match:
        return runtime
    major, minor, patch = match.groups()
    return f"{major}.{minor}.{int(patch) + number}"
