import type { DatabaseSync } from 'node:sqlite';
import { AppError } from './errors.ts';

export const PRIORITIES = ['none', 'low', 'medium', 'high', 'urgent'] as const;
export type Priority = (typeof PRIORITIES)[number];
export interface ChecklistItem { id: string; text: string; done: boolean }
export interface Board { id: number; name: string; emoji: string; position: number; version: number; created_at: string }
export interface Column { id: number; board_id: number; name: string; color: string; position: number; version: number }
export interface Card {
  id: number; board_id: number; column_id: number; title: string; description: string; priority: Priority;
  due_date: string | null; labels: string[]; checklist: ChecklistItem[]; position: number; archived: boolean;
  assignees: number[]; reminder_at: string | null; reminded: boolean;
  version: number; created_at: string; updated_at: string;
}
export interface Comment { id: number; card_id: number; user_id: number; username: string; body: string; created_at: string }

type Row = Record<string, unknown>;
const toCard = (r: Row): Card => ({
  ...(r as unknown as Card),
  labels: JSON.parse(r.labels as string) as string[],
  checklist: JSON.parse(r.checklist as string) as ChecklistItem[],
  assignees: JSON.parse((r.assignees as string) ?? '[]') as number[],
  archived: Boolean(r.archived),
  reminded: Boolean(r.reminded),
});
/** Reminder time: an ISO 8601 instant, stored normalised to UTC (sortable as text). */
const reminderAt = (v: unknown): string | null => {
  if (v === null) return null;
  if (typeof v !== 'string' || v.length > 40 || Number.isNaN(Date.parse(v))) {
    throw new AppError(400, 'invalid_reminder_at', 'reminder_at: an ISO 8601 date-time or null');
  }
  return new Date(v).toISOString();
};

