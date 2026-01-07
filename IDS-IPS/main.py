import os
import time
import subprocess
import sys
if os.geteuid() != 0:
    print("[-] This script must be run as root (sudo)")
    sys.exit(1)


BASE_DIR = "/home/server/IDS"
os.chdir(BASE_DIR)
def setup_firewall():
    print("[+] Setting up ipset + iptables blacklist")

    commands = [
        ["ipset", "create", "blacklist", "hash:ip", "timeout", "0"],
        ["iptables", "-I", "INPUT", "-m", "set", "--match-set", "blacklist", "src", "-j", "DROP"],
        ["iptables", "-I", "FORWARD", "-m", "set", "--match-set", "blacklist", "src", "-j", "DROP"],
    ]

    for cmd in commands:
        try:
            subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except subprocess.CalledProcessError:
            pass

    print("[OK] Firewall blacklist ready\n")
def launch(name, script_name):
    path = os.path.join(BASE_DIR, "detectors", script_name)
    if os.path.exists(path):
        print("[+] Starting " + name)
        subprocess.Popen(["python3", path], cwd=BASE_DIR)
    else:
        print("[-] Missing: " + path)

print("\n=== FULL IDS STARTED ===\n")

setup_firewall()

launch("File Monitor",      "filemonitor.py")
launch("Portscan Detector", "portscan.py")
launch("SSH Brute-force",   "ssh.py")
launch("Directory Access",  "directory.py")

print("\n[OK] All 4 detectors running")
print("[OK] Press Ctrl+C to stop everything\n")

try:
    while True:
        time.sleep(60)
except KeyboardInterrupt:
    print("\n[-] Full IDS stopped - goodbye")
    sys.exit(0)
