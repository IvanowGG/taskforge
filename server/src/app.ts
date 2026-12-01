import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { createAuth, SESSION_MS, type Session } from './auth.ts';
import { AppError } from './errors.ts';
import { createEventHub } from './events.ts';
import { createService, parseIfMatch } from './service.ts';

export interface AppOptions {
  db: DatabaseSync; staticDir?: string; secureCookies?: boolean; trustProxy?: boolean; heartbeatMs?: number; reminderMs?: number;
}
const COOKIE = 'tf_session';

declare module 'fastify' {
  interface FastifyRequest { session: Session | null }
}

export async function buildApp(opts: AppOptions) {
  const app = Fastify({ logger: false, bodyLimit: 8 * 1024 * 1024, trustProxy: opts.trustProxy ?? false });
  const auth = createAuth(opts.db);
  const svc = createService(opts.db);
  const hub = createEventHub({ heartbeatMs: opts.heartbeatMs });
  // Due reminders are pushed to every open tab over the same SSE stream.
  const reminders = setInterval(() => {
    for (const card of svc.takeDueReminders()) {
      hub.publish('reminder', { cardId: card.id, boardId: card.board_id, title: card.title, assignees: card.assignees });
    }
  }, opts.reminderMs ?? 15_000);
  reminders.unref();
  app.addHook('onClose', async () => { clearInterval(reminders); hub.closeAll(); });
  await app.register(cookie);

  app.decorateRequest('session', null);
  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Content-Security-Policy',
      "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
  });

  app.setErrorHandler((err: Error & { statusCode?: number }, _req, reply) => {
    if (err instanceof AppError) {
      if (err.extra?.retryAfter) reply.header('Retry-After', String(err.extra.retryAfter));
      if (err.extra?.current) reply.header('ETag', `"${(err.extra.current as { version: number }).version}"`);
      return reply.status(err.status).send({ error: { code: err.code, message: err.message }, ...(err.extra?.current ? { current: err.extra.current } : {}) });
    }
    const status = err.statusCode && err.statusCode < 500 ? err.statusCode : 500;
    if (status === 500) console.error(err);
    return reply.status(status).send({ error: { code: status === 500 ? 'internal' : 'bad_request', message: status === 500 ? 'Internal error' : err.message } });
  });

  // Every /api route except a short public list needs a session; every non-GET also needs the CSRF token.
  const PUBLIC = new Set(['/api/health', '/api/setup', '/api/auth/login', '/api/auth/me']);
  app.addHook('preHandler', async (req: FastifyRequest) => {
    if (!req.url.startsWith('/api/')) return;
    req.session = auth.session(req.cookies[COOKIE]);
    const path = req.url.split('?')[0];
    if (PUBLIC.has(path)) return;
    if (!req.session) throw new AppError(401, 'unauthorized', 'Sign in first');
    if (req.method !== 'GET' && req.headers['x-csrf-token'] !== req.session.csrf) throw new AppError(403, 'csrf_failed', 'Missing or wrong CSRF token');
  });

  const setCookie = (reply: FastifyReply, token: string) => reply.setCookie(COOKIE, token, {
    path: '/', httpOnly: true, sameSite: 'strict', secure: opts.secureCookies ?? false, maxAge: SESSION_MS / 1000,
  });
  const id = (req: FastifyRequest) => {
    const n = Number((req.params as { id: string }).id);
    if (!Number.isInteger(n) || n < 1) throw new AppError(400, 'invalid_id', 'id must be a positive integer');
    return n;
  };
  const ifMatch = (req: FastifyRequest) => parseIfMatch(req.headers['if-match']);
  const body = (req: FastifyRequest) => (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const changed = (req: FastifyRequest, kind: string, op: string, boardId: number | null, extra: Record<string, unknown> = {}) =>
    hub.publish('change', { kind, op, boardId, by: req.headers['x-client-id'] ?? null, ...extra });

  app.get('/api/health', async () => ({ ok: true }));

  // ---- first run + accounts
  app.get('/api/setup', async () => ({ needsSetup: auth.needsSetup() }));
  app.post('/api/setup', async (req, reply) => {
    if (!auth.needsSetup()) throw new AppError(409, 'already_set_up', 'An admin already exists');
    const b = body(req);
    const user = auth.createUser(b.username, b.password, true);
    svc.createBoard({ name: 'Welcome to taskforge', emoji: '✨' });
    const s = auth.startSession(user);
    setCookie(reply, s.token);
    return reply.status(201).send({ user, csrf: s.csrf });
  });
  app.post('/api/auth/login', async (req, reply) => {
    const b = body(req);
    const s = auth.login(b.username, b.password, req.ip);
    setCookie(reply, s.token);
    return { user: s.user, csrf: s.csrf };
  });
  app.get('/api/auth/me', async (req) => {
    if (!req.session) throw new AppError(401, 'unauthorized', 'Sign in first');
    return { user: req.session.user, csrf: req.session.csrf, settings: auth.getSettings(req.session.user.id) };
  });
  app.post('/api/auth/logout', async (req, reply) => {
    auth.logout(req.session!.tokenHash);
    reply.clearCookie(COOKIE, { path: '/' });
    return reply.status(204).send();
  });
  app.put('/api/me/settings', async (req) => {
    auth.saveSettings(req.session!.user.id, req.body);
    return { ok: true };
  });
  app.get('/api/users', async () => auth.listUsers());
  app.post('/api/users', async (req, reply) => {
    if (!req.session!.user.is_admin) throw new AppError(403, 'admin_only', 'Only an admin can add members');
    const b = body(req);
    return reply.status(201).send(auth.createUser(b.username, b.password, false));
  });

  // ---- live updates
  app.get('/api/events', async (req, reply) => {
    const token = req.cookies[COOKIE];
    reply.hijack();
    if (!hub.attach(reply.raw, () => auth.session(token) !== null)) {
      reply.raw.writeHead(503, { 'Content-Type': 'application/json', 'Retry-After': '5' });
      reply.raw.end(JSON.stringify({ error: { code: 'too_many_listeners', message: 'Try again later' } }));
    }
  });

  // ---- boards
  app.get('/api/boards', async () => svc.listBoards());
  app.post('/api/boards', async (req, reply) => {
    const board = svc.createBoard(body(req));
    changed(req, 'board', 'created', board.id);
    return reply.status(201).header('ETag', `"${board.version}"`).send(board);
  });
  app.get('/api/boards/:id', async (req) => svc.boardDetail(id(req)));
  app.patch('/api/boards/:id', async (req, reply) => {
    const board = svc.updateBoard(id(req), body(req), ifMatch(req));
    changed(req, 'board', 'updated', board.id);
    return reply.header('ETag', `"${board.version}"`).send(board);
  });
  app.delete('/api/boards/:id', async (req, reply) => {
    svc.deleteBoard(id(req));
    changed(req, 'board', 'deleted', id(req));
    return reply.status(204).send();
  });
  app.get('/api/boards/:id/export', async (req, reply) =>
    reply.header('Content-Disposition', `attachment; filename="board-${id(req)}.json"`).send(svc.exportBoard(id(req))));
  app.post('/api/import', async (req, reply) => {
    const board = svc.importBoard(req.body);
    changed(req, 'board', 'created', board.id);
    return reply.status(201).send(board);
  });

  // ---- columns
  app.post('/api/boards/:id/columns', async (req, reply) => {
    const col = svc.createColumn(id(req), body(req));
    changed(req, 'column', 'created', col.board_id);
    return reply.status(201).header('ETag', `"${col.version}"`).send(col);
  });
  app.patch('/api/columns/:id', async (req, reply) => {
    const col = svc.updateColumn(id(req), body(req), ifMatch(req));
    changed(req, 'column', 'updated', col.board_id);
    return reply.header('ETag', `"${col.version}"`).send(col);
  });
  app.delete('/api/columns/:id', async (req, reply) => {
    const col = svc.deleteColumn(id(req));
    changed(req, 'column', 'deleted', col.board_id);
    return reply.status(204).send();
  });

  // ---- cards
  app.post('/api/boards/:id/cards', async (req, reply) => {
    const card = svc.createCard(id(req), body(req));
    changed(req, 'card', 'created', card.board_id, { id: card.id, version: card.version });
    return reply.status(201).header('ETag', `"${card.version}"`).send(card);
  });
  app.get('/api/cards/:id', async (req, reply) => {
    const card = svc.getCard(id(req));
    if (!card) throw new AppError(404, 'not_found', 'card not found');
    return reply.header('ETag', `"${card.version}"`).send(card);
  });
  app.patch('/api/cards/:id', async (req, reply) => {
    const card = svc.updateCard(id(req), body(req), ifMatch(req));
    changed(req, 'card', 'updated', card.board_id, { id: card.id, version: card.version });
    return reply.header('ETag', `"${card.version}"`).send(card);
  });
  app.delete('/api/cards/:id', async (req, reply) => {
    const card = svc.deleteCard(id(req), ifMatch(req));
    changed(req, 'card', 'deleted', card.board_id, { id: card.id });
    return reply.status(204).send();
  });
  app.get('/api/cards/:id/comments', async (req) => svc.listComments(id(req)));
  app.post('/api/cards/:id/comments', async (req, reply) => {
    const { card, comment } = svc.addComment(id(req), req.session!.user.id, body(req).body);
    changed(req, 'comment', 'created', card.board_id, { cardId: card.id });
    return reply.status(201).send(comment);
  });
  app.delete('/api/comments/:id', async (req, reply) => {
    const row = svc.deleteComment(id(req), req.session!.user.id, Boolean(req.session!.user.is_admin));
    changed(req, 'comment', 'deleted', row.board_id, { cardId: row.card_id });
    return reply.status(204).send();
  });
  app.get('/api/search', async (req) => {
    const q = String((req.query as { q?: string }).q ?? '').trim();
    return q ? svc.search(q.slice(0, 100)) : [];
  });

  // ---- built web app (production / Docker)
  if (opts.staticDir && existsSync(opts.staticDir)) {
    await app.register(fastifyStatic, { root: opts.staticDir, wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith('/api/') || req.method !== 'GET') {
        return reply.status(404).send({ error: { code: 'not_found', message: 'Not found' } });
      }
      return reply.sendFile('index.html');
    });
  }

  return { app, hub, svc, auth };
}
