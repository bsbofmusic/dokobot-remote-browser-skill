#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

function usage() {
  console.log(`Usage:
  node scripts/dokobot-ssh-read.js --health
  node scripts/dokobot-ssh-read.js --url <url> [--device ID] [--screens N] [--timeout N]
  node scripts/dokobot-ssh-read.js --query <query> [--device ID] [--engine google|duckduckgo] [--hl en] [--gl us]

Environment:
  DOKOBOT_SSH_HOST       required
  DOKOBOT_SSH_USER       required
  DOKOBOT_SSH_PORT       default: 22
  DOKOBOT_SSH_PASSWORD   password auth, optional if key is set
  DOKOBOT_SSH_KEY        private key path, optional if password is set
  DOKOBOT_DEVICE         optional Dokobot device id when multiple bridges exist
  DOKOBOT_REMOTE_SHELL   posix | powershell | cmd, default: posix
  DOKOBOT_READY_TIMEOUT  SSH ready timeout ms, default: 15000
`);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--health') out.health = true;
    else if (a.startsWith('--')) {
      const key = a.slice(2);
      const val = argv[i + 1];
      if (!val || val.startsWith('--')) throw new Error(`Missing value for ${a}`);
      out[key] = val;
      i++;
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return out;
}

function quote(value, shell) {
  value = String(value);
  if (shell === 'powershell') return `'${value.replace(/'/g, "''")}'`;
  if (shell === 'cmd') return `"${value.replace(/["^%]/g, m => '^' + m)}"`;
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function join(commands, shell) {
  if (shell === 'powershell') return commands.join('; ');
  return commands.join(' && ');
}

function googleUrl(query, hl = 'en', gl = 'us') {
  const params = new URLSearchParams({ q: query, num: '10', hl, gl });
  return `https://www.google.com/search?${params.toString()}`;
}

function duckDuckGoUrl(query) {
  const params = new URLSearchParams({ q: query });
  return `https://duckduckgo.com/?${params.toString()}`;
}

function buildCommand(args, shell) {
  if (args.health) return join(['dokobot --version', 'dokobot doko list'], shell);

  let url = args.url;
  if (!url && args.query) {
    const engine = args.engine || 'google';
    url = engine === 'duckduckgo'
      ? duckDuckGoUrl(args.query)
      : googleUrl(args.query, args.hl || 'en', args.gl || 'us');
  }
  if (!url) throw new Error('Provide --health, --url, or --query');

  const extra = [];
  const device = args.device || process.env.DOKOBOT_DEVICE;
  if (device) extra.push('--device', device);
  if (args.screens) extra.push('--screens', args.screens);
  if (args.timeout) extra.push('--timeout', args.timeout);
  return ['dokobot', 'read', '--local', ...extra.map(x => quote(x, shell)), quote(url, shell)].join(' ');
}

function sshConfig() {
  const env = process.env;
  const host = env.DOKOBOT_SSH_HOST;
  const username = env.DOKOBOT_SSH_USER;
  if (!host || !username) throw new Error('DOKOBOT_SSH_HOST and DOKOBOT_SSH_USER are required');

  const cfg = {
    host,
    port: Number(env.DOKOBOT_SSH_PORT || 22),
    username,
    readyTimeout: Number(env.DOKOBOT_READY_TIMEOUT || 15000),
  };

  if (env.DOKOBOT_SSH_KEY) {
    const keyPath = env.DOKOBOT_SSH_KEY.startsWith('~')
      ? path.join(process.env.HOME, env.DOKOBOT_SSH_KEY.slice(1))
      : env.DOKOBOT_SSH_KEY;
    cfg.privateKey = fs.readFileSync(keyPath);
  } else if (env.DOKOBOT_SSH_PASSWORD) {
    cfg.password = env.DOKOBOT_SSH_PASSWORD;
  } else {
    throw new Error('Set DOKOBOT_SSH_PASSWORD or DOKOBOT_SSH_KEY');
  }
  return cfg;
}

async function run(command) {
  const { Client } = require('ssh2');
  const cfg = sshConfig();

  return new Promise((resolve, reject) => {
    const conn = new Client();
    let stdout = '';
    let stderr = '';
    let settled = false;

    function finish(err, result) {
      if (settled) return;
      settled = true;
      try { conn.end(); } catch (_) {}
      err ? reject(err) : resolve(result);
    }

    conn.on('ready', () => {
      conn.exec(command, (err, stream) => {
        if (err) return finish(err);
        stream.on('data', data => { stdout += data.toString(); });
        stream.stderr.on('data', data => { stderr += data.toString(); });
        stream.on('close', (code, signal) => {
          finish(null, { code, signal, stdout, stderr });
        });
      });
    });

    conn.on('error', err => {
      // Some Windows OpenSSH setups emit ECONNRESET after command close.
      // If we already have output, let close settle the command; otherwise fail.
      if (stdout || stderr) return;
      finish(err);
    });

    conn.connect(cfg);
  });
}

(async () => {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (args.help) return usage();
    const shell = process.env.DOKOBOT_REMOTE_SHELL || 'posix';
    if (!['posix', 'powershell', 'cmd'].includes(shell)) {
      throw new Error('DOKOBOT_REMOTE_SHELL must be posix, powershell, or cmd');
    }
    const command = buildCommand(args, shell);
    const result = await run(command);
    if (result.stderr) process.stderr.write(result.stderr);
    process.stdout.write(result.stdout);
    process.exitCode = result.code || 0;
  } catch (err) {
    console.error(`error: ${err.message}`);
    process.exitCode = 1;
  }
})();
