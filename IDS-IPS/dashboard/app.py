import os
import json
from flask import Flask, jsonify, send_from_directory, request
import logging
app = Flask(__name__)

BASE_DIR = os.path.abspath(os.path.dirname(os.path.dirname(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
EVENTS_FILE = os.path.join(DATA_DIR, "events.json")
BLACKLIST_FILE = os.path.join(DATA_DIR, "blacklist.txt")
DASHBOARD_DIR = os.path.dirname(__file__)

def ensure_storage():
    os.makedirs(DATA_DIR, exist_ok=True)
    if not os.path.isfile(EVENTS_FILE):
        with open(EVENTS_FILE, "w") as f:
            json.dump([], f, indent=4)
    if not os.path.isfile(BLACKLIST_FILE):
        with open(BLACKLIST_FILE, "w") as f:
            f.write("")

@app.route("/events")
def get_events():
    ensure_storage()
    try:
        with open(EVENTS_FILE, "r") as f:
            events = json.load(f)
    except:
        events = []
    return jsonify(events), 200

@app.route("/blacklist")
def get_blacklist():
    ensure_storage()
    try:
        with open(BLACKLIST_FILE, "r") as f:
            ips = [ip.strip() for ip in f if ip.strip()]
    except:
        ips = []
    return jsonify({"banned_ips": ips}), 200

@app.route("/unban", methods=["POST"])
def unban_ip():
    data = request.json
    ip = data.get("ip")
    if not ip: return jsonify({"error": "No IP provided"}), 400
    try:
        with open(BLACKLIST_FILE, "r") as f:
            lines = f.readlines()
        lines = [l for l in lines if l.strip() != ip]
        with open(BLACKLIST_FILE, "w") as f:
            f.writelines(lines)
        os.system(f"iptables -D INPUT -s {ip} -j REJECT")
        return jsonify({"status": f"{ip} unbanned"}), 200
    except Exception as e:
        return jsonify({"error": str(e)}), 500

@app.route("/dashboard")
def dashboard_page():
    return send_from_directory(DASHBOARD_DIR, "index.html")

@app.route("/<path:filename>")
def static_files(filename):
    return send_from_directory(DASHBOARD_DIR, filename)

@app.route("/")
def home():
    return jsonify({
        "status": "running",
        "dashboard": "/dashboard",
        "api": {
            "events": "/events",
            "blacklist": "/blacklist",
            "unban": "/unban"
        }
    }), 200

log = logging.getLogger('werkzeug')
log.setLevel(logging.ERROR)
if __name__ == "__main__":
    ensure_storage()
    print("?? Advanced IDS Dashboard: http://0.0.0.0:8080/dashboard")
    app.run(host="0.0.0.0", port=8080)

