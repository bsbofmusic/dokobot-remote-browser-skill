# Dokobot Remote Browser Skill

A clean, reusable Agent skill for using a **remote real browser** through **Dokobot CLI over SSH**.

The controller does not scrape from its own IP. It asks a browser host to run `dokobot read --local`, and receives rendered Markdown back over SSH.

```text
Agent / controller
  └─ SSH / Tailscale SSH
      └─ Browser host
          ├─ Dokobot CLI
          ├─ Dokobot native bridge
          └─ Chrome / Edge / Brave / Arc + logged-in session
```

## JTBD

Use this pattern when an Agent needs to:

- search the web from a stable, trusted browser environment;
- read JavaScript-heavy pages as rendered text;
- reuse existing login/cookie/session state without sharing passwords with the Agent;
- bypass poor VPS search quality, bot-detection, geolocation, or IP reputation issues;
- keep browser execution on a long-lived desktop while the Agent runs elsewhere.

The job is not “remote desktop”. The job is **remote browser reading**: a command in, clean Markdown out.

## Boundary conditions

This works when all of these are true:

### Controller side

- Can reach the browser host over SSH, VPN, private network, or Tailscale.
- Has an SSH client or library, for example `ssh`, `ssh2`, Paramiko, Fabric, etc.
- Stores host credentials or SSH keys outside prompts and repositories.

### Browser host side

- Has an SSH server / remote command entrypoint.
  - Windows: OpenSSH Server or Tailscale SSH.
  - macOS/Linux: `sshd` or equivalent.
- Has Node.js/npm and `@dokobot/cli` installed.
- `dokobot` is available in the non-interactive SSH shell `PATH`.
- Has a supported browser installed: Chrome, Edge, Brave, or Arc.
- Has the Dokobot browser extension installed.
- Has the Dokobot native bridge installed and connected:

```bash
dokobot install-bridge
```

- The target browser session is alive enough for the bridge to respond.
- The user profile/cookies needed for logged-in pages exist on that browser host.

### Network / security

- Do not expose Chrome DevTools ports publicly.
- Prefer private networking: Tailscale, WireGuard, private LAN, or a locked-down SSH bastion.
- Treat the browser host as a privileged machine: the Agent can read whatever that browser session can read.
- Keep credentials in env vars, secret files, or vaults. Never commit them.

## Non-goals

This skill is not for:

- clicking through complex multi-step workflows;
- CAPTCHA solving;
- bypassing per-site authorization or anti-abuse rules;
- high-concurrency crawling;
- replacing browser automation frameworks like Playwright when DOM-level actions are required.

## Core commands

Health check:

```bash
dokobot --version
dokobot doko list
```

Read a page through the remote browser:

```bash
dokobot read --local "https://example.com"
```

Search by reading a rendered search-results page:

```bash
dokobot read --local "https://www.google.com/search?q=RAG+pipeline+best+practices&num=10&hl=en&gl=us"
```

`dokobot search` may require Dokobot cloud/API configuration. For local, free, browser-backed search, prefer `dokobot read --local <search-url>`.

## Agent workflow

1. Load `SKILL.md`.
2. Run a health check on the browser host.
3. Build a search URL or target URL.
4. SSH into the browser host and execute `dokobot read --local`.
5. Parse the Markdown response.
6. Deep-read selected results with more `dokobot read --local` calls.
7. Fall back to another search tool only when the bridge, browser, or SSH path is down.

## Example SSH command

```bash
ssh user@browser-host 'dokobot read --local "https://www.google.com/search?q=remote+browser+automation&num=10"'
```

For Windows hosts, ensure your SSH default shell can run `dokobot` and quote URLs correctly. PowerShell is usually the least painful choice.

## Optional helper script

Install dependencies:

```bash
npm install
```

Configure credentials via environment variables:

```bash
export DOKOBOT_SSH_HOST="100.x.y.z"
export DOKOBOT_SSH_USER="agent"
export DOKOBOT_SSH_PASSWORD="..."      # or use DOKOBOT_SSH_KEY
export DOKOBOT_REMOTE_SHELL="powershell" # posix | powershell | cmd
export DOKOBOT_DEVICE="..."              # optional; needed when doko list shows multiple bridges
```

Health check:

```bash
node scripts/dokobot-ssh-read.js --health
```

Read a URL:

```bash
node scripts/dokobot-ssh-read.js --url "https://example.com"
```

Search Google through the remote browser:

```bash
node scripts/dokobot-ssh-read.js --query "RAG pipeline best practices" --gl us --hl en
```

See `examples/env.example` for all variables.

## Failure modes

| Symptom | Likely cause | Fix |
|---|---|---|
| SSH timeout | Host offline, VPN down, firewall closed | Verify SSH reachability first |
| `dokobot: command not found` | CLI not installed or not in non-interactive shell `PATH` | Install `@dokobot/cli`; fix PATH for SSH shell |
| No local device in `doko list` | Bridge/browser not connected | Restart browser, reload extension, rerun `dokobot install-bridge` |
| Multiple bridges found | More than one local browser bridge is connected | Pass `--device <id>` or set `DOKOBOT_DEVICE` from `dokobot doko list` |
| `--local` not recognized with `search` | `--local` is for `read` / local bridge operations | Use `dokobot read --local <search-url>` |
| Empty or partial page | Page blocks automation, requires interaction, or needs scrolling | Add Dokobot options such as screens/timeout, or use manual/browser automation |
| Logged-in content missing | Browser host is not logged in under the active browser profile | Log in on the browser host |

## Minimal mental model

The remote machine is not a proxy. It is the browser.

The Agent only sends commands and reads Markdown.
