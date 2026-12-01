import type { Card, Priority } from './api';

export interface Filters { text: string; priority: Priority | 'any'; label: string | null; due: 'any' | 'overdue' | 'week' | 'none'; archived: boolean }
export const EMPTY_FILTERS: Filters = { text: '', priority: 'any', label: null, due: 'any', archived: false };

/** Today in the user's local time zone as YYYY-MM-DD (toISOString would be UTC and off by a day near midnight). */
export const localToday = (d = new Date()) => d.toLocaleDateString('en-CA');

export function isOverdue(card: Card, today = localToday()): boolean {
  return card.due_date !== null && card.due_date < today;
}

export function applyFilters(cards: Card[], f: Filters, today = localToday()): Card[] {
  const text = f.text.trim().toLowerCase();
  const weekEnd = new Date(`${today}T12:00:00`);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const week = localToday(weekEnd);
  return cards.filter((c) => {
    if (c.archived !== f.archived) return false;
    if (text && !`${c.title} ${c.description} ${c.labels.join(' ')}`.toLowerCase().includes(text)) return false;
    if (f.priority !== 'any' && c.priority !== f.priority) return false;
    if (f.label && !c.labels.includes(f.label)) return false;
    if (f.due === 'overdue' && !isOverdue(c, today)) return false;
    if (f.due === 'week' && (!c.due_date || c.due_date < today || c.due_date > week)) return false;
    if (f.due === 'none' && c.due_date) return false;
    return true;
  });
}

/** Position for a card dropped between two neighbours (fractional indexing: one write per move). */
export function positionBetween(before: number | undefined, after: number | undefined): number {
  if (before === undefined && after === undefined) return 1000;
  if (before === undefined) return after! - 1000;
  if (after === undefined) return before + 1000;
  return (before + after) / 2;
}

/** Stable label colour from its text. */
export function labelColor(label: string): string {
  let h = 0;
  for (const ch of label) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 75% 60%)`;
}

export const PRIORITY_COLORS: Record<Priority, string> = {
  none: 'transparent', low: '#38bdf8', medium: '#facc15', high: '#fb923c', urgent: '#f43f5e',
};
