#!/bin/bash
# Launch Template ke "User data" mein paste karo. YOUR_* values badal do.
set -e
export HOME=/root
dnf install -y nodejs unzip
mkdir -p /opt/lostfound
aws s3 cp s3://YOUR_BUCKET/app/lostfound-app.zip /tmp/app.zip --region ap-south-1
unzip -o /tmp/app.zip -d /opt/lostfound
cd /opt/lostfound
cat > .env <<'ENV'
PORT=3000
AWS_REGION=ap-south-1
S3_BUCKET=YOUR_BUCKET
DB_HOST=YOUR_RDS_ENDPOINT
DB_USER=admin
DB_PASS=YOUR_DB_PASSWORD
DB_NAME=lostfound
ENV
npm install --omit=dev
cat > /etc/systemd/system/lostfound.service <<'SVC'
[Unit]
Description=Campus Lost and Found
After=network.target

[Service]
WorkingDirectory=/opt/lostfound
ExecStart=/usr/bin/node server.js
Restart=always

[Install]
WantedBy=multi-user.target
SVC
systemctl daemon-reload
systemctl enable --now lostfound
