#!/usr/bin/env bash
set -euo pipefail
SOURCE=$1
WINDOWS_ROOT=$2
[[ $SOURCE == /mnt/* && $WINDOWS_ROOT == /mnt/* ]] || { echo 'Origem local inválida.'; exit 1; }
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl unzip git docker.io ffmpeg python3-venv build-essential libnss3 libatk-bridge2.0-0 libdrm2 libxkbcommon0 libxcomposite1 libxdamage1 libxrandr2 libgbm1 libasound2t64 fonts-liberation
if ! command -v node >/dev/null || (( $(node -p 'Number(process.versions.node.split(".")[0])') < 22 )); then
  curl -fsSL https://deb.nodesource.com/setup_22.x -o /tmp/mro-node.sh
  bash /tmp/mro-node.sh
  apt-get install -y nodejs
fi
id motionmro >/dev/null 2>&1 || useradd -m -s /bin/bash motionmro
usermod -aG docker motionmro
mkdir -p /opt/motionmro
# Copy source, never overwrite the private backend state in /home/motionmro.
cp -a "$SOURCE/." /opt/motionmro/
rm -f /opt/motionmro/.env
chown -R motionmro:motionmro /opt/motionmro
printf '[boot]\nsystemd=true\n' > /etc/wsl.conf
if ! systemctl is-system-running >/dev/null 2>&1 && [[ $(ps -p 1 -o comm=) != systemd ]]; then
  echo 'WSL preparado. Reinicie o Windows e execute INSTALAR novamente.'
  exit 1
fi
systemctl enable --now docker
runuser -u motionmro -- bash -c 'test -x ~/.bun/bin/bun || curl -fsSL https://bun.sh/install | bash'
if [[ ! -x /usr/local/bin/supabase ]]; then
  curl -fsSL https://github.com/supabase/cli/releases/download/v2.65.5/supabase_linux_amd64.tar.gz -o /tmp/mro-backend.tar.gz
  tar -xzf /tmp/mro-backend.tar.gz -C /usr/local/bin supabase
fi
STATE=/home/motionmro/.local/share/motionmro
install -d -o motionmro -g motionmro -m 700 "$STATE" "$STATE/puppeteer" "$STATE/uvr-models"
cd /opt/motionmro
systemctl stop motionmro-app motionmro-render motionmro-bridge 2>/dev/null || true
runuser -u motionmro -- env MRO_PUBLIC_AUTH_URL=http://localhost:8085 MRO_AUTH_EMAIL_CONFIRMATIONS=false node deploy/local.mjs install
runuser -u motionmro -- bash -c 'cd /opt/motionmro && ~/.bun/bin/bun install --frozen-lockfile'
runuser -u motionmro -- bash -c 'cd /opt/motionmro/render-server && PUPPETEER_CACHE_DIR=/home/motionmro/.local/share/motionmro/puppeteer npm ci --omit=dev && PUPPETEER_CACHE_DIR=/home/motionmro/.local/share/motionmro/puppeteer npx puppeteer browsers install chrome && npx --yes hyperframes@0.9.100 --help >/dev/null'
runuser -u motionmro -- python3 -m venv "$STATE/audio-env"
runuser -u motionmro -- "$STATE/audio-env/bin/pip" install --no-cache-dir torch torchaudio --index-url https://download.pytorch.org/whl/cpu
runuser -u motionmro -- "$STATE/audio-env/bin/pip" install --no-cache-dir 'yt-dlp[default]' 'audio-separator[cpu]>=0.48,<1'
runuser -u motionmro -- env PATH=/home/motionmro/.bun/bin:$PATH node deploy/windows/start.mjs build
# Native Windows downloader can read only this computer's browser session, with explicit user permission.
WIN_SCRIPT=$(wslpath -w "$WINDOWS_ROOT/source/deploy/windows/youtube.ps1")
printf '%s\n' "$WIN_SCRIPT" > "$STATE/youtube-script"
chown motionmro:motionmro "$STATE/youtube-script"
cat > /usr/local/bin/mro-ytdlp <<'WRAPPER'
#!/usr/bin/env bash
set -euo pipefail
OUT=$1
URL=$2
BROWSER=$3
SCRIPT=$(cat /home/motionmro/.local/share/motionmro/youtube-script)
export WSL_INTEROP="$(ls -t /run/WSL/*_interop 2>/dev/null | head -1)"
# wslpath gives a Windows UNC path; powershell passes arguments without a shell interpolation of the URL.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$SCRIPT" -Output "$(wslpath -w "$OUT")" -Url "$URL" -Browser "$BROWSER"
WRAPPER
chmod 755 /usr/local/bin/mro-ytdlp
cat > /usr/local/sbin/mro-local-firewall <<'FIREWALL'
#!/usr/bin/env bash
set -euo pipefail
for tool in iptables ip6tables; do
  $tool -N DOCKER-USER 2>/dev/null || true
  $tool -C DOCKER-USER -p tcp -m multiport --dports 54320:54329 -j REJECT 2>/dev/null || $tool -I DOCKER-USER 1 -p tcp -m multiport --dports 54320:54329 -j REJECT
done
FIREWALL
chmod 700 /usr/local/sbin/mro-local-firewall
for entry in 'app start' 'render render' 'bridge bridge'; do
  read -r SERVICE CMD <<< "$entry"
  cat > "/etc/systemd/system/motionmro-$SERVICE.service" <<SERVICE
[Unit]
Description=MotionMRO local $SERVICE
After=motionmro-db.service network-online.target
Requires=motionmro-db.service
[Service]
User=motionmro
Group=docker
WorkingDirectory=/opt/motionmro
Environment=PATH=$STATE/audio-env/bin:/home/motionmro/.bun/bin:/usr/local/bin:/usr/bin:/bin:/mnt/c/Windows/System32/WindowsPowerShell/v1.0
ExecStart=/usr/bin/node /opt/motionmro/deploy/windows/start.mjs $CMD
Restart=always
RestartSec=5
UMask=0077
[Install]
WantedBy=multi-user.target
SERVICE
 done
cat > /etc/systemd/system/motionmro-db.service <<SERVICE
[Unit]
Description=MotionMRO PostgreSQL local
After=docker.service
Requires=docker.service
[Service]
Type=oneshot
RemainAfterExit=yes
User=motionmro
Group=docker
ExecStartPre=+/usr/local/sbin/mro-local-firewall
ExecStart=/usr/local/bin/supabase --workdir $STATE/backend start
[Install]
WantedBy=multi-user.target
SERVICE
systemctl daemon-reload
/usr/local/sbin/mro-local-firewall
systemctl enable --now motionmro-db motionmro-app motionmro-render motionmro-bridge
for i in {1..90}; do curl -fsS http://127.0.0.1:8085/ >/dev/null && break || sleep 2; done
curl -fsS http://127.0.0.1:8085/ >/dev/null
printf '\nInstalação local pronta. Entre em http://localhost:8085\n'
