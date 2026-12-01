import { useState } from 'react';
import {
  DndContext, DragOverlay, PointerSensor, KeyboardSensor, closestCorners, useSensor, useSensors, useDroppable,
  type DragEndEvent, type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Trash2 } from 'lucide-react';
import type { Card, Column, User } from '../api';
import { positionBetween } from '../filters';
import type { Strings } from '../i18n';
import { CardTile } from './CardTile';

interface Props {
  columns: Column[]; cards: Card[]; t: Strings; users: User[];
  onOpen: (c: Card) => void; onMove: (c: Card, columnId: number, position: number) => void;
  onAdd: (columnId: number, title: string) => void; onAddColumn: (name: string) => void;
  onRenameColumn: (c: Column, name: string) => void; onDeleteColumn: (c: Column) => void;
}

function SortableCard({ card, onOpen, users }: { card: Card; onOpen: () => void; users: User[] }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: `card-${card.id}` });
  return (
    <motion.div layout="position" ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.35 : 1 }}
      {...attributes} {...listeners} initial={{ opacity: 0, y: 8 }} animate={{ opacity: isDragging ? 0.35 : 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }}>
      <CardTile card={card} onOpen={onOpen} users={users} />
    </motion.div>
  );
}

function ColumnView({ column, cards, t, users, onOpen, onAdd, onRename, onDelete }: {
  column: Column; cards: Card[]; t: Strings; users: User[]; onOpen: (c: Card) => void; onAdd: (title: string) => void;
  onRename: (name: string) => void; onDelete: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `col-${column.id}` });
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  return (
    <section className={`column glass ${isOver ? 'over' : ''}`} aria-label={column.name}>
      <header className="column-head">
        <span className="dot" style={{ background: column.color }} />
        <input className="column-name" defaultValue={column.name} aria-label="Column name"
          onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== column.name) onRename(v); }} />
        <span className="count">{cards.length}</span>
        <button className="icon-btn subtle" onClick={onDelete} aria-label={`Delete column ${column.name}`}><Trash2 size={14} /></button>
      </header>
      <div ref={setNodeRef} className="column-body">
        <SortableContext items={cards.map((c) => `card-${c.id}`)} strategy={verticalListSortingStrategy}>
          <AnimatePresence initial={false}>
            {cards.map((c) => <SortableCard key={c.id} card={c} users={users} onOpen={() => onOpen(c)} />)}
          </AnimatePresence>
        </SortableContext>
        {cards.length === 0 && !adding && <div className="empty-col">{t.noCards}</div>}
      </div>
      {adding ? (
        <form className="add-card" onSubmit={(e) => { e.preventDefault(); if (title.trim()) { onAdd(title.trim()); setTitle(''); } }}>
          <input autoFocus value={title} placeholder={t.title} onChange={(e) => setTitle(e.target.value)}
            onBlur={() => { if (!title) setAdding(false); }} onKeyDown={(e) => { if (e.key === 'Escape') setAdding(false); }} />
        </form>
      ) : (
        <button className="add-btn" onClick={() => setAdding(true)}><Plus size={15} /> {t.newCard}</button>
      )}
    </section>
  );
}

export function KanbanView({ columns, cards, t, users, onOpen, onMove, onAdd, onAddColumn, onRenameColumn, onDeleteColumn }: Props) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const [active, setActive] = useState<Card | null>(null);
  const byColumn = (id: number) => cards.filter((c) => c.column_id === id).sort((a, b) => a.position - b.position);
  const cardOf = (id: string) => cards.find((c) => `card-${c.id}` === id);

  const onDragStart = (e: DragStartEvent) => setActive(cardOf(String(e.active.id)) ?? null);
  const onDragEnd = (e: DragEndEvent) => {
    setActive(null);
    const card = cardOf(String(e.active.id));
    if (!card || !e.over) return;
    const overId = String(e.over.id);
    let columnId: number;
    let list: Card[];
    let index: number;
    if (overId.startsWith('col-')) {
      columnId = Number(overId.slice(4));
      list = byColumn(columnId).filter((c) => c.id !== card.id);
      index = list.length;
    } else {
      const target = cardOf(overId);
      if (!target || target.id === card.id) return;
      columnId = target.column_id;
      const full = byColumn(columnId);
      const from = full.findIndex((c) => c.id === card.id);
      list = full.filter((c) => c.id !== card.id);
      index = list.findIndex((c) => c.id === target.id);
      if (from !== -1 && from <= index) index += 1; // moving down within a column lands after the target
    }
    const position = positionBetween(list[index - 1]?.position, list[index]?.position);
    if (columnId !== card.column_id || position !== card.position) onMove(card, columnId, position);
  };

  const [newCol, setNewCol] = useState('');
  return (
    <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActive(null)}>
      <div className="kanban">
        {columns.map((col) => (
          <ColumnView key={col.id} column={col} cards={byColumn(col.id)} t={t} users={users} onOpen={onOpen}
            onAdd={(title) => onAdd(col.id, title)} onRename={(n) => onRenameColumn(col, n)} onDelete={() => onDeleteColumn(col)} />
        ))}
        <form className="column add-column" onSubmit={(e) => { e.preventDefault(); if (newCol.trim()) { onAddColumn(newCol.trim()); setNewCol(''); } }}>
          <Plus size={16} /><input value={newCol} onChange={(e) => setNewCol(e.target.value)} placeholder={t.newColumn} aria-label={t.newColumn} />
        </form>
      </div>
      <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)' }}>
        {active && <div className="drag-overlay"><CardTile card={active} users={users} dragging /></div>}
      </DragOverlay>
    </DndContext>
  );
}
