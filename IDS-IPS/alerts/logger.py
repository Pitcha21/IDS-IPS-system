import os
import json
from datetime import datetime

DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data")
EVENTS_FILE = os.path.join(DATA_DIR, "events.json")


def _ensure_storage():
    if not os.path.isdir(DATA_DIR):
        os.makedirs(DATA_DIR, exist_ok=True)

    if not os.path.isfile(EVENTS_FILE):
        with open(EVENTS_FILE, "w") as f:
            json.dump([], f, indent=4)


def _load_events():
    _ensure_storage()
    with open(EVENTS_FILE, "r") as f:
        try:
            return json.load(f)
        except json.JSONDecodeError:
            return []


def _save_events(events):
    with open(EVENTS_FILE, "w") as f:
        json.dump(events, f, indent=4)


def log_event(event_type, ip, info=""):
    """
    Simple logger: no score, no ML, ASCII clean.
    """
    events = _load_events()

    event = {
        "type": event_type,
        "ip": ip,
        "info": info,
        "timestamp": datetime.utcnow().isoformat() + "Z"
    }

    events.append(event)
    _save_events(events)

    print("[LOG] {} from {} | {}".format(event_type, ip, info))
