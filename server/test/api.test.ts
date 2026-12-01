import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { buildApp } from '../src/app.ts';
import { openDb } from '../src/db.ts';

type Ctx = Awaited<ReturnType<typeof buildApp>>;
let ctx: Ctx;
let cookie = '';
let csrf = '';

async function call(method: string, url: string, payload?: unknown, headers: Record<string, string> = {}) {
  return ctx.app.inject({
    method: method as 'GET', url, payload: payload as object,
    headers: { cookie, ...(method !== 'GET' ? { 'x-csrf-token': csrf } : {}), ...headers },
  });
}

beforeEach(async () => {
  ctx = await buildApp({ db: openDb(':memory:'), heartbeatMs: 50 });
  const res = await ctx.app.inject({ method: 'POST', url: '/api/setup', payload: { username: 'admin', password: 'correct horse' } });
  expect(res.statusCode).toBe(201);
  cookie = String(res.headers['set-cookie']).split(';')[0];
  csrf = res.json().csrf;
});
afterEach(async () => { await ctx.app.close(); });

describe('setup and auth', () => {
  it('runs first-run setup exactly once', async () => {
    const again = await ctx.app.inject({ method: 'POST', url: '/api/setup', payload: { username: 'x2x', password: '12345678' } });
    expect(again.statusCode).toBe(409);
    expect((await ctx.app.inject({ method: 'GET', url: '/api/setup' })).json()).toEqual({ needsSetup: false });
  });

  it('rejects requests without a session and writes without CSRF', async () => {
    expect((await ctx.app.inject({ method: 'GET', url: '/api/boards' })).statusCode).toBe(401);
    const noCsrf = await ctx.app.inject({ method: 'POST', url: '/api/boards', payload: { name: 'x' }, headers: { cookie } });
    expect(noCsrf.statusCode).toBe(403);
  });

  it('logs in with the right password, rejects the wrong one, and locks out after 5 failures', async () => {
    const ok = await ctx.app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'ADMIN', password: 'correct horse' } });
    expect(ok.statusCode).toBe(200);
    for (let i = 0; i < 5; i++) {
      const bad = await ctx.app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: 'nope-nope' } });
      expect(bad.statusCode).toBe(401);
    }
    const locked = await ctx.app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'admin', password: 'correct horse' } });
    expect(locked.statusCode).toBe(429);
    expect(Number(locked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('stores per-user settings', async () => {
    expect((await call('PUT', '/api/me/settings', { theme: 'aurora', density: 'compact' })).statusCode).toBe(200);
    expect((await call('GET', '/api/auth/me')).json().settings).toEqual({ theme: 'aurora', density: 'compact' });
    expect((await call('PUT', '/api/me/settings', [1, 2])).statusCode).toBe(400);
  });

  it('logout ends the session server-side', async () => {
    expect((await call('POST', '/api/auth/logout')).statusCode).toBe(204);
    expect((await call('GET', '/api/boards')).statusCode).toBe(401);
  });
});

