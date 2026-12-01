import { motion } from 'framer-motion';
import type { Card, Column } from '../api';
import { isOverdue, labelColor, PRIORITY_COLORS } from '../filters';
import type { Strings } from '../i18n';

export function ListView({ cards, columns, t, onOpen }: { cards: Card[]; columns: Column[]; t: Strings; onOpen: (c: Card) => void }) {
  const col = (id: number) => columns.find((c) => c.id === id);
  const sorted = [...cards].sort((a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || a.title.localeCompare(b.title));
  return (
    <div className="list-view glass">
      <table>
        <thead><tr><th>{t.title}</th><th>Status</th><th>{t.priority}</th><th>{t.labels}</th><th>{t.due}</th><th>{t.checklist}</th></tr></thead>
        <tbody>
          {sorted.map((c, i) => {
            const done = c.checklist.filter((x) => x.done).length;
            const column = col(c.column_id);
            return (
              <motion.tr key={c.id} onClick={() => onOpen(c)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(c); }}
                initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i * 0.015, 0.3) }}>
                <td className="strong">{c.title}</td>
                <td><span className="status"><i style={{ background: column?.color }} />{column?.name}</span></td>
                <td>{c.priority !== 'none' && <span className="prio-pill" style={{ ['--pc' as string]: PRIORITY_COLORS[c.priority] }}>{c.priority}</span>}</td>
                <td><div className="labels">{c.labels.map((l) => <span key={l} className="label" style={{ ['--lc' as string]: labelColor(l) }}>{l}</span>)}</div></td>
                <td className={isOverdue(c) ? 'danger-text' : ''}>{c.due_date ?? '—'}</td>
                <td>{c.checklist.length ? (
                  <div className="progress"><span style={{ width: `${(done / c.checklist.length) * 100}%` }} /><em>{done}/{c.checklist.length}</em></div>
                ) : '—'}</td>
              </motion.tr>
            );
          })}
        </tbody>
      </table>
      {sorted.length === 0 && <p className="empty">{t.noCards}</p>}
    </div>
  );
}
