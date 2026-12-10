// Loadtest tegen een tijdelijke server: start de app met een lege database, kiest een eigen wachtwoord voor
// de beheerder en draait tools/loadtest.mjs. Gebruik: npm run test:load [-- --participants 300]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'alp-load-'));
const PORT = 3800 + Math.floor(Math.random() * 90);
const B = `http://localhost:${PORT}`;
const server = spawn(process.execPath, ['server/index.js'], {
  cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'],
  env: { ...process.env, DATA_DIR: DATA, PORT: String(PORT), ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: 'tijdelijk-load-1', PUBLIC_URL: '' },
});
const stop = (code) => { server.kill(); fs.rmSync(DATA, { recursive: true, force: true }); process.exit(code); };
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => { if (String(d).includes('poort')) resolve(); });
  server.on('exit', () => reject(new Error('server stopped')));
  setTimeout(() => reject(new Error('server did not start')), 15000);
});

// Eerste login: tijdelijk wachtwoord vervangen.
const H = { 'X-LivePoll': '1', 'Content-Type': 'application/json' };
const login = await fetch(`${B}/api/auth/login`, { method: 'POST', headers: H, body: JSON.stringify({ email: 'admin@example.com', password: 'tijdelijk-load-1' }) });
const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const change = await fetch(`${B}/api/me/password`, { method: 'POST', headers: { ...H, cookie }, body: JSON.stringify({ current: 'tijdelijk-load-1', next: 'loadtest-wachtwoord-1' }) });
if (!change.ok) { console.error('Could not set the admin password'); stop(1); }

const extra = process.argv.slice(2);
// Opgegeven opties eerst: de tool gebruikt de eerste keer dat een optie voorkomt.
const tool = spawn(process.execPath, ['tools/loadtest.mjs', ...extra, '--url', B, '--email', 'admin@example.com', '--password', 'loadtest-wachtwoord-1',
  '--participants', '50', '--join-rate', '50', '--answer-time', '2'], { cwd: ROOT, stdio: 'inherit' });
tool.on('exit', (code) => stop(code ?? 1));
