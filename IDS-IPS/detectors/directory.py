import os
import inotify.adapters
import inotify.constants
import socket
import time
import sys
import subprocess

sys.path.append("/home/server/IDS")
from firewall.ban import ban_ip
from alerts.logger import log_event
from alerts.discord import send_discord_alert, add_pending_whitelist
from config.loader import load_config


config = load_config()
whitelist = set(config.get("whitelist", []))


def get_server_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except:
        return "127.0.0.1"


def get_ignore_list():
    return {get_server_ip()}


IGNORE_PATHS = [
    "/home/server/IDS/data/"
]

BANNED = set()
grace_ips = {}

WATCH_MASK = (
    inotify.constants.IN_MODIFY |
    inotify.constants.IN_DELETE |
    inotify.constants.IN_DELETE_SELF |
    inotify.constants.IN_MOVED_FROM |
    inotify.constants.IN_MOVED_TO |
    inotify.constants.IN_ATTRIB |
    inotify.constants.IN_CREATE
)

PROTECTED = [
    "/etc/shadow",
    "/etc/passwd",
    "/etc/sudoers",
    "/root",
    "/root/.ssh",
    "/home/server/IDS/protected_test",
    "/etc/ssh"
]


print("[+] Directory Monitor SAFE + 10s grace period STARTED")


def check_new_login():
    try:
        line = os.popen("tail -1 /var/log/auth.log 2>/dev/null").read()
        if "Accepted password" in line or "Accepted publickey" in line:
            for part in line.split():
                if part.count(".") == 3 and part.replace(".", "").isdigit():
                    if part not in grace_ips:
                        grace_ips[part] = time.time()
                        print("[SAFE] New SSH login from " + part + " - 10s protection")
                    break
    except:
        pass


def get_attacker_ip():
    ssh_conn = os.environ.get("SSH_CONNECTION")
    if ssh_conn:
        return ssh_conn.split()[0]

    try:
        ip = os.popen("who | grep -v ':0' | tail -1 | awk '{print $5}'").read().strip().strip("()")
        if ip:
            return ip
    except:
        pass

    return "UNKNOWN"


def kick_attacker(ip):
    try:
        pids = subprocess.getoutput(
            f"ss -tnp | grep sshd | grep {ip} | awk '{{print $6}}' | cut -d',' -f2 | cut -d'=' -f2"
        ).split()

        for pid in pids:
            if pid.isdigit():
                os.kill(int(pid), 9)

        if pids:
            print(f"[KICK] SSH session(s) killed for {ip}")
    except:
        pass


def cleanup_path(path):

    try:
        if os.path.isfile(path):
            os.remove(path)
            print(f"[CLEANUP] Removed malicious file: {path}")
        elif os.path.isdir(path):
            subprocess.run(["rm", "-rf", path], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            print(f"[CLEANUP] Removed malicious directory: {path}")
    except Exception as e:
        print(f"[ERROR] Cleanup failed for {path}: {e}")


i = inotify.adapters.Inotify()

for p in PROTECTED:
    if os.path.isdir(p):
        i.add_watch(p, mask=WATCH_MASK)
    elif os.path.isfile(p):
        i.add_watch(os.path.dirname(p), mask=WATCH_MASK)


for event in i.event_gen(yield_nones=False):
    check_new_login()

    (_, types, path, filename) = event
    full = os.path.join(path, filename) if filename else path

    if not any(full.startswith(p) for p in PROTECTED):
        continue

    if any(full.startswith(p) for p in IGNORE_PATHS):
        continue

    ip = get_attacker_ip()
    now = time.time()

    if ip in grace_ips and now - grace_ips[ip] < 10:
        continue

    ignore_list = get_ignore_list()
    if ip in whitelist or ip in ignore_list or ip in BANNED:
        continue

    print(f"\n[CRITICAL] {ip} modified {full} -> BAN")

    cleanup_path(full)
    kick_attacker(ip)

    log_event("directory_attack", ip, full)
    send_discord_alert("Directory Attack Detected", f"IP: {ip}\nFile: {full}")
    add_pending_whitelist(ip)

    ban_ip(ip, "Protected directory modified")
    BANNED.add(ip)

    grace_ips = {k: v for k, v in grace_ips.items() if now - v < 15}
