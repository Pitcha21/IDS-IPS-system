import re
import time
import threading
from collections import deque
import os
import sys
import socket
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from firewall.ban import ban_ip
from alerts.discord import send_discord_alert, add_pending_whitelist, remove_pending_whitelist
from alerts.logger import log_event
from config.loader import load_config
config = load_config()
SSH_THRESHOLD = config.get("ssh_fail_threshold", 3)
TIME_WINDOW = 60  
whitelist = set(config.get("whitelist", []))  
PENDING_WHITELIST = set()
try:
    SERVER_IP = socket.gethostbyname(socket.gethostname())
except:
    SERVER_IP = None
BANNED = set()
ssh_failures = {}

AUTH_LOG_PATH = "/var/log/auth.log"


def is_protected_ip(ip: str) -> bool:
    if ip == SERVER_IP:
        return True
    if ip.startswith("127."):
        return True
    if ip in whitelist:
        return True
    return False


def record_ssh_fail(ip: str):
    if is_protected_ip(ip):
        print(f"[INFO] Ignored protected IP: {ip}")
        return
    if ip in PENDING_WHITELIST:
        print(f"[INFO] blocked and waiting for admin aprovale IP: {ip}")
        return

    now = time.time()
    if ip not in ssh_failures:
        ssh_failures[ip] = deque()

    ssh_failures[ip].append(now)
    while ssh_failures[ip] and now - ssh_failures[ip][0] > TIME_WINDOW:
        ssh_failures[ip].popleft()

    if len(ssh_failures[ip]) >= SSH_THRESHOLD and ip not in BANNED:
        print(f"[ALERT] SSH brute-force detected: {ip}")
        send_discord_alert(
            "SSH Brute Force Detected",
            f"IP `{ip}` exceeded {SSH_THRESHOLD} failed SSH login attempts.\n"
            f"Admin can temporarily whitelist via `!allow {ip}`"
        )
        add_pending_whitelist(ip)
        PENDING_WHITELIST.add(ip)
        log_event("ssh_bruteforce", ip, "SSH brute-force detected")
        ban_ip(ip, "SSH brute-force attack")
        BANNED.add(ip)
        ssh_failures[ip].clear()


def parse_auth_log():
    patterns = [
        re.compile(r"Failed password for .* from (\d+\.\d+\.\d+\.\d+)"),
        re.compile(r"Invalid user .* from (\d+\.\d+\.\d+\.\d+)"),
        re.compile(r"authentication failure.*rhost=(\d+\.\d+\.\d+\.\d+)")
    ]
    with open(AUTH_LOG_PATH, "r") as log:
        log.seek(0, os.SEEK_END) 

        while True:
            line = log.readline()
            if not line:
                time.sleep(0.2)
                continue

            for pattern in patterns:
                m = pattern.search(line)
                if m:
                    ip = m.group(1)
                    record_ssh_fail(ip)
                    break


def start_ssh_detector():
    t = threading.Thread(target=parse_auth_log, daemon=True)
    t.start()


def allow_ip(ip: str):
    ip = ip.strip()
    if ip in BANNED:
        BANNED.remove(ip)
    if ip in PENDING_WHITELIST:
        PENDING_WHITELIST.remove(ip)
        remove_pending_whitelist(ip)
    print(f"[WHITELIST] IP {ip} allowed temporarily.")
if __name__ == "__main__":
    print("[+] SSH detector running...")
    start_ssh_detector()
    while True:
        time.sleep(1)
