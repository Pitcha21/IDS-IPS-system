# IDS-IPS (Project Security)

Professional, educational intrusion detection and prevention reference implementation.

## Project overview

This repository implements a lightweight IDS (Intrusion Detection System) and IPS (Intrusion Prevention System) designed for hands-on learning, small labs, and demonstration environments. The system combines network and filesystem detectors with a policy-based response engine that can log, alert, and optionally block suspicious activity on a Linux host.

Primary components:
- detectors/ — detection modules (port scan, SYN flood, file/directory watchers, SSH activity)
- firewall/ — blocking operations (system commands to integrate with host firewall tooling)
- alerts/ — notification and logging handlers (console, file, Discord webhook integrations)
- dashboard/ — lightweight local UI for event visualization
- config/ — configuration and loader

## Key features

- Multi-vector detection: network (port scans, SYN flood) and host (file/directory modifications)
- Configurable thresholds and actions per-detection type
- Integration with system firewall tooling for blocking (iptables/ipset compatible approach)
- Alerting via logs and webhooks for rapid awareness
- Minimal dependencies and educational codebase for audits and extension

## High-level architecture

See `ids_ips/` in the repository root for module structure. At a high level:
- Detection: detectors watch network and filesystem activity and emit normalized events
- Decision: a centralized decision layer evaluates configured rules and thresholds
- Action: when a rule triggers, the system may block (via firewall integration), log, and emit alerts
- Visibility: events are written to JSON event stores and optionally displayed on the bundled dashboard

## Installation steps (Linux)

1. Clone the repository:
   git clone <repo-url>
2. Install system dependencies (example for Debian/Ubuntu):
   sudo apt-get update && sudo apt-get install -y python3 python3-venv ipset iptables inotify-tools
3. Create and activate a Python virtual environment:
   python3 -m venv venv
   source venv/bin/activate
4. Install Python dependencies:
   pip install -r requirements.txt
5. Review `config/settings.json` (or the project config file) to set thresholds and notification endpoints.

Note: this project assumes a Linux host with root capabilities for firewall operations during testing.

## How to run

- Start in a terminal inside the repository and activate the virtual environment.
- Run the main orchestrator (example):
  python main.py
- Use the `dashboard/` module to run the visualization (if provided), typically:
  cd dashboard && python app.py

Refer to `usage.txt` for detailed environment requirements, configuration, and safe testing practices.

## Security disclaimer

This software is an educational and reference implementation. Use it only in controlled lab environments. The project may execute privileged firewall commands; misuse or careless deployment can interrupt network connectivity or cause unintended blocking. The authors are not responsible for production deployment outcomes—do not run on critical infrastructure without proper review and containment.

## Target audience

- Students learning host- and network-based intrusion detection
- Recruiters and interviewers evaluating practical IDS/IPS knowledge
- Cybersecurity engineers seeking an auditable, minimal reference implementation

---

For full details on architecture, detection logic, threat modeling, and usage patterns, see `architecture.txt`, `detection_logic.txt`, `threat_model.txt`, and `usage.txt` in this project folder.