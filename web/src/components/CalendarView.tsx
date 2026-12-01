import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Card } from '../api';
import { localToday, PRIORITY_COLORS } from '../filters';
import type { Strings } from '../i18n';

/** Month grid (weeks start on Monday) with every card that has a due date. */
export function monthGrid(year: number, month: number): string[] {
  const first = new Date(year, month, 1, 12);
  const start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7));
  return Array.from({ length: 42 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return localToday(d);
  });
}

export function CalendarView({ cards, t, onOpen, lang }: { cards: Card[]; t: Strings; onOpen: (c: Card) => void; lang: string }) {
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const days = monthGrid(ym.y, ym.m);
  const today = localToday();
  const monthKey = `${ym.y}-${String(ym.m + 1).padStart(2, '0')}`;
  const shift = (n: number) => setYm(({ y, m }) => ({ y: m + n < 0 ? y - 1 : m + n > 11 ? y + 1 : y, m: (m + n + 12) % 12 }));
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(lang, { weekday: 'short' }));
  return (
    <div className="calendar glass">
      <header className="cal-head">
        <button className="icon-btn" onClick={() => shift(-1)} aria-label="Previous month"><ChevronLeft size={18} /></button>
        <h2>{new Date(ym.y, ym.m, 1).toLocaleDateString(lang, { month: 'long', year: 'numeric' })}</h2>
        <button className="icon-btn" onClick={() => shift(1)} aria-label="Next month"><ChevronRight size={18} /></button>
        <button className="btn ghost" onClick={() => setYm({ y: now.getFullYear(), m: now.getMonth() })}>{t.today}</button>
      </header>
      <div className="cal-grid">
        {weekdays.map((w) => <div key={w} className="cal-weekday">{w}</div>)}
        {days.map((d) => (
          <div key={d} className={`cal-day ${d.startsWith(monthKey) ? '' : 'other'} ${d === today ? 'today' : ''}`}>
            <span className="cal-num">{Number(d.slice(8))}</span>
            {cards.filter((c) => c.due_date === d).map((c) => (
              <button key={c.id} className="cal-card" onClick={() => onOpen(c)} style={{ ['--pc' as string]: PRIORITY_COLORS[c.priority] }}>{c.title}</button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
