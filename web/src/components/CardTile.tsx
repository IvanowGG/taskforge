import { CalendarDays, CheckSquare, AlignLeft } from 'lucide-react';
import type { Card, User } from '../api';
import { Avatar } from './CardModal';
import { isOverdue, labelColor, PRIORITY_COLORS } from '../filters';

export function CardTile({ card, onOpen, dragging, users = [] }: { card: Card; onOpen?: () => void; dragging?: boolean; users?: User[] }) {
  const people = users.filter((u) => card.assignees.includes(u.id));
  const done = card.checklist.filter((i) => i.done).length;
  const overdue = isOverdue(card);
  return (
    <div className={`card-tile ${dragging ? 'dragging' : ''}`} onClick={onOpen} role="button" tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpen?.(); }} aria-label={card.title}>
      {card.priority !== 'none' && <span className="prio-bar" style={{ background: PRIORITY_COLORS[card.priority] }} title={card.priority} />}
      {card.labels.length > 0 && (
        <div className="labels">{card.labels.map((l) => <span key={l} className="label" style={{ ['--lc' as string]: labelColor(l) }}>{l}</span>)}</div>
      )}
      <div className="card-title">{card.title}</div>
      {(card.due_date || card.checklist.length > 0 || card.description || people.length > 0) && (
        <div className="card-meta">
          {card.due_date && <span className={`chip ${overdue ? 'danger' : ''}`}><CalendarDays size={13} />{card.due_date.slice(5)}</span>}
          {card.checklist.length > 0 && (
            <span className={`chip ${done === card.checklist.length ? 'ok' : ''}`}><CheckSquare size={13} />{done}/{card.checklist.length}</span>
          )}
          {card.description && <span className="chip"><AlignLeft size={13} /></span>}
          {card.priority !== 'none' && <span className="chip prio" style={{ color: PRIORITY_COLORS[card.priority] }}>{card.priority}</span>}
          {people.length > 0 && <span className="avatars">{people.map((u) => <Avatar key={u.id} name={u.username} size={22} />)}</span>}
        </div>
      )}
    </div>
  );
}
