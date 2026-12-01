export type Priority = 'none' | 'low' | 'medium' | 'high' | 'urgent';
export interface ChecklistItem { id: string; text: string; done: boolean }
export interface Board { id: number; name: string; emoji: string; version: number }
export interface Column { id: number; board_id: number; name: string; color: string; position: number; version: number }
export interface Card {
  id: number; board_id: number; column_id: number; title: string; description: string; priority: Priority;
  due_date: string | null; labels: string[]; checklist: ChecklistItem[]; position: number; archived: boolean;
  assignees: number[]; reminder_at: string | null; reminded: boolean;
  version: number; created_at: string; updated_at: string;
}
export interface User { id: number; username: string; is_admin: number }
export interface Comment { id: number; card_id: number; user_id: number; username: string; body: string; created_at: string }
export interface BoardDetail { board: Board; columns: Column[]; cards: Card[] }

export class ApiError extends Error {
  status: number; code: string; current?: unknown;
  constructor(status: number, code: string, message: string, current?: unknown) {
    super(message); this.status = status; this.code = code; this.current = current;
  }
}

/** Identifies this tab, so it can ignore the live events its own writes caused. */
export const CLIENT_ID = Math.random().toString(36).slice(2);
let csrf = '';
export const setCsrf = (t: string) => { csrf = t; };

export async function request<T>(method: string, url: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(method !== 'GET' ? { 'X-CSRF-Token': csrf, 'X-Client-Id': CLIENT_ID } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error?.code ?? 'error', data.error?.message ?? res.statusText, data.current);
  return data as T;
}

export const api = {
  setupStatus: () => request<{ needsSetup: boolean }>('GET', '/api/setup'),
  setup: (username: string, password: string) => request<{ user: User; csrf: string }>('POST', '/api/setup', { username, password }),
  login: (username: string, password: string) => request<{ user: User; csrf: string }>('POST', '/api/auth/login', { username, password }),
  me: () => request<{ user: User; csrf: string; settings: unknown }>('GET', '/api/auth/me'),
  logout: () => request<void>('POST', '/api/auth/logout'),
  saveSettings: (s: unknown) => request<void>('PUT', '/api/me/settings', s),
  boards: () => request<Board[]>('GET', '/api/boards'),
  board: (id: number) => request<BoardDetail>('GET', `/api/boards/${id}`),
  createBoard: (name: string, emoji = '📋') => request<Board>('POST', '/api/boards', { name, emoji }),
  deleteBoard: (id: number) => request<void>('DELETE', `/api/boards/${id}`),
  createColumn: (boardId: number, name: string, color?: string) => request<Column>('POST', `/api/boards/${boardId}/columns`, { name, color }),
  updateColumn: (c: Column, patch: Partial<Column>) => request<Column>('PATCH', `/api/columns/${c.id}`, patch),
  deleteColumn: (id: number) => request<void>('DELETE', `/api/columns/${id}`),
  createCard: (boardId: number, input: Partial<Card> & { column_id: number; title: string }) =>
    request<Card>('POST', `/api/boards/${boardId}/cards`, input),
  /** Sends the version the user saw: a stale edit gets 412 instead of silently overwriting someone else. */
  updateCard: (c: Card, patch: Partial<Card>) => request<Card>('PATCH', `/api/cards/${c.id}`, patch, { 'If-Match': `"${c.version}"` }),
  deleteCard: (c: Card) => request<void>('DELETE', `/api/cards/${c.id}`, undefined, { 'If-Match': `"${c.version}"` }),
  users: () => request<User[]>('GET', '/api/users'),
  addUser: (username: string, password: string) => request<User>('POST', '/api/users', { username, password }),
  comments: (cardId: number) => request<Comment[]>('GET', `/api/cards/${cardId}/comments`),
  addComment: (cardId: number, body: string) => request<Comment>('POST', `/api/cards/${cardId}/comments`, { body }),
  deleteComment: (id: number) => request<void>('DELETE', `/api/comments/${id}`),
  search: (q: string) => request<Card[]>('GET', `/api/search?q=${encodeURIComponent(q)}`),
  exportBoard: (id: number) => request<unknown>('GET', `/api/boards/${id}/export`),
  importBoard: (data: unknown) => request<Board>('POST', '/api/import', data),
};
