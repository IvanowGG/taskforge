import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Archive, ArchiveRestore, Trash2, X, Plus, Bell, Send } from 'lucide-react';
import { api, type Card, type Column, type Comment, type Priority, type User } from '../api';
import { labelColor, PRIORITY_COLORS } from '../filters';
import type { Strings } from '../i18n';

/** datetime-local value (local time, minutes) <-> ISO instant. */
export const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export function Avatar({ name, size = 24 }: { name: string; size?: number }) {
  return <span className="avatar" title={name} style={{ width: size, height: size, fontSize: size * 0.45, background: labelColor(name) }}>{name[0]?.toUpperCase()}</span>;
}

function Comments({ cardId, me, t, tick }: { cardId: number; me: User; t: Strings; tick: number }) {
  const [list, setList] = useState<Comment[]>([]);
  const [body, setBody] = useState('');
  useEffect(() => { api.comments(cardId).then(setList).catch(() => setList([])); }, [cardId, tick]);
  const send = async () => {
    if (!body.trim()) return;
    const c = await api.addComment(cardId, body.trim());
    setList((l) => [...l, c]);
    setBody('');
  };
  return (
    <section>
      <div className="section-head"><h3>{t.comments}</h3>{list.length > 0 && <span className="muted">{list.length}</span>}</div>
      <ul className="comments">
        {list.map((c) => (
          <li key={c.id}>
            <Avatar name={c.username} size={28} />
            <div className="comment-body">
              <div className="comment-meta"><b>{c.username}</b><span className="muted tiny">{new Date(`${c.created_at.replace(' ', 'T')}Z`).toLocaleString()}</span>
                {(c.user_id === me.id || me.is_admin === 1) && (
                  <button className="icon-btn subtle" aria-label="Delete comment" onClick={async () => { await api.deleteComment(c.id); setList((l) => l.filter((x) => x.id !== c.id)); }}><X size={13} /></button>
                )}
              </div>
              <Markdown text={c.body} />
            </div>
          </li>
        ))}
      </ul>
      <form className="comment-form" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <Avatar name={me.username} size={28} />
        <input value={body} onChange={(e) => setBody(e.target.value)} placeholder={t.addComment} aria-label={t.addComment} maxLength={5000} />
        <button className="btn primary" type="submit" aria-label={t.send}><Send size={14} /></button>
      </form>
    </section>
  );
}

interface Props {
  card: Card; columns: Column[]; t: Strings; users: User[]; me: User; commentTick: number;
  onSave: (patch: Partial<Card>) => void; onClose: () => void; onDelete: () => void;
}

export function Markdown({ text }: { text: string }) {
  // react-markdown never renders raw HTML, so user text cannot inject markup.
  return <div className="markdown"><ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown></div>;
}