describe('boards, columns, cards', () => {
  it('creates a welcome board with three columns on setup', async () => {
    const boards = (await call('GET', '/api/boards')).json();
    expect(boards).toHaveLength(1);
    const detail = (await call('GET', `/api/boards/${boards[0].id}`)).json();
    expect(detail.columns.map((c: { name: string }) => c.name)).toEqual(['To do', 'In progress', 'Done']);
  });

  it('creates, moves and validates cards', async () => {
    const board = (await call('POST', '/api/boards', { name: 'Launch', emoji: '🚀' })).json();
    const { columns } = (await call('GET', `/api/boards/${board.id}`)).json();
    const res = await call('POST', `/api/boards/${board.id}/cards`, {
      column_id: columns[0].id, title: '  Ship it  ', priority: 'high', due_date: '2026-12-24', labels: ['release'],
      checklist: [{ id: 'a', text: 'Write notes', done: false }],
    });
    expect(res.statusCode).toBe(201);
    const card = res.json();
    expect(card).toMatchObject({ title: 'Ship it', priority: 'high', due_date: '2026-12-24', labels: ['release'], version: 1 });
    expect(res.headers.etag).toBe('"1"');

    const moved = await call('PATCH', `/api/cards/${card.id}`, { column_id: columns[2].id, position: 5 });
    expect(moved.json()).toMatchObject({ column_id: columns[2].id, position: 5, version: 2 });

    expect((await call('PATCH', `/api/cards/${card.id}`, { due_date: '2026-02-30' })).json().error.code).toBe('invalid_due_date');
    expect((await call('PATCH', `/api/cards/${card.id}`, { priority: 'meh' })).statusCode).toBe(400);
    expect((await call('PATCH', `/api/cards/${card.id}`, { title: '' })).statusCode).toBe(400);
    const other = (await call('POST', '/api/boards', { name: 'Other' })).json();
    const otherCols = (await call('GET', `/api/boards/${other.id}`)).json().columns;
    expect((await call('PATCH', `/api/cards/${card.id}`, { column_id: otherCols[0].id })).json().error.code).toBe('invalid_column');
  });

  it('archives cards and finds them with search (escaping LIKE wildcards)', async () => {
    const [board] = (await call('GET', '/api/boards')).json();
    const { columns } = (await call('GET', `/api/boards/${board.id}`)).json();
    const a = (await call('POST', `/api/boards/${board.id}/cards`, { column_id: columns[0].id, title: 'Fix 100% CPU bug' })).json();
    await call('POST', `/api/boards/${board.id}/cards`, { column_id: columns[0].id, title: 'Unrelated', description: 'about cpu' });
    expect((await call('GET', '/api/search?q=100%25')).json().map((c: { id: number }) => c.id)).toEqual([a.id]);
    expect((await call('GET', '/api/search?q=cpu')).json()).toHaveLength(2);
    await call('PATCH', `/api/cards/${a.id}`, { archived: true });
    expect((await call('GET', '/api/search?q=cpu')).json()).toHaveLength(1);
  });

  it('refuses to delete the last column', async () => {
    const board = (await call('POST', '/api/boards', { name: 'Solo', columns: ['Only'] })).json();
    const { columns } = (await call('GET', `/api/boards/${board.id}`)).json();
    expect((await call('DELETE', `/api/columns/${columns[0].id}`)).statusCode).toBe(409);
  });

  it('round-trips a board through JSON export and import', async () => {
    const [board] = (await call('GET', '/api/boards')).json();
    const { columns } = (await call('GET', `/api/boards/${board.id}`)).json();
    await call('POST', `/api/boards/${board.id}/cards`, { column_id: columns[1].id, title: 'Exported', labels: ['x'] });
    const exported = (await call('GET', `/api/boards/${board.id}/export`)).json();
    expect(exported.format).toBe('taskforge/v1');
    const imported = (await call('POST', '/api/import', exported)).json();
    const detail = (await call('GET', `/api/boards/${imported.id}`)).json();
    expect(detail.columns).toHaveLength(3);
    expect(detail.cards[0]).toMatchObject({ title: 'Exported', labels: ['x'], column_id: detail.columns[1].id });
    expect((await call('POST', '/api/import', { nope: true })).statusCode).toBe(400);
  });
});

