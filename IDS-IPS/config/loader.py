
import json
import os

CONFIG_PATH = os.path.join(os.path.dirname(__file__), "settings.json")
SYSTEM_WRITE = True

def load_config():
    try:
        with open(CONFIG_PATH, "r") as f:
            return json.load(f)
    except Exception as e:
        print("[ERROR] Cannot load settings.json:", e)
        return {}
