---
name: dokobot-remote-browser
description: Use an SSH-reachable browser host with Dokobot CLI and a real browser session to search and read rendered web pages as Markdown.
version: 1.0.0
triggers:
  - remote browser search
  - dokobot remote browser
  - dokobot ssh
  - rendered web search
  - read logged-in web pages
---

# Dokobot Remote Browser

## When to use

Use this when the Agent needs browser-quality search or page reading from a stable remote desktop/browser host instead of the Agent runtime.

Good fit:

- Google/DuckDuckGo/Bing search result pages rendered by a real browser.
- JavaScript-heavy pages.
- Pages that need existing browser cookies or login state.
- Situations where the Agent runtime IP has poor search quality or is blocked.

Not a fit:

- CAPTCHA solving.
- Complex click-heavy workflows.
- High-concurrency crawling.
- Reading data the browser user is not authorized to access.

## Required architecture

```text
Agent/controller -> SSH/Tailscale SSH -> browser host -> dokobot read --local -> local browser bridge -> browser
```

Controller requirements:

- SSH reachability to the browser host.
- SSH client/library.
- Credentials stored outside prompts and repositories.

Browser-host requirements:

- SSH server or equivalent remote command entrypoint.
- Node.js/npm.
- `@dokobot/cli` installed and available as `dokobot` in non-interactive SSH shell.
- Chrome/Edge/Brave/Arc installed.
- Dokobot browser extension installed.
- Dokobot native bridge installed and connected.
- Browser profile logged into any sites that need login state.

## Health check

Run on the browser host:

```bash
dokobot --version
dokobot doko list
```

Expected: CLI version plus at least one local bridge/device.

If no device appears:

```bash
dokobot install-bridge
```

Then restart/reload the browser extension.

## Search

Do not rely on `dokobot search` for local mode. Build a search URL and read it through the browser:

```bash
dokobot read --local "https://www.google.com/search?q=YOUR_QUERY&num=10&hl=en&gl=us"
```

## Deep read

Read selected results directly:

```bash
dokobot read --local "https://target.example/path"
```

## Agent procedure

1. Verify SSH connectivity.
2. Run the health check.
3. Build a target URL or search URL.
4. Execute `dokobot read --local` on the browser host.
5. Capture stdout before closing the SSH connection.
6. Parse returned Markdown for result URLs, titles, snippets, and rendered page content.
7. Deep-read selected URLs.
8. Fall back to another search/read tool only if SSH, Dokobot bridge, or browser is unavailable.

## Pitfalls

- The controlled host needs an SSH server/remote-command entrypoint; installing only Dokobot is not enough.
- The controller does not need Chrome; the browser host does.
- `dokobot` must be in the PATH of the non-interactive SSH shell, not just an interactive terminal.
- If `dokobot doko list` shows multiple bridges, pass `--device <id>` / set a device id explicitly.
- Windows shell quoting differs. Prefer PowerShell, or use a helper script that knows the remote shell type.
- Browser profile matters: logged-in content depends on the active browser profile on the browser host.
- Keep SSH credentials and browser-host details out of public repos.
- Treat this as privileged access: the Agent can read what the browser session can read.