const str = (v: unknown, field: string, min: number, max: number): string => {
  if (typeof v !== 'string' || v.trim().length < min || v.trim().length > max) {
    throw new AppError(400, `invalid_${field}`, `${field}: ${min}-${max} characters`);
  }
  return v.trim();
};
const color = (v: unknown) => {
  if (typeof v !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(v)) throw new AppError(400, 'invalid_color', 'color: #rrggbb');
  return v;
};
const dueDate = (v: unknown): string | null => {
  if (v === null) return null;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`)) ||
    new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) !== v) {
    throw new AppError(400, 'invalid_due_date', 'due_date: a real YYYY-MM-DD date or null');
  }
  return v;
};
const labels = (v: unknown): string[] => {
  if (!Array.isArray(v) || v.length > 20 || v.some((l) => typeof l !== 'string' || !l.trim() || l.length > 30)) {
    throw new AppError(400, 'invalid_labels', 'labels: up to 20 strings of 1-30 characters');
  }
  return [...new Set(v.map((l: string) => l.trim()))];
};
const checklist = (v: unknown): ChecklistItem[] => {
  if (!Array.isArray(v) || v.length > 100) throw new AppError(400, 'invalid_checklist', 'checklist: up to 100 items');
  return v.map((i: Partial<ChecklistItem>) => {
    if (!i || typeof i.text !== 'string' || !i.text.trim() || i.text.length > 300 || typeof i.id !== 'string') {
      throw new AppError(400, 'invalid_checklist', 'checklist item: {id, text (1-300), done}');
    }
    return { id: i.id.slice(0, 40), text: i.text.trim(), done: Boolean(i.done) };
  });
};

/** Parses an If-Match header into the set of acceptable versions; null means "no precondition". */
export function parseIfMatch(header: string | undefined): Set<number> | '*' | null {
  if (header === undefined) return null;
  if (header.trim() === '*') return '*';
  const out = new Set<number>();
  for (const part of header.split(',')) {
    const m = /^\s*"(\d+)"\s*$/.exec(part); // strong comparison: W/"3" never matches
    if (m) out.add(Number(m[1]));
  }
  return out;
}

export function createService(db: DatabaseSync) {
  const nextPos = (table: 'boards' | 'columns' | 'cards', where = '1', ...args: (string | number)[]) =>
    ((db.prepare(`SELECT MAX(position) AS p FROM ${table} WHERE ${where}`).get(...args) as { p: number | null }).p ?? 0) + 1000;

  /**
   * Optimistic concurrency: the version check and the write are ONE statement (UPDATE ... WHERE version IN (...)),
   * so two writers that saw the same version cannot both win, even across processes.
   */
  function versionedUpdate<T>(table: 'boards' | 'columns' | 'cards', id: number, ifMatch: Set<number> | '*' | null,
    sets: Record<string, unknown>, get: (id: number) => T | undefined): T {
    const cols = Object.keys(sets);
    const assign = [...cols.map((c) => `${c} = ?`), 'version = version + 1'];
    if (table === 'cards') assign.push("updated_at = datetime('now')");
    let sql = `UPDATE ${table} SET ${assign.join(', ')} WHERE id = ?`;
    const params = [...cols.map((c) => sets[c] as string | number | null), id];
    if (ifMatch instanceof Set) {
      sql += ` AND version IN (${[...ifMatch].map(() => '?').join(',') || 'NULL'})`;
      params.push(...ifMatch);
    }
    const res = db.prepare(sql).run(...params);
    const current = get(id);
    if (!current) throw new AppError(404, 'not_found', `${table.slice(0, -1)} not found`);
    if (res.changes === 0) throw new AppError(412, 'precondition_failed', 'Someone else changed this first', { current });
    return current;
  }

  const getBoard = (id: number) => db.prepare('SELECT * FROM boards WHERE id = ?').get(id) as Board | undefined;
  const getColumn = (id: number) => db.prepare('SELECT * FROM columns WHERE id = ?').get(id) as Column | undefined;
  const getCard = (id: number) => {
    const r = db.prepare('SELECT * FROM cards WHERE id = ?').get(id) as Row | undefined;
    return r ? toCard(r) : undefined;
  };
  const must = <T>(v: T | undefined, what: string): T => {
    if (!v) throw new AppError(404, 'not_found', `${what} not found`);
    return v;
  };

  const svc = {
    getBoard, getColumn, getCard,
    listBoards: () => db.prepare('SELECT * FROM boards ORDER BY position').all() as unknown as Board[],

    createBoard(input: { name?: unknown; emoji?: unknown; columns?: unknown }) {
      const name = str(input.name, 'name', 1, 80);
      const emoji = input.emoji === undefined ? '📋' : str(input.emoji, 'emoji', 1, 8);
      const board = db.prepare('INSERT INTO boards (name, emoji, position) VALUES (?, ?, ?) RETURNING *')
        .get(name, emoji, nextPos('boards')) as unknown as Board;
      const cols = input.columns === undefined ? ['To do', 'In progress', 'Done'] : input.columns;
      if (!Array.isArray(cols)) throw new AppError(400, 'invalid_columns', 'columns: array of names');
      const palette = ['#8b5cf6', '#06b6d4', '#22c55e', '#f59e0b', '#ef4444', '#ec4899'];
      cols.forEach((c, i) => svc.createColumn(board.id, { name: c, color: palette[i % palette.length] }));
      return board;
    },
    updateBoard(id: number, input: Row, ifMatch: Set<number> | '*' | null) {
      must(getBoard(id), 'board');
      const sets: Row = {};
      if (input.name !== undefined) sets.name = str(input.name, 'name', 1, 80);
      if (input.emoji !== undefined) sets.emoji = str(input.emoji, 'emoji', 1, 8);
      return versionedUpdate('boards', id, ifMatch, sets, getBoard);
    },
    deleteBoard(id: number) {
      must(getBoard(id), 'board');
      db.prepare('DELETE FROM boards WHERE id = ?').run(id);
    },
    boardDetail(id: number) {
      const board = must(getBoard(id), 'board');
      const columns = db.prepare('SELECT * FROM columns WHERE board_id = ? ORDER BY position').all(id) as unknown as Column[];
      const cards = (db.prepare('SELECT * FROM cards WHERE board_id = ? ORDER BY position').all(id) as Row[]).map(toCard);
      return { board, columns, cards };
    },

    createColumn(boardId: number, input: Row) {
      must(getBoard(boardId), 'board');
      const name = str(input.name, 'name', 1, 60);
      const c = input.color === undefined ? '#8b5cf6' : color(input.color);
      return db.prepare('INSERT INTO columns (board_id, name, color, position) VALUES (?, ?, ?, ?) RETURNING *')
        .get(boardId, name, c, nextPos('columns', 'board_id = ?', boardId)) as unknown as Column;
    },
    updateColumn(id: number, input: Row, ifMatch: Set<number> | '*' | null) {
      must(getColumn(id), 'column');
      const sets: Row = {};
      if (input.name !== undefined) sets.name = str(input.name, 'name', 1, 60);
      if (input.color !== undefined) sets.color = color(input.color);
      if (input.position !== undefined) {
        if (typeof input.position !== 'number' || !Number.isFinite(input.position)) throw new AppError(400, 'invalid_position', 'position: number');
        sets.position = input.position;
      }
      return versionedUpdate('columns', id, ifMatch, sets, getColumn);
    },
    deleteColumn(id: number) {
      const col = must(getColumn(id), 'column');
      const n = (db.prepare('SELECT COUNT(*) AS n FROM columns WHERE board_id = ?').get(col.board_id) as { n: number }).n;
      if (n <= 1) throw new AppError(409, 'last_column', 'A board needs at least one column');
      db.prepare('DELETE FROM columns WHERE id = ?').run(id);
      return col;
    },

    createCard(boardId: number, input: Row) {
      must(getBoard(boardId), 'board');
      const columnId = Number(input.column_id);
      const col = getColumn(columnId);
      if (!col || col.board_id !== boardId) throw new AppError(400, 'invalid_column', 'column_id must belong to this board');
      const r = db.prepare(`INSERT INTO cards (board_id, column_id, title, description, priority, due_date, labels, checklist, position)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`).get(
        boardId, columnId, str(input.title, 'title', 1, 200),
        input.description === undefined ? '' : str(input.description, 'description', 0, 20000),
        svc.priority(input.priority ?? 'none'),
        input.due_date === undefined ? null : dueDate(input.due_date),
        JSON.stringify(input.labels === undefined ? [] : labels(input.labels)),
        JSON.stringify(input.checklist === undefined ? [] : checklist(input.checklist)),
        typeof input.position === 'number' ? input.position : nextPos('cards', 'column_id = ?', columnId),
      ) as Row;
      return toCard(r);
    },
    priority(v: unknown): Priority {
      if (!PRIORITIES.includes(v as Priority)) throw new AppError(400, 'invalid_priority', `priority: ${PRIORITIES.join('|')}`);
      return v as Priority;
    },
    updateCard(id: number, input: Row, ifMatch: Set<number> | '*' | null) {
      const card = must(getCard(id), 'card');
      const sets: Row = {};
      if (input.title !== undefined) sets.title = str(input.title, 'title', 1, 200);
      if (input.description !== undefined) sets.description = str(input.description, 'description', 0, 20000);
      if (input.priority !== undefined) sets.priority = svc.priority(input.priority);
      if (input.due_date !== undefined) sets.due_date = dueDate(input.due_date);
      if (input.labels !== undefined) sets.labels = JSON.stringify(labels(input.labels));
      if (input.checklist !== undefined) sets.checklist = JSON.stringify(checklist(input.checklist));
      if (input.archived !== undefined) sets.archived = input.archived ? 1 : 0;
      if (input.reminder_at !== undefined) { sets.reminder_at = reminderAt(input.reminder_at); sets.reminded = 0; }
      if (input.assignees !== undefined) {
        const ids = input.assignees;
        if (!Array.isArray(ids) || ids.length > 20 || ids.some((i) => !Number.isInteger(i))) {
          throw new AppError(400, 'invalid_assignees', 'assignees: up to 20 user ids');
        }
        const known = new Set((db.prepare('SELECT id FROM users').all() as { id: number }[]).map((u) => u.id));
        if (ids.some((i: number) => !known.has(i))) throw new AppError(400, 'invalid_assignees', 'assignees: unknown user');
        sets.assignees = JSON.stringify([...new Set(ids as number[])]);
      }
      if (input.column_id !== undefined) {
        const col = getColumn(Number(input.column_id));
        if (!col || col.board_id !== card.board_id) throw new AppError(400, 'invalid_column', 'column_id must belong to the same board');
        sets.column_id = col.id;
      }
      if (input.position !== undefined) {
        if (typeof input.position !== 'number' || !Number.isFinite(input.position)) throw new AppError(400, 'invalid_position', 'position: number');
        sets.position = input.position;
      }
      return versionedUpdate('cards', id, ifMatch, sets, getCard);
    },
    deleteCard(id: number, ifMatch: Set<number> | '*' | null) {
      const card = must(getCard(id), 'card');
      if (ifMatch instanceof Set && !ifMatch.has(card.version)) {
        throw new AppError(412, 'precondition_failed', 'Someone else changed this first', { current: card });
      }
      db.prepare('DELETE FROM cards WHERE id = ?').run(id);
      return card;
    },
    listComments(cardId: number) {
      must(getCard(cardId), 'card');
      return db.prepare(`SELECT c.id, c.card_id, c.user_id, u.username, c.body, c.created_at FROM comments c
        JOIN users u ON u.id = c.user_id WHERE c.card_id = ? ORDER BY c.id`).all(cardId) as unknown as Comment[];
    },
    addComment(cardId: number, userId: number, body: unknown) {
      const card = must(getCard(cardId), 'card');
      const text = str(body, 'body', 1, 5000);
      const { id } = db.prepare('INSERT INTO comments (card_id, user_id, body) VALUES (?, ?, ?) RETURNING id').get(cardId, userId, text) as { id: number };
      return { card, comment: svc.listComments(cardId).find((c) => c.id === id)! };
    },
    deleteComment(id: number, userId: number, isAdmin: boolean) {
      const row = db.prepare('SELECT c.user_id, k.board_id, k.id AS card_id FROM comments c JOIN cards k ON k.id = c.card_id WHERE c.id = ?')
        .get(id) as { user_id: number; board_id: number; card_id: number } | undefined;
      if (!row) throw new AppError(404, 'not_found', 'comment not found');
      if (row.user_id !== userId && !isAdmin) throw new AppError(403, 'not_author', 'Only the author or an admin can delete a comment');
      db.prepare('DELETE FROM comments WHERE id = ?').run(id);
      return row;
    },
    /** Marks every reminder that is due as sent and returns those cards (one UPDATE, so each fires once). */
    takeDueReminders(now = new Date()) {
      return (db.prepare(`UPDATE cards SET reminded = 1 WHERE reminded = 0 AND archived = 0 AND reminder_at IS NOT NULL
        AND reminder_at <= ? RETURNING *`).all(now.toISOString()) as Row[]).map(toCard);
    },

    search(q: string) {
      const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
      return (db.prepare(`SELECT * FROM cards WHERE archived = 0 AND (title LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\')
        ORDER BY updated_at DESC LIMIT 50`).all(like, like) as Row[]).map(toCard);
    },

    exportBoard(id: number) {
      const { board, columns, cards } = svc.boardDetail(id);
      return {
        format: 'taskforge/v1', exported_at: new Date().toISOString(),
        board: { name: board.name, emoji: board.emoji },
        columns: columns.map((c) => ({
          name: c.name, color: c.color,
          cards: cards.filter((k) => k.column_id === c.id).map((k) => ({
            title: k.title, description: k.description, priority: k.priority, due_date: k.due_date,
            labels: k.labels, checklist: k.checklist, archived: k.archived,
          })),
        })),
      };
    },
    importBoard(data: unknown) {
      const d = data as { format?: string; board?: Row; columns?: { name: unknown; color?: unknown; cards?: Row[] }[] };
      if (!d || d.format !== 'taskforge/v1' || !d.board || !Array.isArray(d.columns)) {
        throw new AppError(400, 'invalid_import', 'Expected a taskforge/v1 export');
      }
      db.exec('BEGIN');
      try {
        const board = svc.createBoard({ name: d.board.name, emoji: d.board.emoji, columns: [] });
        for (const c of d.columns) {
          const col = svc.createColumn(board.id, { name: c.name, color: c.color ?? '#8b5cf6' });
          for (const k of c.cards ?? []) {
            const card = svc.createCard(board.id, { ...k, archived: undefined, column_id: col.id });
            if (k.archived) db.prepare('UPDATE cards SET archived = 1 WHERE id = ?').run(card.id);
          }
        }
        db.exec('COMMIT');
        return board;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
  };
  return svc;
}
export type Service = ReturnType<typeof createService>;
