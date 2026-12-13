import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFileStore } from '../server/lib/store.mjs';
import { normalizePhone } from '../server/lib/pipeline.mjs';
import { isPlainObject } from '../server/lib/ops.mjs';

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
  node scripts/seed-allowlist.mjs --file <allowlist.json> [--replace] [--data-dir <dir>]
  node scripts/seed-allowlist.mjs --email <email> --name <name> --role <faculty|hod> [--phone <phone>] [--data-dir <dir>]
  node scripts/seed-allowlist.mjs --remove <email> [--data-dir <dir>]
  node scripts/seed-allowlist.mjs --list [--data-dir <dir>]

Options:
  --file <path>      JSON file containing an array of { email, name, role, phone? }
  --replace          Replace entire allowlist instead of merging by email (with --file)
  --email <email>    Add or update a single user by email
  --name <name>      Display name for single-user upsert
  --role <role>      "faculty" or "hod"
  --phone <phone>    Optional phone number (include country code, e.g. +919876543210)
  --remove <email>   Remove an entry by email
  --list             Print current allowlist entries
  --data-dir <dir>   Override DATA_DIR (default: process.env.DATA_DIR || ./data)
  -h, --help         Show this help message`);
}

function parseArgs(argv) {
  const args = {
    file: '',
    replace: false,
    email: '',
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
    } else if (token === '--email') {
      args.email = argv[++i] || '';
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
  const email = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error(`${idxLabel}: invalid email "${String(raw.email || '')}"`);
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

  return { email, phone, name, role };
}

function upsertUsers(existing, incoming) {
  const byEmail = new Map();
  for (const user of existing) {
    if (user?.email) {
      byEmail.set(user.email.trim().toLowerCase(), user);
    }
  }
  for (const user of incoming) {
    byEmail.set(user.email, user);
  }
  return Array.from(byEmail.values());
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
      console.log(`- ${user.email} | ${user.role} | ${user.name}${user.phone ? ` | ${user.phone}` : ''}`);
    }
    return;
  }

  if (args.remove) {
    const target = args.remove.trim().toLowerCase();
    const updated = await store.transact(async (tx) => {
      const current = await tx.readAllowlist();
      const next = current.filter((u) => u?.email?.trim().toLowerCase() !== target);
      if (next.length === current.length) {
        throw new Error(`No allowlist user found with email "${target}"`);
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

  if (args.email || args.name || args.role) {
    const user = normalizeUser(
      { email: args.email, name: args.name, role: args.role, phone: args.phone },
      'user'
    );
    const finalList = await store.transact(async (tx) => {
      const current = await tx.readAllowlist();
      const next = upsertUsers(current, [user]);
      await tx.writeAllowlist(next);
      return next;
    });
    console.log(
      `Saved ${user.email} (${user.role}) in ${path.join(store.dataDir, 'allowlist.json')} (total: ${finalList.length}).`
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
