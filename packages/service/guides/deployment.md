---
title: 'Deployment'
---

# Deployment

How to run Jeeves Server in production.

## Prerequisites

- **Node.js** ≥ 24.22.2 (the floor for every Jeeves component: the built-in SQLite in Node 24.16.0-24.18.0 left WAL files un-checkpointed)
- **Chrome or Chromium** — for PDF/DOCX export via Puppeteer
- **A domain** with HTTPS — required for Google OAuth and secure sharing
- **A reverse proxy** — Caddy, nginx, or similar (recommended)

### Bundled Dependencies

- **Mermaid CLI** — bundled as a direct dependency (`@mermaid-js/mermaid-cli`). No separate install needed.
- **PlantUML jar** — PlantUML's jar (1.2026.10, which also writes PDF), downloaded by the package's [install script](#install-scripts). Requires Java (JDK 11+) at runtime for local rendering.

## Installation

```bash
npm install -g --allow-scripts=@karmaniverous/jeeves-server @karmaniverous/jeeves-server
```

### Install scripts

npm 12 blocks the install scripts of every package that `--allow-scripts` doesn't name, and only warns about it. The server needs one: its own, which downloads the PlantUML jar. Use the flag on every install and update: npm replaces the package's folder each time, and the jar with it. npm 10 and 11 accept the flag, and run the scripts with or without it (later versions of 11 also list the scripts it doesn't name).

npm still lists two packages as blocked, and the server works without their scripts:

- `puppeteer` would download a Chrome of its own. The server uses only the one that `chromePath` names, so install Chrome or Chromium on the host and leave this script blocked. If `chromePath` names a Chrome that puppeteer downloaded, its folder (under `~/.cache/puppeteer/chrome` of the user who ran npm) carries the version: a newer one goes to another folder, and `chromePath` keeps naming the old one until you change it.
- `@turbodocx/html-to-docx` only prints a message.

If the server was installed without the flag, download the jar afterwards and restart the service:

```bash
node "$(npm root -g)/@karmaniverous/jeeves-server/scripts/download-plantuml.js"
```

Without the jar, SVG and PNG renders send the diagram's source to the configured PlantUML servers, then to the public one (plantuml.com), and local includes don't work. PDF and EPS exports aren't offered, and `server_render_diagram` refuses PlantUML. An SVG or PNG render that fails on the jar, for instance because Java is missing, goes to those servers too.

### The Claude plugin's packages

To serve the instance's Claude plugin, install its package and `@karmaniverous/jeeves` globally beside it, and set `publicUrl` ([The Claude plugin](claude-plugin.md)):

```bash
npm install -g @karmaniverous/jeeves-server-claude @karmaniverous/jeeves
```

Create your config file (see [Setup & Configuration](setup.md)):

```bash
# Example: JSON config (new path convention)
mkdir -p /etc/jeeves-server
cat > /etc/jeeves-server/config.json << 'EOF'
{
  "chromePath": "/usr/bin/chromium-browser",
  "auth": { "modes": ["keys"] },
  "keys": {
    "_internal": "your-random-hex-seed",
    "primary": "another-random-hex-seed"
  }
}
EOF
```

## Running the Server

### Direct

```bash
jeeves-server start --config /path/to/jeeves-server.config.json
```

The server listens on the configured port (default: 1934) on all interfaces.

### As a Windows Service (NSSM)

The CLI installs and manages the NSSM service directly:

```bash
jeeves-server service install --config "C:\\config\\jeeves-server\\config.json"
jeeves-server service start
jeeves-server service stop
jeeves-server service restart
jeeves-server service status
```

Or use NSSM directly:

```bash
nssm install JeevesServer "C:\\Program Files\\nodejs\\node.exe" "<global-npm-path>\\@karmaniverous\\jeeves-server\\dist\\src\\cli\\index.js" start --config "C:\\config\\jeeves-server.config.json"
nssm set JeevesServer AppDirectory "<working-dir>"
nssm set JeevesServer AppStdout "<log-dir>\\service.log"
nssm set JeevesServer AppStderr "<log-dir>\\service-error.log"
nssm set JeevesServer Start SERVICE_AUTO_START
nssm start JeevesServer
```

### As a systemd Service (Linux)

```ini
# /etc/systemd/system/jeeves-server.service
[Unit]
Description=Jeeves Server
After=network.target

[Service]
Type=simple
User=jeeves
ExecStart=/usr/bin/env jeeves-server start --config /etc/jeeves-server/config.json
Restart=on-failure
RestartSec=5
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable jeeves-server
sudo systemctl start jeeves-server
```

## Reverse Proxy

Running behind a reverse proxy is recommended for HTTPS termination, domain routing, and rate limiting.

### Caddy (simplest)

```
jeeves.example.com {
    reverse_proxy localhost:1934
}
```

Caddy automatically provisions and renews HTTPS certificates via Let's Encrypt.

### nginx

```nginx
server {
    listen 443 ssl http2;
    server_name jeeves.example.com;

    ssl_certificate /etc/letsencrypt/live/jeeves.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/jeeves.example.com/privkey.pem;

    location / {
        proxy_pass http://localhost:1934;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        client_max_body_size 10M;
    }
}

server {
    listen 80;
    server_name jeeves.example.com;
    return 301 https://$host$request_uri;
}
```

Behind a proxy, set `publicUrl` in the server config (e.g. `https://jeeves.example.com`); it's required whenever email, Google or OAuth login is configured, unless `trustProxyHeaders` is `true`. Login links, OAuth redirects, `share-for` links and the session cookie's `secure` flag use it; forwarding headers are ignored unless `trustProxyHeaders` is enabled. See [Public URL](./setup.md#public-url).

### The authorization server behind a proxy

With the [authorization server](./setup.md#authorization-server-apps-that-connect-without-a-key) on, apps such as claude.ai reach the server from the internet, so the proxy must pass these paths to it unchanged, along with `/mcp`:

- `/oauth2/*` (authorize, consent, token, revoke);
- `/.well-known/oauth-authorization-server` and `/.well-known/oauth-protected-resource/mcp` (the discovery documents).

Pass `OPTIONS` requests through too, and the CORS headers the server sends on `/mcp`, the discovery documents and the token and revoke endpoints: the proxy must add no CORS headers of its own and must not answer preflights itself. The Caddy and nginx examples above proxy every path and method unchanged, so they need nothing more; a proxy that routes by path needs these routes added. `publicUrl` must be the origin apps reach (`https://host[:port]`, no path): it is the issuer the discovery documents name.

### Admitting a client

An app the server doesn't admit (one that is neither in the release's known clients nor in `authorizationServer.clients.allow`) is refused with a page naming its `client_id`, and every authorize request writes one line to the service log:

```
OAuth client refused: "https://apps.example/oauth/client.json" (notAllowed)
OAuth client allowed: "https://claude.ai/oauth/mcp-oauth-client-metadata" (known)
```

To collect the IDs of refused apps, search the service log:

```bash
grep "OAuth client refused" /path/to/jeeves-server.log
```

and add those you trust to `authorizationServer.clients.allow` (they are added to the known clients). An allowed line names what admitted the app: `known`, `config` (`clients.allow`) or `static` (`clients.static`). A refused line's reason is:

- `notAllowed`: the app is not admitted; nothing was fetched.
- `redirect`: the app asked to send its answer to an address its metadata doesn't list.
- `metadata: <why>`: the app is admitted, but its metadata document couldn't be used. `<why>` is the fetch's reason: `address_refused` (its host is, or resolves to, a private address), `redirect <status>` (the host answered with a redirect, which is never followed), `http_status <status>` (any other status but 200; `http_status 403` is often a bot challenge in front of the host, such as Cloudflare's, which no server can pass), `too_large`, `timeout`, `network` (DNS, TLS or the connection failed), `invalid_metadata` (not JSON, or not a client metadata document) or `client_id_mismatch` (the document names another `client_id`). Only the reason and the status are logged, never what the host sent.

The `client_id` is written JSON-quoted and cut to 300 characters. A request with no usable `client_id` writes nothing.

## HTTPS

**HTTPS is required** when using Google OAuth — Google will not redirect to an HTTP callback URL (except `localhost`).

**HTTPS is strongly recommended** even with key-only auth, because keys appear in URL parameters.

## Health Checks

```bash
# No auth required
curl http://localhost:1934/health

# Detailed server status (no auth required)
curl http://localhost:1934/status
```

The `/status` endpoint returns version, uptime, connected services, export capabilities, and event schemas. It does not include event log entries: those come from `GET /api/events?limit=N`, which is only for insiders with no scopes configured (a machine key or insider session without `scopes`). Use `/health` for simple load balancer checks and `/status` for monitoring dashboards.

## Updating

```bash
# Update the global package (and, if installed, the Claude plugin's packages)
npm install -g --allow-scripts=@karmaniverous/jeeves-server @karmaniverous/jeeves-server@latest
npm install -g @karmaniverous/jeeves-server-claude @karmaniverous/jeeves

# Restart the service
jeeves-server service restart    # or: nssm restart JeevesServer / systemctl restart jeeves-server
```

The service reads the Claude plugin's packages, and jeeves-tools where it is installed, at start, so an update to any of them takes this restart too.

Two common updates take only their own package and this restart, with no release of jeeves-server. [The Claude plugin](claude-plugin.md#updating) guide gives each procedure, the range check that comes first, and who re-uploads what:

- **[Updating the general skills](claude-plugin.md#updating-the-general-skills):** `npm install -g @karmaniverous/jeeves@latest` (or the package in `claude.jeevesDir`, where set), then restart. Serves a new `jeeves-skills`.
- **[Updating the Claude plugin](claude-plugin.md#updating-the-claude-plugin):** check `npm view @karmaniverous/jeeves-server-claude@latest jeevesServer` names the running service, `npm install -g @karmaniverous/jeeves-server-claude@latest` (or the package in `claude.pluginDir`, where set), then restart. Serves both plugins at new versions. A release out of range leaves the instance serving no plugin at all.

An instance can also offer jeeves-tools to the people who manage instances: see [Offering jeeves-tools](claude-plugin.md#offering-jeeves-tools), and read who gets it before you install it.

## File Permissions

The server needs:

- **Read access** to any files you want to serve
- **Write access** to the config directory (for persisting auto-generated seeds to `config.json`) and the working directory for logs
- **Execute access** to Chrome/Chromium for PDF export
- **Execute access** to event handler commands

## Backups

Key files to back up:

- Your config file (`config.json`) — contains secrets, insider seeds, and key seeds
- Event queue files — `logs/event-queue.jsonl` + `logs/event-queue.cursor`
