import os
import sys
import subprocess
import socket
import inotify.adapters
import inotify.constants

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from firewall.ban import ban_ip
from alerts.logger import log_event
from alerts.discord import send_discord_alert
from config.loader import load_config
from config.loader import SYSTEM_WRITE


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


ignore_list = {
    "127.0.0.1",
    get_server_ip(),
    "10.189.30.179",
    "192.168.1.9",
    "192.168.1.4"
}


WATCHED = [
    "/etc",
    "/var/www",
    "/home/server"
]


IDS_DATA_PATHS = [
    "/home/server/IDS/data/",
    "/home/server/IDS/logs/",
    "/home/server/IDS/tmp/"
]


IGNORE_FILENAMES = [
    "ld.so.cache", ".swp", ".tmp", ".lock", "journal", ".nfs", "apt", "dpkg"
]

BANNED = set()


def cleanup_file(path):
    try:
        if os.path.isfile(path):
            os.remove(path)
            print(f"[CLEANUP] Removed malicious file: {path}")
        elif os.path.isdir(path):
            subprocess.run(
                ["rm", "-rf", path],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL
            )
            print(f"[CLEANUP] Removed malicious directory: {path}")
    except Exception as e:
        print(f"[ERROR] Cleanup failed for {path}: {e}")


def kick_attacker(ip):

    try:
        pids = subprocess.getoutput(
            f"ss -tnp | grep sshd | grep {ip} | "
            "awk '{print $6}' | cut -d',' -f2 | cut -d'=' -f2"
        ).split()

        for pid in pids:
            if pid.isdigit():
                os.kill(int(pid), 9)

        if pids:
            print(f"[KICK] SSH session(s) killed for {ip}")
    except:
        pass


def get_attacker_ip():
    ssh_conn = os.environ.get("SSH_CONNECTION", "")
    if ssh_conn:
        return ssh_conn.split()[0]

    try:
        res = subprocess.run(
            "who | awk '{print $5}' | tr -d \"()\"",
            shell=True,
            text=True,
            stdout=subprocess.PIPE
        ).stdout.strip()
        if res.count(".") == 3:
            return res
    except:
        pass

    try:
        res = subprocess.run(
            "ss -tnp | grep sshd | awk '{print $5}' | cut -d\":\" -f1 | head -1",
            shell=True,
            text=True,
            stdout=subprocess.PIPE
        ).stdout.strip()
        if res.count(".") == 3:
            return res
    except:
        pass

    return "UNKNOWN_IP"


def add_recursive_watch(inotify_obj, base):
    for root, dirs, files in os.walk(base):
        try:
            inotify_obj.add_watch(
                root,
                mask=(
                    inotify.constants.IN_CREATE |
                    inotify.constants.IN_DELETE |
                    inotify.constants.IN_MODIFY
                )
            )
        except:
            continue


def start_file_monitor():
    print("[+] File Monitor Started")

    i = inotify.adapters.Inotify()

    for p in WATCHED:
        if os.path.exists(p):
            add_recursive_watch(i, p)

    while True:
        try:
            for event in i.event_gen(yield_nones=False, timeout_s=1):

                (_, types, path, filename) = event
                full = os.path.join(path, filename)

                if any(bad in filename for bad in IGNORE_FILENAMES):
                    continue

                if SYSTEM_WRITE and any(full.startswith(p) for p in IDS_DATA_PATHS):
                    continue

                ip = get_attacker_ip()

                if ip in ignore_list or ip in whitelist or ip in BANNED:
                    continue
                print(f"[CRITICAL] {ip} modified {full} -> BAN")
                cleanup_file(full)
                kick_attacker(ip)
                log_event("file_change", ip, full)
                send_discord_alert(
                    "File Modification Detected",
                    f"Attacker IP: {ip}\nFile: {full}"
                )
                ban_ip(ip, "Unauthorized file modification")
                BANNED.add(ip)

        except KeyboardInterrupt:
            print("\n[-] File Monitor stopped.")
            break

        except Exception as e:
            print(f"[ERROR] FileMonitor crashed: {e}")


if __name__ == "__main__":
    start_file_monitor()
