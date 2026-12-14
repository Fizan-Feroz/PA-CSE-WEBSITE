import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFileStore } from '../server/lib/store.mjs';
import { normalizePhone } from '../server/lib/pipeline.mjs';
import { isPlainObject } from '../server/lib/ops.mjs';
import { hashPassword, MIN_PASSWORD_LENGTH } from '../server/lib/auth.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadLocalEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envPath);
    } catch {
      // Ignore malformed .env during CLI usage; explicit env/flags still work.
    }
  }
}

function printUsage() {
  console.log(`Usage:
  node scripts/seed-allowlist.mjs --username <name> --name "<full name>" --role <faculty|hod> [--phone <phone>]
  node scripts/seed-allowlist.mjs --file <allowlist.json> [--replace]
  node scripts/seed-allowlist.mjs --remove <username>
  node scripts/seed-allowlist.mjs --list

The password is asked for on screen (hidden). Without a terminal, set NEW_PASSWORD.
Run again with the same username to change a password or role.

Options:
  --file <path>      JSON array of { username, name, role, password, phone? }
  --replace          Replace the whole allowlist instead of merging (with --file)
  --phone <phone>    Optional, for WhatsApp (include country code, e.g. +919876543210)
  --data-dir <dir>   Override DATA_DIR (default: process.env.DATA_DIR || ./data)
  -h, --help         Show this help message`);
}

// Reads a line without echoing it.
function askPassword(prompt) {
  if (process.env.NEW_PASSWORD) return Promise.resolve(process.env.NEW_PASSWORD);
  if (!process.stdin.isTTY) return Promise.reject(new Error('No terminal to ask for a password; set NEW_PASSWORD.'));
  return new Promise((resolve, reject) => {
    let value = '';
    process.stdout.write(prompt);
    process.stdin.setRawMode(true);
    process.stdin.setEncoding('utf8');
    process.stdin.resume();
    const finish = (err) => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.off('data', onData);
      process.stdout.write('\n');
      if (err) reject(err);
      else resolve(value);
    };
    function onData(chunk) {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') return finish();
        if (ch === '\u0003') return finish(new Error('Cancelled.'));
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else value += ch;
      }
    }
    process.stdin.on('data', onData);
  });
}

function parseArgs(argv) {
  const args = {
    file: '',
    replace: false,
    username: '',
    name: '',
    role: '',
    phone: '',
    remove: '',
    list: false,
    help: false,
    dataDir: ''
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '-h' || token === '--help') {
      args.help = true;
    } else if (token === '--replace') {
      args.replace = true;
    } else if (token === '--list') {
      args.list = true;
    } else if (token === '--file') {
      args.file = argv[++i] || '';
    } else if (token === '--username') {
      args.username = argv[++i] || '';
    } else if (token === '--name') {
      args.name = argv[++i] || '';
    } else if (token === '--role') {
      args.role = argv[++i] || '';
    } else if (token === '--phone') {
      args.phone = argv[++i] || '';
    } else if (token === '--remove') {
      args.remove = argv[++i] || '';
    } else if (token === '--data-dir') {
      args.dataDir = argv[++i] || '';
    } else if (!token.startsWith('-') && !args.file) {
      args.file = token;
    } else {
      throw new Error(`Unknown or incomplete option: ${token}`);
    }
  }

  return args;
}

function normalizeUser(raw, idxLabel) {
  if (!isPlainObject(raw)) {
    throw new Error(`${idxLabel}: entry must be an object`);
  }
  const username = typeof raw.username === 'string' ? raw.username.trim().toLowerCase() : '';
  if (!/^[a-z0-9][a-z0-9._@-]{2,63}$/.test(username)) {
    throw new Error(`${idxLabel}: username "${String(raw.username || '')}" must be 3-64 letters, digits, . _ @ or -`);
  }
  const password = typeof raw.password === 'string' ? raw.password : '';
  if (password.length < MIN_PASSWORD_LENGTH || password.length > 200) {
    throw new Error(`${idxLabel}: password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) {
    throw new Error(`${idxLabel}: name is required`);
  }
  const role = typeof raw.role === 'string' ? raw.role.trim().toLowerCase() : '';
  if (role !== 'faculty' && role !== 'hod') {
    throw new Error(`${idxLabel}: role must be "faculty" or "hod"`);
  }

  let phone = '';
  if (raw.phone !== undefined && raw.phone !== null && String(raw.phone).trim() !== '') {
    const normalized = normalizePhone(String(raw.phone));
    if (!normalized) {
      throw new Error(`${idxLabel}: phone "${String(raw.phone)}" must have at least 7 digits`);
    }
    phone = String(raw.phone).trim().startsWith('+') ? `+${normalized}` : normalized;
  }

  return { username, phone, name, role, passwordHash: hashPassword(password) };
}

function upsertUsers(existing, incoming) {
  const byName = new Map();
  for (const user of existing) {
    if (user?.username) {
      byName.set(user.username.trim().toLowerCase(), user);
    }
  }
  for (const user of incoming) {
    byName.set(user.username, user);
  }
  return Array.from(byName.values());
}

async function main() {
  loadLocalEnv();
  const args = parseArgs(process.argv.slice(2));

  if (args.help) {
    printUsage();
    return;
  }

  const dataDir = args.dataDir || process.env.DATA_DIR || path.join(ROOT_DIR, 'data');
  const store = createFileStore(dataDir);

  if (args.list) {
    const list = await store.getAllowlist();
    console.log(`Allowlist in ${store.dataDir} (${list.length} user${list.length === 1 ? '' : 's'}):`);
    for (const user of list) {
      console.log(`- ${user.username} | ${user.role} | ${user.name}${user.phone ? ` | ${user.phone}` : ''}`);
    }
    return;
  }

  if (args.remove) {
    const target = args.remove.trim().toLowerCase();
    const updated = await store.transact(async (tx) => {
      const current = await tx.readAllowlist();
      const next = current.filter((u) => u?.username?.trim().toLowerCase() !== target);
      if (next.length === current.length) {
        throw new Error(`No allowlist user found with username "${target}"`);
      }
      await tx.writeAllowlist(next);
      return next;
    });
    console.log(`Removed ${target}. Allowlist now has ${updated.length} user(s).`);
    return;
  }

  if (args.file) {
    const filePath = path.resolve(args.file);
    const raw = await fsPromises.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error('Seed JSON file must contain an array of user objects.');
    }
    const normalized = parsed.map((entry, idx) => normalizeUser(entry, `entries[${idx}]`));
    const finalList = await store.transact(async (tx) => {
      const current = args.replace ? [] : await tx.readAllowlist();
      const next = upsertUsers(current, normalized);
      await tx.writeAllowlist(next);
      return next;
    });
    console.log(
      `Seeded ${normalized.length} user(s) into ${path.join(store.dataDir, 'allowlist.json')} (total: ${finalList.length}).`
    );
    return;
  }

  if (args.username || args.name || args.role) {
    const password = await askPassword(`Password for ${args.username}: `);
    const user = normalizeUser(
      { username: args.username, name: args.name, role: args.role, phone: args.phone, password },
      'user'
    );
    const finalList = await store.transact(async (tx) => {
      const current = await tx.readAllowlist();
      const next = upsertUsers(current, [user]);
      await tx.writeAllowlist(next);
      return next;
    });
    console.log(
      `Saved ${user.username} (${user.role}) in ${path.join(store.dataDir, 'allowlist.json')} (total: ${finalList.length}).`
    );
    return;
  }

  printUsage();
  process.exitCode = 1;
}

main().catch((err) => {
  console.error(`[seed-allowlist] ${err.message}`);
  process.exit(1);
});
