// Zips chatgpt-plugin/ into dist/daily-noodle-chatgpt-plugin.zip for OpenAI's plugin portal
// (platform.openai.com › Plugins › Upload). Files sit at the ZIP's root, as the portal expects.
// Needs the `zip` command (macOS and most Linux have it).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(PKG, 'dist', 'daily-noodle-chatgpt-plugin.zip');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.rmSync(out, { force: true });
execFileSync('zip', ['-r', '-X', '-q', out, 'plugin.json', 'mcp.json', 'skills', 'assets'], { cwd: path.join(PKG, 'chatgpt-plugin'), stdio: 'inherit' });
console.log('built ' + path.relative(PKG, out));
