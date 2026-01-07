import os
import json
import requests
from config.loader import load_config
from firewall.ban import unban_ip  
config = load_config()
WEBHOOK = config.get("discord_webhook", "").strip()

PENDING_FILE = os.path.join(os.path.dirname(__file__), "../data/pending_whitelist.json")
WHITELIST_FILE = os.path.join(os.path.dirname(__file__), "../data/whitelist.json")


def send_discord_alert(title: str, message: str) -> bool:
    """Send an alert via Discord webhook (ASCII-safe)."""
    if not WEBHOOK:
        print(f"[WARNING] Discord webhook not configured: {title}")
        return False

    safe_title = title.encode("ascii", errors="ignore").decode()
    safe_message = message.encode("ascii", errors="ignore").decode()

    payload = {
        "embeds": [
            {
                "title": safe_title,
                "description": safe_message,
                "color": 16711680
            }
        ]
    }

    try:
        r = requests.post(WEBHOOK, json=payload, timeout=5)
        if r.status_code not in (200, 204):
            print(f"[ERROR] Discord webhook failed ({r.status_code}): {r.text}")
            return False
        return True
    except requests.exceptions.RequestException as e:
        print(f"[ERROR] Discord alert exception: {e}")
        return False


def load_json_file(path):
    try:
        with open(path, "r") as f:
            return json.load(f)
    except:
        return []


def save_json_file(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(data, f, indent=4)


def add_pending_whitelist(ip: str):
    """Add an IP to pending whitelist."""
    data = load_json_file(PENDING_FILE)
    if ip not in data:
        data.append(ip)
        save_json_file(PENDING_FILE, data)


def remove_pending_whitelist(ip: str):

    pending = load_json_file(PENDING_FILE)
    if ip in pending:
        pending.remove(ip)
        save_json_file(PENDING_FILE, pending)

    whitelist = load_json_file(WHITELIST_FILE)
    if ip not in whitelist:
        whitelist.append(ip)
        save_json_file(WHITELIST_FILE, whitelist)

    # Remove firewall ban & internal memory
    unban_ip(ip)
    print(f"[INFO] IP {ip} fully unbanned and added to whitelist")
    send_discord_alert("Whitelist Updated", f"IP `{ip}` added to whitelist and unbanned")