describe('optimistic concurrency', () => {
  it('lets exactly one of two stale writers win (412 carries the current card)', async () => {
    const [board] = (await call('GET', '/api/boards')).json();
    const { columns } = (await call('GET', `/api/boards/${board.id}`)).json();
    const card = (await call('POST', `/api/boards/${board.id}/cards`, { column_id: columns[0].id, title: 'Shared' })).json();

    const tabA = await call('PATCH', `/api/cards/${card.id}`, { title: 'From tab A' }, { 'if-match': '"1"' });
    const tabB = await call('PATCH', `/api/cards/${card.id}`, { title: 'From tab B' }, { 'if-match': '"1"' });
    expect(tabA.statusCode).toBe(200);
    expect(tabB.statusCode).toBe(412);
    expect(tabB.json().current).toMatchObject({ title: 'From tab A', version: 2 });
    expect(tabB.headers.etag).toBe('"2"');
    expect((await call('GET', `/api/cards/${card.id}`)).json().title).toBe('From tab A');
  });

  it('uses strong comparison: weak or malformed tags never match, * and lists do', async () => {
    const [board] = (await call('GET', '/api/boards')).json();
    const { columns } = (await call('GET', `/api/boards/${board.id}`)).json();
    const card = (await call('POST', `/api/boards/${board.id}/cards`, { column_id: columns[0].id, title: 'T' })).json();
    expect((await call('PATCH', `/api/cards/${card.id}`, { title: 'a' }, { 'if-match': 'W/"1"' })).statusCode).toBe(412);
    expect((await call('PATCH', `/api/cards/${card.id}`, { title: 'a' }, { 'if-match': '1' })).statusCode).toBe(412);
    expect((await call('PATCH', `/api/cards/${card.id}`, { title: 'a' }, { 'if-match': '"7", "1"' })).statusCode).toBe(200);
    expect((await call('PATCH', `/api/cards/${card.id}`, { title: 'b' }, { 'if-match': '*' })).statusCode).toBe(200);
    expect((await call('DELETE', `/api/cards/${card.id}`, undefined, { 'if-match': '"1"' })).statusCode).toBe(412);
    expect((await call('DELETE', `/api/cards/${card.id}`, undefined, { 'if-match': '"3"' })).statusCode).toBe(204);
    expect((await call('GET', `/api/cards/${card.id}`)).statusCode).toBe(404);
  });

  it('is atomic across two database connections (two server processes)', async () => {
    const { mkdtempSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { createService } = await import('../src/service.ts');
    const file = join(mkdtempSync(join(tmpdir(), 'tf-')), 'race.db');
    const db1 = openDb(file);
    const db2 = openDb(file);
    const s1 = createService(db1);
    const s2 = createService(db2);
    const board = s1.createBoard({ name: 'Race' });
    const col = s1.boardDetail(board.id).columns[0];
    const card = s1.createCard(board.id, { column_id: col.id, title: 'x' });
    s1.updateCard(card.id, { title: 'one' }, new Set([1]));
    expect(() => s2.updateCard(card.id, { title: 'two' }, new Set([1]))).toThrow(/changed this first/);
    expect(s2.getCard(card.id)?.title).toBe('one');
    db1.close();
    db2.close();
  });
});

describe('live updates (SSE)', () => {
  it('streams a change event after a successful write, and nothing for a failed one', async () => {
    await ctx.app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = ctx.app.server.address() as AddressInfo;
    const controller = new AbortController();
    const res = await fetch(`http://127.0.0.1:${port}/api/events`, { headers: { cookie }, signal: controller.signal });
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let text = '';
    const readUntil = async (needle: string) => {
      while (!text.includes(needle)) text += decoder.decode((await reader.read()).value);
    };
    await readUntil('retry: 2000');

    const base = `http://127.0.0.1:${port}`;
    const headers = { cookie, 'x-csrf-token': csrf, 'content-type': 'application/json' };
    const bad = await fetch(`${base}/api/boards`, { method: 'POST', headers, body: JSON.stringify({ name: '' }) });
    expect(bad.status).toBe(400);
    const ok = await fetch(`${base}/api/boards`, { method: 'POST', headers: { ...headers, 'x-client-id': 'tab-1' }, body: JSON.stringify({ name: 'Live' }) });
    const board = await ok.json();
    await readUntil('event: change');
    const events = text.split('\n\n').filter((e) => e.includes('event: change'));
    expect(events).toHaveLength(1);
    const data = JSON.parse(events[0].split('data: ')[1]);
    expect(data).toEqual({ kind: 'board', op: 'created', boardId: board.id, by: 'tab-1' });
    controller.abort();
  });

  it('refuses a stream without a session and closes streams whose session ended', async () => {
    await ctx.app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = ctx.app.server.address() as AddressInfo;
    expect((await fetch(`http://127.0.0.1:${port}/api/events`)).status).toBe(401);
    const res = await fetch(`http://127.0.0.1:${port}/api/events`, { headers: { cookie } });
    const reader = res.body!.getReader();
    await reader.read();
    await fetch(`http://127.0.0.1:${port}/api/auth/logout`, { method: 'POST', headers: { cookie, 'x-csrf-token': csrf } });
    let done = false;
    while (!done) done = (await reader.read()).done; // heartbeat (50 ms) re-checks the session and ends the stream
    expect(done).toBe(true);
  });
});
