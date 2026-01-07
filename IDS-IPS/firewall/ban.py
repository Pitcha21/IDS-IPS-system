import subprocess
import os
import json
from config.loader import load_config

config = load_config()
whitelist = [ip.strip() for ip in config.get("whitelist", [])]

BLACKLIST_FILE = "/home/server/IDS/data/blacklist.txt"
PENDING_FILE = "/home/server/IDS/data/pending_whitelist.json"


def add_pending_whitelist(ip: str):
    try:
        with open(PENDING_FILE, "r") as f:
            data = json.load(f)
    except:
        data = []

    if ip not in data:
        data.append(ip)

    os.makedirs(os.path.dirname(PENDING_FILE), exist_ok=True)
    with open(PENDING_FILE, "w") as f:
        json.dump(data, f, indent=4)


def ipset_exists(ip: str) -> bool:
    """Check if IP is already in ipset blacklist"""
    result = subprocess.run(
        ["ipset", "test", "blacklist", ip],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL
    )
    return result.returncode == 0


def ban_ip(ip: str, reason: str = "port scan"):
    ip = ip.strip()

    # Skip whitelist
    if ip in whitelist:
        print("[INFO] IP in whitelist, not banning:", ip)
        return

    # Already banned
    if ipset_exists(ip):
        return

    # Kill existing connections (important)
    subprocess.run(
        ["conntrack", "-D", "-s", ip],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL
    )
    subprocess.run(
        ["conntrack", "-D", "-d", ip],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL
    )

    # Add to ipset blacklist (instant kernel-level drop)
    subprocess.run(
        ["ipset", "add", "blacklist", ip],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL
    )

    # Save to blacklist.txt (persistence / logging)
    os.makedirs(os.path.dirname(BLACKLIST_FILE), exist_ok=True)
    if not os.path.exists(BLACKLIST_FILE) or ip not in open(BLACKLIST_FILE).read():
        with open(BLACKLIST_FILE, "a") as f:
            f.write(ip + "\n")

    # Add to pending whitelist (Discord / manual review)
    add_pending_whitelist(ip)

    print(f"[BANNED] {ip} blocked via ipset ({reason})")


def unban_ip(ip: str):
    ip = ip.strip()

    # Remove from ipset
    subprocess.run(
        ["ipset", "del", "blacklist", ip],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL
    )

    # Remove from blacklist.txt
    if os.path.exists(BLACKLIST_FILE):
        try:
            with open(BLACKLIST_FILE, "r") as f:
                lines = f.readlines()
            with open(BLACKLIST_FILE, "w") as f:
                for line in lines:
                    if line.strip() != ip:
                        f.write(line)
        except:
            pass

    # Remove from pending whitelist
    try:
        with open(PENDING_FILE, "r") as f:
            data = json.load(f)
        if ip in data:
            data.remove(ip)
            with open(PENDING_FILE, "w") as f:
                json.dump(data, f, indent=4)
    except:
        pass

    print(f"[UNBANNED] {ip} removed from ipset and blacklist")
