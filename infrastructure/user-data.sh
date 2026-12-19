#!/bin/bash
# EC2 user data for the hello-world API (Amazon Linux 2023).
# cloud-init runs this once, as root, on first boot.
# Output: /var/log/cloud-init-output.log
#
# The double-underscore placeholders below are filled in by hello-world-stack.ts
# at synth time.
set -euxo pipefail

APP_PORT="__APP_PORT__"
REPO_URL="__REPO_URL__"
APP_DIR="/opt/app"

# AL2023 ships Node.js as namespaced packages; nodejs24 installs /usr/bin/node-24.
dnf install -y git nodejs24

git clone "${REPO_URL}" "${APP_DIR}"
chown -R ec2-user:ec2-user "${APP_DIR}"

# The app has no dependencies and no lockfile, so there is nothing to npm install.

cat > /etc/systemd/system/hello-world.service <<UNIT
[Unit]
Description=Hello World Node.js API
Wants=network-online.target
After=network-online.target

[Service]
Type=simple
User=ec2-user
WorkingDirectory=${APP_DIR}
ExecStart=/usr/bin/node-24 server.js
Environment=NODE_ENV=production
Environment=PORT=${APP_PORT}
Restart=always
RestartSec=2

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable --now hello-world

# Smoke check: fail loudly in the cloud-init log if the API does not come up.
for attempt in $(seq 1 30); do
  if curl -fsS "http://localhost:${APP_PORT}/"; then
    echo
    echo "hello-world is up (attempt ${attempt})"
    exit 0
  fi
  sleep 2
done

echo "hello-world did not answer on port ${APP_PORT}" >&2
systemctl status hello-world --no-pager || true
journalctl -u hello-world --no-pager -n 50 || true
exit 1