export function CardModal({ card, columns, t, users, me, commentTick, onSave, onClose, onDelete }: Props) {
  const [tab, setTab] = useState<'write' | 'preview'>(card.description ? 'preview' : 'write');
  const [desc, setDesc] = useState(card.description);
  const [item, setItem] = useState('');
  const [label, setLabel] = useState('');
  const done = card.checklist.filter((i) => i.done).length;

  return (
    <motion.div className="overlay" onMouseDown={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="modal glass" role="dialog" aria-modal="true" aria-label={card.title} onMouseDown={(e) => e.stopPropagation()}
        initial={{ y: 24, scale: 0.97, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} exit={{ y: 16, scale: 0.98, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
        onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
        <header className="modal-head">
          <input key={card.version} className="modal-title" defaultValue={card.title} aria-label={t.title}
            onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== card.title) onSave({ title: v }); }} />
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </header>
        <div className="modal-grid">
          <div className="modal-main">
            <section>
              <div className="section-head">
                <h3>{t.description}</h3>
                <div className="segmented small">
                  <button className={tab === 'write' ? 'on' : ''} onClick={() => setTab('write')}>{t.write}</button>
                  <button className={tab === 'preview' ? 'on' : ''} onClick={() => { if (desc !== card.description) onSave({ description: desc }); setTab('preview'); }}>{t.preview}</button>
                </div>
              </div>
              {tab === 'write' ? (
                <textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={8} aria-label={t.description}
                  placeholder="**Markdown** supported: lists, `code`, tables, [links](https://example.com)"
                  onBlur={() => { if (desc !== card.description) onSave({ description: desc }); }} />
              ) : desc ? <Markdown text={desc} /> : <p className="muted">{t.noDescription}</p>}
            </section>
            <section>
              <div className="section-head">
                <h3>{t.checklist}</h3>
                {card.checklist.length > 0 && <span className="muted">{done}/{card.checklist.length}</span>}
              </div>
              {card.checklist.length > 0 && <div className="progress wide"><span style={{ width: `${(done / card.checklist.length) * 100}%` }} /></div>}
              <ul className="checklist">
                {card.checklist.map((i) => (
                  <li key={i.id} className={i.done ? 'done' : ''}>
                    <label>
                      <input type="checkbox" checked={i.done}
                        onChange={() => onSave({ checklist: card.checklist.map((x) => (x.id === i.id ? { ...x, done: !x.done } : x)) })} />
                      <span>{i.text}</span>
                    </label>
                    <button className="icon-btn subtle" aria-label={`Remove ${i.text}`}
                      onClick={() => onSave({ checklist: card.checklist.filter((x) => x.id !== i.id) })}><X size={14} /></button>
                  </li>
                ))}
              </ul>
              <form className="inline-add" onSubmit={(e) => {
                e.preventDefault();
                if (!item.trim()) return;
                onSave({ checklist: [...card.checklist, { id: Math.random().toString(36).slice(2, 10), text: item.trim(), done: false }] });
                setItem('');
              }}>
                <Plus size={15} /><input value={item} onChange={(e) => setItem(e.target.value)} placeholder={t.addItem} aria-label={t.addItem} />
              </form>
            </section>
            <Comments cardId={card.id} me={me} t={t} tick={commentTick} />
          </div>
          <aside className="modal-side">
            <label className="side-field">Status
              <select value={card.column_id} onChange={(e) => onSave({ column_id: Number(e.target.value) })}>
                {columns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <div className="side-field">{t.priority}
              <div className="prio-pick">
                {(['none', 'low', 'medium', 'high', 'urgent'] as Priority[]).map((p) => (
                  <button key={p} className={card.priority === p ? 'on' : ''} style={{ ['--pc' as string]: PRIORITY_COLORS[p] }}
                    onClick={() => onSave({ priority: p })} aria-pressed={card.priority === p}>{p === 'none' ? t.none : p}</button>
                ))}
              </div>
            </div>
            <label className="side-field">{t.due}
              <input type="date" value={card.due_date ?? ''} onChange={(e) => onSave({ due_date: e.target.value || null })} />
            </label>
            <div className="side-field">{t.assignees}
              <div className="assignee-pick">
                {users.map((u) => {
                  const on = card.assignees.includes(u.id);
                  return (
                    <button key={u.id} className={on ? 'on' : ''} aria-pressed={on} title={u.username}
                      onClick={() => onSave({ assignees: on ? card.assignees.filter((x) => x !== u.id) : [...card.assignees, u.id] })}>
                      <Avatar name={u.username} size={22} /><span>{u.username}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="side-field"><span><Bell size={12} /> {t.reminder}{card.reminded && ' ✓'}</span>
              <input type="datetime-local" value={toLocalInput(card.reminder_at)}
                onChange={(e) => onSave({ reminder_at: e.target.value ? new Date(e.target.value).toISOString() : null })} />
            </label>
            <div className="side-field">{t.labels}
              <div className="labels">
                {card.labels.map((l) => (
                  <button key={l} className="label removable" style={{ ['--lc' as string]: labelColor(l) }}
                    onClick={() => onSave({ labels: card.labels.filter((x) => x !== l) })} aria-label={`Remove label ${l}`}>{l} ×</button>
                ))}
              </div>
              <form onSubmit={(e) => { e.preventDefault(); if (label.trim()) { onSave({ labels: [...card.labels, label.trim()] }); setLabel(''); } }}>
                <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t.addLabel} aria-label={t.addLabel} maxLength={30} />
              </form>
            </div>
            <div className="side-actions">
              <button className="btn ghost" onClick={() => onSave({ archived: !card.archived })}>
                {card.archived ? <><ArchiveRestore size={15} /> {t.restore}</> : <><Archive size={15} /> {t.archive}</>}
              </button>
              <button className="btn danger" onClick={onDelete}><Trash2 size={15} /> {t.delete}</button>
            </div>
            <p className="muted tiny">v{card.version} · {card.updated_at} UTC</p>
          </aside>
        </div>
      </motion.div>
    </motion.div>
  );
}
