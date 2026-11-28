// The ChatGPT plugin package (chatgpt-plugin/): the limits OpenAI's portal checks on upload, so a
// ZIP built from this folder isn't bounced, and test cases that name the server's real tools.
// Field names and limits: developers.openai.com/codex/submit-plugins (checked 28 Nov 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PKG, harness } from './helpers.mjs';

const DIR = path.join(PKG, 'chatgpt-plugin');
const plugin = JSON.parse(fs.readFileSync(path.join(DIR, 'plugin.json'), 'utf8'));
const mcp = JSON.parse(fs.readFileSync(path.join(DIR, 'mcp.json'), 'utf8'));
const oa = plugin.extensions['com.openai'];
const ui = oa.interface;
const https = (u) => typeof u === 'string' && u.length <= 1024 && new URL(u).protocol === 'https:';

function pngSize(file) {
  const b = fs.readFileSync(file);
  assert.equal(b.toString('ascii', 1, 4), 'PNG', `${file} is a PNG`);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), bytes: b.length };
}

test('PLUGIN-01 identity and listing fields are within the portal limits', () => {
  assert.match(plugin.name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  assert.ok(plugin.name.length <= 64);
  assert.match(plugin.version, /^\d+\.\d+\.\d+$/);
  assert.ok(plugin.author && plugin.author.name && https(plugin.author.url));
  assert.ok(plugin.keywords.length <= 25);
  assert.ok(ui.displayName && ui.displayName.length <= 30, 'displayName ≤ 30');
  assert.ok(ui.shortDescription && ui.shortDescription.length <= 30, 'shortDescription ≤ 30');
  assert.ok(ui.longDescription && ui.longDescription.length <= 4000, 'longDescription ≤ 4000');
  assert.ok(ui.developerName && ui.developerName.length <= 80);
  assert.ok(ui.category);
  assert.ok(ui.capabilities.length <= 20 && ui.capabilities.every((c) => c.length <= 120));
  for (const k of ['websiteURL', 'supportURL', 'privacyPolicyURL', 'termsOfServiceURL']) assert.ok(https(ui[k]), k);
  assert.ok(ui.defaultPrompt.length <= 3 && ui.defaultPrompt.every((p) => p.length <= 128 && !p.includes('@')));
  for (const k of ['brandColor', 'brandColorDark']) assert.match(ui[k], /^#[0-9A-F]{6}$/i, k);
  // ChatGPT's rules: no pricing or "free" wording in the listing.
  for (const text of [ui.shortDescription, ui.longDescription, plugin.description, ...ui.capabilities]) {
    assert.doesNotMatch(text, /\bfree\b|\bprice\b|\bsubscri/i, text.slice(0, 60));
  }
});

test('PLUGIN-02 every file the manifest names is in the package; icons are square PNGs of 48 px or more', () => {
  for (const rel of [ui.logo, ui.composerIcon, oa.onboardingSkill]) {
    assert.match(rel, /^\.\//);
    assert.ok(fs.existsSync(path.join(DIR, rel)), rel);
  }
  for (const rel of [ui.logo, ui.composerIcon]) {
    const { w, h, bytes } = pngSize(path.join(DIR, rel));
    assert.equal(w, h, `${rel} is square`);
    assert.ok(w >= 48 && w <= 4096 && bytes <= 5 * 1024 * 1024, rel);
  }
  const skill = fs.readFileSync(path.join(DIR, oa.onboardingSkill), 'utf8');
  assert.match(skill, /^---\nname: [a-z0-9-]+\ndescription: .+\n---\n/);
});

test('PLUGIN-03 one remote server, over HTTPS, at our own address, with no headers or secrets', () => {
  const servers = Object.values(mcp.mcpServers);
  assert.equal(servers.length, 1);
  assert.equal(servers[0].type, 'streamable-http');
  assert.equal(new URL(servers[0].url).origin, 'https://mcp.dailynoodle.co.uk');
  assert.ok(!servers[0].headers && !servers[0].clientSecret);
  const all = fs.readdirSync(DIR, { recursive: true }).join('\n');
  assert.doesNotMatch(all, /\.env|secret|credential/i);
  assert.ok(!('test_credentials' in oa.review) && !('reviewer_instructions' in oa.review));
});

test('PLUGIN-04 exactly five positive and three negative test cases; positive ones name real tools', async () => {
  const { positive, negative } = oa.review.test_cases;
  assert.equal(positive.length, 5);
  assert.equal(negative.length, 3);
  const listed = (await harness().rpc('tools/list')).result.tools.map((t) => t.name);
  // tools_triggered is one string, several tools comma-separated: the portal refuses an array
  // ("Input should be a valid string", first upload, 28 Nov 2026).
  const named = (c) => c.tools_triggered.split(',').map((t) => t.trim());
  for (const c of positive) {
    for (const k of ['description', 'prompt', 'expected_behavior']) assert.ok(c[k] && c[k].trim(), k);
    assert.equal(typeof c.tools_triggered, 'string', c.prompt);
    for (const t of named(c)) assert.ok(listed.includes(t), `${t} is a server tool`);
  }
  assert.deepEqual([...new Set(positive.flatMap(named))].sort(), [...listed].sort(), 'every tool is exercised');
  for (const c of negative) for (const k of ['description', 'prompt', 'expected_behavior']) assert.ok(c[k] && c[k].trim(), k);
  assert.equal(oa.review.commerce, false);
});
