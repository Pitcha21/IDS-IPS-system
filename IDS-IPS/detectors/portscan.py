import time
import subprocess
import re
import os
import sys
import socket

BASE_DIR = "/home/server/IDS"
sys.path.append(BASE_DIR)

from config.loader import load_config
from alerts.logger import log_event
from alerts.discord import send_discord_alert, add_pending_whitelist
from firewall.ban import ban_ip

config = load_config()
whitelist = set(config.get("whitelist", []))
PORTSCAN_BAN = config.get("portscan_ban", True)
def get_server_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
    except Exception:
        ip = "127.0.0.1"
    finally:
        s.close()
    return ip
BANNED = set()
PENDING_WHITELIST = set()

print("[+] PORT SCAN DETECTOR STARTED")

ip_pattern = re.compile(r"IP ([0-9]+\.[0-9]+\.[0-9]+\.[0-9]+)")
def get_ignore_list():
    return {get_server_ip()}


def is_protected_ip(ip):
    ignore_list = get_ignore_list()
    if ip in whitelist:
        return True
    if ip in PENDING_WHITELIST:
        return True
    if ip in BANNED:
        return True
    if ip in ignore_list:
        return True
    if ip.startswith("127."):
        return True
    return False


while True:
    try:
        proc = subprocess.run(
            ["tcpdump", "-i", "any", "-c", "20", "-nn",
             "tcp[tcpflags] & (tcp-syn|tcp-rst) != 0"],
            capture_output=True,
            text=True,
            timeout=6
        )

        for line in proc.stdout.splitlines():
            m = ip_pattern.search(line)
            if not m:
                continue

            ip = m.group(1)
            if is_protected_ip(ip):
                continue

            print("[DETECTED] Scan from", ip)
            log_event("port_scan", ip, "tcpdump syn/rst scan")
            send_discord_alert(
                "PORT SCAN DETECTED",
                f"IP `{ip}` is scanning the server.\n"
                f"?? Type `!allow {ip}` to whitelist if it's you."
            )
            add_pending_whitelist(ip)
            if PORTSCAN_BAN:
                ban_ip(ip, "Port scan detected")

            BANNED.add(ip)

    except subprocess.TimeoutExpired:
        pass
    except Exception as e:
        print("[ERROR]", e)

    time.sleep(1)
