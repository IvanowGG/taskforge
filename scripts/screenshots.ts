// Seeds a demo workspace through the real API and captures README screenshots with the installed Edge/Chrome.
// Usage: start the server on a fresh DATA_DIR, then `node scripts/screenshots.ts http://127.0.0.1:3077`
import { chromium, type Page } from 'playwright-core';
import { existsSync, mkdirSync } from 'node:fs';

const base = process.argv[2] ?? 'http://127.0.0.1:3077';
const out = 'docs/screenshots';
mkdirSync(out, { recursive: true });
const exe = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/chromium', '/usr/bin/google-chrome',
].find((p) => existsSync(p));

const browser = await chromium.launch({ executablePath: exe, headless: true });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();

let csrf = '';
const api = async (method: string, url: string, data?: unknown) => {
  const res = await page.request.fetch(base + url, { method, data, headers: { 'x-csrf-token': csrf } });
  if (!res.ok()) throw new Error(`${method} ${url} -> ${res.status()} ${await res.text()}`);
  return res.status() === 204 ? null : res.json();
};

await page.goto(base);
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/setup.png` });
const setup = await page.request.post(`${base}/api/setup`, { data: { username: 'ivailo', password: 'demo-password' } });
if (setup.ok()) csrf = (await setup.json()).csrf;
else csrf = (await (await page.request.post(`${base}/api/auth/login`, { data: { username: 'ivailo', password: 'demo-password' } })).json()).csrf;

const iso = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return d.toLocaleDateString('en-CA'); };
const boards = await api('GET', '/api/boards');
const welcome = boards[0];
await api('PATCH', `/api/boards/${welcome.id}`, { name: 'Product launch', emoji: '🚀' });
const { columns } = await api('GET', `/api/boards/${welcome.id}`);
await api('POST', `/api/boards/${welcome.id}/columns`, { name: 'Review', color: '#ec4899' });
const fresh = await api('GET', `/api/boards/${welcome.id}`);
const [todo, doing, done, review] = fresh.columns;
const cards: [number, string, string, string, number | null, string[], [string, boolean][], string][] = [
  [todo.id, 'Design the onboarding flow', 'high', '', 3, ['design', 'ux'], [['Wireframes', true], ['Copy review', false], ['Prototype', false]], ''],
  [todo.id, 'Write release notes', 'medium', '', 6, ['docs'], [], '## Highlights\n- Live sync\n- **Themes**'],
  [todo.id, 'Pick launch-day playlist', 'low', '', null, ['fun'], [], ''],
  [doing.id, 'Realtime sync over SSE', 'urgent', '', 1, ['backend'], [['Event hub', true], ['Reconnect', true], ['Tests', false]], 'Uses `EventSource` with auto-reconnect.'],
  [doing.id, 'Theme builder polish', 'high', '', 2, ['design', 'frontend'], [['Presets', true], ['Custom colours', true]], ''],
  [doing.id, 'Fix flaky calendar test', 'medium', '', -1, ['bug'], [], ''],
  [review.id, 'Command palette (Ctrl+K)', 'medium', '', 4, ['frontend'], [['Fuzzy search', true], ['Shortcuts', true]], ''],
  [done.id, 'Argon2id password hashing', 'high', '', -3, ['security', 'backend'], [['PHC strings', true]], ''],
  [done.id, 'Docker compose setup', 'low', '', -5, ['devops'], [], ''],
  [done.id, 'Optimistic concurrency with ETags', 'urgent', '', -2, ['backend'], [['412 on stale writes', true], ['UI conflict toast', true]], ''],
];
let n = 0;
for (const [col, title, priority, , due, labels, checklist, description] of cards) {
  await api('POST', `/api/boards/${welcome.id}/cards`, {
    column_id: col, title, priority, due_date: due === null ? null : iso(due), labels, description,
    checklist: checklist.map(([text, d]) => ({ id: `i${n++}`, text, done: d })),
  });
}
void columns;
for (const name of ['maria', 'georgi']) await api('POST', '/api/users', { username: name, password: 'demo-password' });
const users = await api('GET', '/api/users');
const all = (await api('GET', `/api/boards/${welcome.id}`)).cards;
const byTitle = (t: string) => all.find((c: { title: string }) => c.title === t);
const assign: [string, string[]][] = [['Realtime sync over SSE', ['ivailo', 'georgi']], ['Design the onboarding flow', ['maria']],
  ['Theme builder polish', ['maria', 'ivailo']], ['Fix flaky calendar test', ['georgi']], ['Command palette (Ctrl+K)', ['ivailo']]];
for (const [title, names] of assign) {
  await api('PATCH', `/api/cards/${byTitle(title).id}`, { assignees: users.filter((u: { username: string }) => names.includes(u.username)).map((u: { id: number }) => u.id) });
}
const sse = byTitle('Realtime sync over SSE');
await api('PATCH', `/api/cards/${sse.id}`, { reminder_at: new Date(Date.now() + 86_400_000).toISOString() });
await api('POST', `/api/cards/${sse.id}/comments`, { body: 'Reconnect works after a **server restart**, nice.' });
await api('POST', `/api/cards/${sse.id}/comments`, { body: 'Adding the heartbeat test next.' });
await api('POST', '/api/boards', { name: 'Personal', emoji: '🌿' });
await api('POST', '/api/boards', { name: 'Reading list', emoji: '📚' });

const settings = async (s: Record<string, unknown>) => {
  await api('PUT', '/api/me/settings', { lang: 'en', motion: 'full', density: 'cozy', radius: 14, glass: true, cardStyle: 'glass', font: 'Inter', accent: null, ...s });
  await page.goto(base);
  await page.waitForSelector('.card-tile', { timeout: 10000 });
  await page.waitForTimeout(1500);
};
const shot = async (name: string, p: Page = page) => { await p.screenshot({ path: `${out}/${name}.png` }); console.log('saved', name); };

await settings({ theme: 'midnight', background: 'aurora' });
await shot('hero');
await settings({ theme: 'daylight', background: 'gradient', gradient: 3, cardStyle: 'elevated' });
await shot('theme-daylight');
await settings({ theme: 'synthwave', background: 'particles', font: 'Space Grotesk' });
await shot('theme-synthwave');
await settings({ theme: 'forest', background: 'mesh', font: 'Manrope', radius: 22 });
await shot('theme-forest');
await settings({ theme: 'sakura', background: 'gradient', gradient: 2, cardStyle: 'outlined', font: 'Outfit' });
await shot('theme-sakura');
await settings({ theme: 'nord', background: 'solid', glass: false, cardStyle: 'flat', density: 'compact', radius: 6 });
await shot('theme-nord-compact');

await settings({ theme: 'midnight', background: 'aurora' });
await page.keyboard.press('2');
await page.waitForTimeout(900);
await shot('list-view');
await page.keyboard.press('3');
await page.waitForTimeout(900);
await shot('calendar-view');
await page.keyboard.press('1');
await page.waitForTimeout(600);
await page.keyboard.press(',');
await page.waitForTimeout(900);
await shot('settings-panel');
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
await page.keyboard.press('Control+k');
await page.keyboard.type('theme');
await page.waitForTimeout(700);
await shot('command-palette');
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
await page.getByText('Realtime sync over SSE').click();
await page.waitForTimeout(900);
await shot('card-detail');

await settings({ theme: 'ember', background: 'mesh' });
const mobile = await ctx.newPage();
await mobile.setViewportSize({ width: 390, height: 844 });
await mobile.goto(base);
await mobile.waitForSelector('.card-tile');
await mobile.waitForTimeout(1500);
await shot('mobile', mobile);

// Restore the default look for anyone who opens the demo afterwards.
await api('PUT', '/api/me/settings', { theme: 'midnight', background: 'aurora' });
await browser.close();
