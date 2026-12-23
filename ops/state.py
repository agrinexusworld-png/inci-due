"""Shared bookkeeping: when each source was last checked, and the public change log."""
import json
from datetime import date


def _load(path, default):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def _save(path, value):
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def mark_checked(root, zone, pending=False):
    path = root / "data" / "checked.json"
    state = _load(path, {"pending": []})
    state[zone] = date.today().isoformat()
    if pending and zone not in state["pending"]:
        state["pending"].append(zone)
    _save(path, state)


def log_change(root, items):
    path = root / "data" / "changelog.json"
    log, today = _load(path, []), date.today().isoformat()
    if log and log[0]["date"] == today:
        log[0]["items"] += [i for i in items if i not in log[0]["items"]]
    else:
        log.insert(0, {"date": today, "items": items})
    _save(path, log)
