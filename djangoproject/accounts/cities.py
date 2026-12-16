"""Canonical city labels from constants/cities.json. Keep the list in step with helpers/cities.js."""

import json
from pathlib import Path

_CANONICAL = None
LOCATION_ERROR = "Pick a city from the suggestions."


def _labels():
    global _CANONICAL
    if _CANONICAL is None:
        path = Path(__file__).resolve().parents[2] / "constants" / "cities.json"
        labels = {}
        for name, region, country in json.loads(path.read_text(encoding="utf-8")):
            label = ", ".join(part for part in (name, region, country) if part)
            labels[label.casefold()] = label
        _CANONICAL = labels
    return _CANONICAL


def normalize_location(value):
    raw = " ".join((value or "").split())
    if not raw:
        return ""
    found = _labels().get(raw.casefold())
    if not found:
        raise ValueError(LOCATION_ERROR)
    return found
