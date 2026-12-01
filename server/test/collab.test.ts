import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { buildApp } from '../src/app.ts';
import { MIGRATIONS, openDb } from '../src/db.ts';

type Ctx = Awaited<ReturnType<typeof buildApp>>;
let ctx: Ctx;
const admin = { cookie: '', csrf: '' };
const bob = { cookie: '', csrf: '' };

const as = (who: typeof admin) => (method: string, url: string, payload?: unknown) => ctx.app.inject({
  method: method as 'GET', url, payload: payload as object,
  headers: { cookie: who.cookie, ...(method !== 'GET' ? { 'x-csrf-token': who.csrf } : {}) },
});

async function firstCard() {
  const call = as(admin);
  const [board] = (await call('GET', '/api/boards')).json();
  const { columns } = (await call('GET', `/api/boards/${board.id}`)).json();
  return (await call('POST', `/api/boards/${board.id}/cards`, { column_id: columns[0].id, title: 'Team task' })).json();
}

beforeEach(async () => {
  ctx = await buildApp({ db: openDb(':memory:'), heartbeatMs: 1000, reminderMs: 40 });
  const setup = await ctx.app.inject({ method: 'POST', url: '/api/setup', payload: { username: 'admin', password: 'admin-pass-1' } });
  admin.cookie = String(setup.headers['set-cookie']).split(';')[0];
  admin.csrf = setup.json().csrf;
  expect((await as(admin)('POST', '/api/users', { username: 'bob', password: 'bob-pass-12' })).statusCode).toBe(201);
  const login = await ctx.app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'bob', password: 'bob-pass-12' } });
  bob.cookie = String(login.headers['set-cookie']).split(';')[0];
  bob.csrf = login.json().csrf;
});
afterEach(async () => { await ctx.app.close(); });

describe('members', () => {
  it('only an admin can add members, names are unique', async () => {
    expect((await as(bob)('POST', '/api/users', { username: 'eve', password: 'eve-pass-12' })).statusCode).toBe(403);
    expect((await as(admin)('POST', '/api/users', { username: 'BOB', password: 'whatever-1' })).statusCode).toBe(409);
    expect((await as(bob)('GET', '/api/users')).json().map((u: { username: string }) => u.username)).toEqual(['admin', 'bob']);
  });

  it('assigns cards to existing users only', async () => {
    const card = await firstCard();
    const users = (await as(admin)('GET', '/api/users')).json();
    const res = await as(admin)('PATCH', `/api/cards/${card.id}`, { assignees: users.map((u: { id: number }) => u.id) });
    expect(res.json().assignees).toEqual(users.map((u: { id: number }) => u.id));
    expect((await as(admin)('PATCH', `/api/cards/${card.id}`, { assignees: [999] })).json().error.code).toBe('invalid_assignees');
  });
});

describe('comments', () => {
  it('adds, lists and deletes comments with author rules', async () => {
    const card = await firstCard();
    const c1 = (await as(bob)('POST', `/api/cards/${card.id}/comments`, { body: 'On it **today**' })).json();
    expect(c1).toMatchObject({ username: 'bob', body: 'On it **today**' });
    await as(admin)('POST', `/api/cards/${card.id}/comments`, { body: 'Thanks!' });
    expect((await as(admin)('GET', `/api/cards/${card.id}/comments`)).json().map((c: { body: string }) => c.body)).toEqual(['On it **today**', 'Thanks!']);
    expect((await as(admin)('POST', `/api/cards/${card.id}/comments`, { body: '   ' })).statusCode).toBe(400);

    const adminComment = (await as(admin)('GET', `/api/cards/${card.id}/comments`)).json()[1];
    expect((await as(bob)('DELETE', `/api/comments/${adminComment.id}`)).statusCode).toBe(403);
    expect((await as(admin)('DELETE', `/api/comments/${c1.id}`)).statusCode).toBe(204); // admins may moderate
    expect((await as(admin)('GET', `/api/cards/${card.id}/comments`)).json()).toHaveLength(1);
  });

  it('deleting a card removes its comments', async () => {
    const card = await firstCard();
    await as(bob)('POST', `/api/cards/${card.id}/comments`, { body: 'x' });
    await as(admin)('DELETE', `/api/cards/${card.id}`);
    expect((await as(admin)('GET', `/api/cards/${card.id}/comments`)).statusCode).toBe(404);
  });
});

describe('reminders', () => {
  it('validates reminder times and pushes each due reminder exactly once over SSE', async () => {
    const card = await firstCard();
    expect((await as(admin)('PATCH', `/api/cards/${card.id}`, { reminder_at: 'soon' })).statusCode).toBe(400);

    await ctx.app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = ctx.app.server.address() as AddressInfo;
    const controller = new AbortController();
    const res = await fetch(`http://127.0.0.1:${port}/api/events`, { headers: { cookie: bob.cookie }, signal: controller.signal });
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let text = '';

    const past = new Date(Date.now() - 1000).toISOString();
    const set = await as(admin)('PATCH', `/api/cards/${card.id}`, { reminder_at: past });
    expect(set.json()).toMatchObject({ reminder_at: past, reminded: false });
    while (!text.includes('event: reminder')) text += decoder.decode((await reader.read()).value);
    await new Promise((r) => setTimeout(r, 150)); // several more scheduler ticks
    const more = await Promise.race([reader.read().then((r) => decoder.decode(r.value)), new Promise<string>((r) => setTimeout(() => r(''), 100))]);
    text += more;
    expect(text.match(/event: reminder/g)).toHaveLength(1);
    expect(text).toContain('"title":"Team task"');
    expect((await as(admin)('GET', `/api/cards/${card.id}`)).json().reminded).toBe(true);
    controller.abort();
  });
});

describe('migrations', () => {
  it('upgrades a v1 database in place and keeps its cards', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'tf-mig-')), 'old.db');
    const old = new DatabaseSync(file);
    old.exec(MIGRATIONS[0]);
    old.exec('PRAGMA user_version = 1');
    old.exec("INSERT INTO boards (name, position) VALUES ('Old', 1); INSERT INTO columns (board_id, name, position) VALUES (1, 'A', 1);");
    old.exec("INSERT INTO cards (board_id, column_id, title, position) VALUES (1, 1, 'Legacy card', 1)");
    old.close();

    const db = openDb(file);
    expect((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(MIGRATIONS.length);
    expect(db.prepare('SELECT title, assignees, reminded FROM cards').get()).toEqual({ title: 'Legacy card', assignees: '[]', reminded: 0 });
    db.close();
  });

  it('refuses a database newer than the code', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'tf-mig-')), 'new.db');
    const d = new DatabaseSync(file);
    d.exec(`PRAGMA user_version = ${MIGRATIONS.length + 1}`);
    d.close();
    expect(() => openDb(file)).toThrow(/newer than this build/);
  });
});
