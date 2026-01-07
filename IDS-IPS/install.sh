

echo "============================="
echo "   IDS INSTALLATION SCRIPT   "
echo "============================="

echo "[1/6] Updating system..."
sudo apt update -y
sudo apt upgrade -y

echo "[2/6] Installing Python3, pip, and required packages..."
sudo apt install -y python3 python3-pip

pip3 install scapy flask requests

echo "[3/6] Enabling IP forwarding..."
sudo sysctl -w net.ipv4.ip_forward=1
sudo sed -i 's/#net.ipv4.ip_forward=1/net.ipv4.ip_forward=1/' /etc/sysctl.conf

echo "[4/6] Installing iptables-persistent..."
sudo apt install -y iptables-persistent

sudo netfilter-persistent save

echo "[5/6] Creating systemd service..."

IDS_PATH="/home/server/IDS/main.py"  

SERVICE_FILE="/etc/systemd/system/ids.service"

sudo bash -c "cat > $SERVICE_FILE" <<EOF
[Unit]
Description=Custom IDS Service
After=network.target

[Service]
ExecStart=/usr/bin/python3 $IDS_PATH
WorkingDirectory=$(dirname $IDS_PATH)
Restart=always
User=ubuntu

# Keep environment variable for Discord webhook (if set)
Environment=DISCORD_WEBHOOK_URL=\${DISCORD_WEBHOOK_URL}

[Install]
WantedBy=multi-user.target
EOF
echo "[6/6] Enabling and starting IDS service..."
sudo systemctl daemon-reload
sudo systemctl enable ids.service
sudo systemctl start ids.service

echo "===================================="
echo " IDS installation complete!"
echo " Service status:"
echo "   sudo systemctl status ids.service"
echo ""
echo " Logs (live):"
echo "   sudo journalctl -fu ids.service"
echo "===================================="
