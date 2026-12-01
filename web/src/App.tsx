import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  Columns3, List, CalendarDays, Settings2, Search, Plus, LogOut, Command as CmdIcon, Download, Upload, Archive,
  Palette, Sparkles, Undo2, Trash2, Radio, Keyboard,
} from 'lucide-react';
import { api, ApiError, CLIENT_ID, setCsrf, type User as Member, type Board, type BoardDetail, type Card, type User } from './api';
import { applyFilters, EMPTY_FILTERS, labelColor, type Filters } from './filters';
import { STRINGS } from './i18n';
import { cssVariables, normalizeSettings, THEMES, type Settings } from './settings';
import { Background } from './components/Background';
import { SettingsPanel } from './components/SettingsPanel';
import { CommandPalette, type PaletteCommand } from './components/CommandPalette';
import { KanbanView } from './components/KanbanView';
import { ListView } from './components/ListView';
import { CalendarView } from './components/CalendarView';
import { CardModal } from './components/CardModal';

type View = 'kanban' | 'list' | 'calendar';
const CACHE = 'taskforge.settings';
const readCache = () => { try { return normalizeSettings(JSON.parse(localStorage.getItem(CACHE) ?? 'null')); } catch { return normalizeSettings(null); } };

function useReducedMotion() {
  const [r, setR] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  useEffect(() => {
    const m = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const f = () => setR(m.matches);
    m?.addEventListener('change', f);
    return () => m?.removeEventListener('change', f);
  }, []);
  return r;
}

export default function App() {
  const [settings, setSettings] = useState<Settings>(readCache);
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [needsSetup, setNeedsSetup] = useState(false);
  const reduced = useReducedMotion();
  const t = STRINGS[settings.lang];

  useEffect(() => {
    for (const [k, v] of Object.entries(cssVariables(settings, reduced))) document.documentElement.style.setProperty(k, v);
    document.documentElement.dataset.card = settings.cardStyle;
    document.documentElement.dataset.glass = String(settings.glass);
    document.documentElement.lang = settings.lang;
    try { localStorage.setItem(CACHE, JSON.stringify(settings)); } catch { /* storage may be unavailable */ }
  }, [settings, reduced]);

  useEffect(() => {
    api.me().then((r) => { setCsrf(r.csrf); setSettings(normalizeSettings(r.settings && Object.keys(r.settings).length ? r.settings : readCache())); setUser(r.user); })
      .catch(async () => { setNeedsSetup((await api.setupStatus()).needsSetup); setUser(null); });
  }, []);

  const saveTimer = useRef<number | undefined>(undefined);
  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => { api.saveSettings(next).catch(() => undefined); }, 400);
      return next;
    });
  }, []);

  const motionLevel = reduced ? 'none' : settings.motion;
  return (
    <MotionConfig reducedMotion={motionLevel === 'none' ? 'always' : 'never'} transition={motionLevel === 'subtle' ? { duration: 0.12 } : undefined}>
      <Background settings={settings} still={motionLevel === 'none'} />
      {user === undefined ? null : user === null ? (
        <AuthScreen setup={needsSetup} t={t} onDone={(u) => { setUser(u); setNeedsSetup(false); }} />
      ) : (
        <Workspace user={user} settings={settings} updateSettings={updateSettings} onLogout={() => setUser(null)} />
      )}
    </MotionConfig>
  );
}

function AuthScreen({ setup, t, onDone }: { setup: boolean; t: (typeof STRINGS)['en']; onDone: (u: User) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const r = setup ? await api.setup(username, password) : await api.login(username, password);
      setCsrf(r.csrf);
      onDone(r.user);
    } catch (err) { setError((err as Error).message); }
  };
  return (
    <main className="auth-wrap">
      <motion.form className="auth glass" onSubmit={submit} initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
        <div className="brand big"><span className="logo"><Sparkles size={20} /></span>taskforge</div>
        <h1>{setup ? t.setupTitle : t.welcomeBack}</h1>
        {setup && <p className="muted">{t.setupHint}</p>}
        <label>{t.username}<input autoFocus autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} /></label>
        <label>{t.password}<input type="password" autoComplete={setup ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary wide" type="submit">{setup ? t.createAdmin : t.signIn}</button>
      </motion.form>
    </main>
  );
}

interface Toast { id: number; text: string; undo?: () => void }

function Workspace({ user, settings, updateSettings, onLogout }: {
  user: User; settings: Settings; updateSettings: (p: Partial<Settings>) => void; onLogout: () => void;
}) {
  const t = STRINGS[settings.lang];
  const [boards, setBoards] = useState<Board[]>([]);
  const [boardId, setBoardId] = useState<number | null>(null);
  const [detail, setDetail] = useState<BoardDetail | null>(null);
  const [view, setView] = useState<View>('kanban');
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [openCard, setOpenCard] = useState<number | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showPalette, setShowPalette] = useState(false);
  const [showKeys, setShowKeys] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [live, setLive] = useState(false);
  const [users, setUsers] = useState<Member[]>([]);
  const [commentTick, setCommentTick] = useState(0);
  const loadUsers = useCallback(() => { api.users().then(setUsers).catch(() => undefined); }, []);
  useEffect(() => { loadUsers(); }, [loadUsers]);
  const undoStack = useRef<{ label: string; run: () => Promise<unknown> }[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const toast = useCallback((text: string, undo?: () => void) => {
    const id = Date.now() + Math.random();
    setToasts((ts) => [...ts.slice(-2), { id, text, undo }]);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 5000);
  }, []);

  const loadBoards = useCallback(async () => {
    const list = await api.boards();
    setBoards(list);
    setBoardId((cur) => (cur && list.some((b) => b.id === cur) ? cur : list[0]?.id ?? null));
  }, []);
  const loadBoard = useCallback(async () => { if (boardId) setDetail(await api.board(boardId)); }, [boardId]);
  useEffect(() => { loadBoards(); }, [loadBoards]);
  useEffect(() => { setDetail(null); loadBoard(); }, [loadBoard]);

  // Live sync: every successful write anywhere publishes an event; we re-read (debounced) instead of patching state.
  useEffect(() => {
    const es = new EventSource('/api/events');
    let timer: number | undefined;
    es.onopen = () => { setLive(true); loadBoards(); loadBoard(); };
    es.onerror = () => setLive(false);
    es.addEventListener('change', (e) => {
      const data = JSON.parse((e as MessageEvent).data) as { kind: string; boardId: number; by: string | null };
      if (data.by === CLIENT_ID) return;
      if (data.kind === 'comment') setCommentTick((n) => n + 1);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { if (data.kind === 'board') loadBoards(); loadBoard(); }, 120);
    });
    es.addEventListener('reminder', (e) => {
      const r = JSON.parse((e as MessageEvent).data) as { cardId: number; boardId: number; title: string; assignees: number[] };
      if (r.assignees.length && !r.assignees.includes(user.id)) return; // to the assignees, or everyone when unassigned
      toast(`🔔 ${STRINGS[settings.lang].reminderFired}: ${r.title}`);
      if ('Notification' in window && Notification.permission === 'granted') new Notification('taskforge', { body: r.title });
      loadBoard();
    });
    return () => { es.close(); window.clearTimeout(timer); };
  }, [loadBoards, loadBoard, toast, user.id, settings.lang]);

  const replaceCard = (c: Card) => setDetail((d) => (d ? { ...d, cards: d.cards.map((x) => (x.id === c.id ? c : x)) } : d));
  const current = (id: number) => detail?.cards.find((c) => c.id === id);

  /** Optimistic local update, then the server write with If-Match; a 412 shows the latest version instead. */
  const patchCard = useCallback(async (card: Card, patch: Partial<Card>, undoLabel?: string) => {
    const before: Partial<Card> = {};
    for (const k of Object.keys(patch) as (keyof Card)[]) (before as Record<string, unknown>)[k] = card[k];
    replaceCard({ ...card, ...patch });
    try {
      const saved = await api.updateCard(card, patch);
      replaceCard(saved);
      if (undoLabel) {
        const run = async () => { const latest = await api.board(saved.board_id); const c = latest.cards.find((x) => x.id === saved.id); if (c) replaceCard(await api.updateCard(c, before)); };
        undoStack.current.push({ label: undoLabel, run });
        toast(undoLabel, () => { undoStack.current.pop(); run(); });
      }
      return saved;
    } catch (err) {
      if (err instanceof ApiError && err.status === 412 && err.current) { replaceCard(err.current as Card); toast(t.conflict); }
      else { toast((err as Error).message); loadBoard(); }
    }
  }, [loadBoard, t, toast]);

  const undo = useCallback(async () => {
    const last = undoStack.current.pop();
    if (!last) return;
    await last.run();
    toast(`${t.undone}: ${last.label}`);
  }, [t, toast]);

  const createCard = async (columnId: number, title: string) => {
    if (!detail) return;
    const card = await api.createCard(detail.board.id, { column_id: columnId, title });
    setDetail((d) => (d ? { ...d, cards: [...d.cards, card] } : d));
  };
  const quickCard = () => { if (detail?.columns[0]) createCard(detail.columns[0].id, t.newCard).then(loadBoard); };
  const newBoard = async () => {
    const name = window.prompt(t.newBoard, t.untitled);
    if (!name) return;
    const b = await api.createBoard(name, ['🚀', '🎯', '🧪', '🎨', '📚', '🛠️'][Math.floor(Math.random() * 6)]);
    await loadBoards();
    setBoardId(b.id);
  };
  const exportBoard = async () => {
    if (!detail) return;
    const blob = new Blob([JSON.stringify(await api.exportBoard(detail.board.id), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${detail.board.name.replace(/[^\w-]+/g, '-')}.taskforge.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const importBoard = async (file?: File) => {
    if (!file) return;
    try { const b = await api.importBoard(JSON.parse(await file.text())); await loadBoards(); setBoardId(b.id); }
    catch (err) { toast((err as Error).message); }
  };
  const deleteBoard = async () => {
    if (!detail || !window.confirm(`${t.deleteBoard}: ${detail.board.name}?`)) return;
    await api.deleteBoard(detail.board.id);
    setBoardId(null);
    loadBoards();
  };
  const logout = async () => { await api.logout().catch(() => undefined); onLogout(); };

  // Keyboard shortcuts (ignored while typing in a field, except the global ones).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setShowPalette((v) => !v); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); undo(); return; }
      if (e.key === 'Escape') { setShowSettings(false); setShowKeys(false); return; }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      const map: Record<string, () => void> = {
        '1': () => setView('kanban'), '2': () => setView('list'), '3': () => setView('calendar'),
        '/': () => searchRef.current?.focus(), ',': () => setShowSettings((v) => !v), n: quickCard, '?': () => setShowKeys((v) => !v),
      };
      if (map[e.key]) { e.preventDefault(); map[e.key](); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const visible = useMemo(() => (detail ? applyFilters(detail.cards, filters) : []), [detail, filters]);
  const allLabels = useMemo(() => [...new Set(detail?.cards.flatMap((c) => c.labels) ?? [])].sort(), [detail]);
  const card = openCard ? current(openCard) : undefined;

  const commands: PaletteCommand[] = [
    { id: 'new-card', group: 'Actions', label: t.newCard, icon: <Plus size={16} />, shortcut: 'N', run: quickCard },
    { id: 'new-board', group: 'Actions', label: t.newBoard, icon: <Plus size={16} />, run: newBoard },
    { id: 'undo', group: 'Actions', label: t.undo, icon: <Undo2 size={16} />, shortcut: 'Ctrl Z', run: undo },
    { id: 'export', group: 'Actions', label: t.exportBoard, icon: <Download size={16} />, run: exportBoard },
    { id: 'import', group: 'Actions', label: t.importBoard, icon: <Upload size={16} />, run: () => importRef.current?.click() },
    { id: 'archived', group: 'Actions', label: t.showArchived, icon: <Archive size={16} />, run: () => setFilters((f) => ({ ...f, archived: !f.archived })) },
    { id: 'kanban', group: 'View', label: t.kanban, icon: <Columns3 size={16} />, shortcut: '1', run: () => setView('kanban') },
    { id: 'list', group: 'View', label: t.list, icon: <List size={16} />, shortcut: '2', run: () => setView('list') },
    { id: 'calendar', group: 'View', label: t.calendar, icon: <CalendarDays size={16} />, shortcut: '3', run: () => setView('calendar') },
    { id: 'settings', group: 'View', label: t.settings, icon: <Settings2 size={16} />, shortcut: ',', run: () => setShowSettings(true) },
    ...Object.entries(THEMES).map(([k, th]) => ({ id: `theme-${k}`, group: t.theme, label: `${t.theme}: ${th.label}`, icon: <Palette size={16} />, run: () => updateSettings({ theme: k, accent: null }) })),
    ...(['solid', 'gradient', 'aurora', 'mesh', 'particles'] as const).map((b) => ({ id: `bg-${b}`, group: t.background, label: `${t.background}: ${b}`, icon: <Sparkles size={16} />, run: () => updateSettings({ background: b }) })),
    ...boards.map((b) => ({ id: `board-${b.id}`, group: t.boards, label: `${b.emoji} ${b.name}`, run: () => setBoardId(b.id) })),
    ...(detail?.cards.filter((c) => !c.archived).map((c) => ({ id: `card-${c.id}`, group: 'Cards', label: c.title, run: () => setOpenCard(c.id) })) ?? []),
  ];

  return (
    <div className={`shell density-${settings.density}`}>
      <aside className="sidebar glass">
        <div className="brand"><span className="logo"><Sparkles size={16} /></span>taskforge</div>
        <div className="side-label">{t.boards}</div>
        <nav className="board-list">
          {boards.map((b) => (
            <button key={b.id} className={`board-link ${b.id === boardId ? 'on' : ''}`} onClick={() => setBoardId(b.id)}>
              {b.id === boardId && <motion.span layoutId="board-pill" className="board-pill" />}
              <span className="emoji">{b.emoji}</span><span className="name">{b.name}</span>
            </button>
          ))}
        </nav>
        <button className="btn ghost wide" onClick={newBoard}><Plus size={15} /> {t.newBoard}</button>
        <div className="side-footer">
          <button className="btn ghost wide" onClick={() => setShowPalette(true)}><CmdIcon size={15} /> Ctrl K</button>
          <button className="btn ghost wide" onClick={() => setShowKeys(true)}><Keyboard size={15} /> {t.shortcuts}</button>
          <div className="me">
            <span className="avatar" style={{ background: labelColor(user.username) }}>{user.username[0].toUpperCase()}</span>
            <span className="name">{user.username}</span>
            <button className="icon-btn subtle" onClick={logout} aria-label={t.signOut} title={t.signOut}><LogOut size={15} /></button>
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar glass">
          <div className="title">
            <span className="emoji big">{detail?.board.emoji}</span>
            <h1>{detail?.board.name ?? '…'}</h1>
            <span className={`live ${live ? 'on' : ''}`} title={t.live}><Radio size={13} /> {t.live}</span>
          </div>
          <div className="view-switch" role="tablist" aria-label="View">
            {([['kanban', Columns3, t.kanban], ['list', List, t.list], ['calendar', CalendarDays, t.calendar]] as const).map(([v, Icon, label]) => (
              <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
                {view === v && <motion.span layoutId="view-pill" className="view-pill" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />}
                <Icon size={15} /><span>{label}</span>
              </button>
            ))}
          </div>
          <div className="search">
            <Search size={15} />
            <input ref={searchRef} value={filters.text} onChange={(e) => setFilters({ ...filters, text: e.target.value })} placeholder={t.search} aria-label={t.search} />
            <kbd>/</kbd>
          </div>
          <button className="icon-btn" onClick={() => setShowSettings((v) => !v)} aria-label={t.settings} title={t.settings}><Settings2 size={18} /></button>
        </header>

        <div className="filterbar">
          <select value={filters.priority} onChange={(e) => setFilters({ ...filters, priority: e.target.value as Filters['priority'] })} aria-label={t.priority}>
            <option value="any">{t.priority}: {t.all}</option>
            {['urgent', 'high', 'medium', 'low', 'none'].map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select value={filters.due} onChange={(e) => setFilters({ ...filters, due: e.target.value as Filters['due'] })} aria-label={t.due}>
            <option value="any">{t.due}: {t.all}</option><option value="overdue">{t.overdue}</option><option value="week">7 days</option><option value="none">{t.none}</option>
          </select>
          <div className="label-filter">
            {allLabels.map((l) => (
              <button key={l} className={`label ${filters.label === l ? 'on' : ''}`} style={{ ['--lc' as string]: labelColor(l) }}
                onClick={() => setFilters({ ...filters, label: filters.label === l ? null : l })} aria-pressed={filters.label === l}>{l}</button>
            ))}
          </div>
          <button className={`btn ghost ${filters.archived ? 'on' : ''}`} onClick={() => setFilters({ ...filters, archived: !filters.archived })} aria-pressed={filters.archived}>
            <Archive size={14} /> {t.archived}
          </button>
          <button className="icon-btn subtle" onClick={exportBoard} title={t.exportBoard} aria-label={t.exportBoard}><Download size={15} /></button>
          <button className="icon-btn subtle" onClick={() => importRef.current?.click()} title={t.importBoard} aria-label={t.importBoard}><Upload size={15} /></button>
          <button className="icon-btn subtle" onClick={deleteBoard} title={t.deleteBoard} aria-label={t.deleteBoard}><Trash2 size={15} /></button>
          <input ref={importRef} type="file" accept="application/json" hidden onChange={(e) => { importBoard(e.target.files?.[0]); e.target.value = ''; }} />
        </div>

        <AnimatePresence mode="wait">
          <motion.div key={`${view}-${detail?.board.id}`} className="view" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
            {detail && view === 'kanban' && (
              <KanbanView columns={detail.columns} cards={visible} t={t} users={users} onOpen={(c) => setOpenCard(c.id)}
                onMove={(c, column_id, position) => patchCard(c, { column_id, position }, `${c.title} moved`)}
                onAdd={createCard}
                onAddColumn={async (name) => { await api.createColumn(detail.board.id, name, ['#8b5cf6', '#06b6d4', '#22c55e', '#f59e0b', '#ec4899'][detail.columns.length % 5]); loadBoard(); }}
                onRenameColumn={async (c, name) => { await api.updateColumn(c, { name }); loadBoard(); }}
                onDeleteColumn={async (c) => {
                  if (!window.confirm(`${t.delete}: ${c.name}?`)) return;
                  try { await api.deleteColumn(c.id); loadBoard(); } catch (err) { toast((err as Error).message); }
                }} />
            )}
            {detail && view === 'list' && <ListView cards={visible} columns={detail.columns} t={t} onOpen={(c) => setOpenCard(c.id)} />}
            {detail && view === 'calendar' && <CalendarView cards={visible} t={t} lang={settings.lang} onOpen={(c) => setOpenCard(c.id)} />}
          </motion.div>
        </AnimatePresence>
      </main>

      <AnimatePresence>
        {card && detail && (
          <CardModal key={card.id} card={card} columns={detail.columns} t={t} users={users} me={user} commentTick={commentTick} onClose={() => setOpenCard(null)}
            onSave={(patch) => patchCard(card, patch, patch.archived !== undefined ? `${card.title}: ${patch.archived ? t.archive : t.restore}` : undefined)}
            onDelete={async () => {
              setOpenCard(null);
              try {
                await api.deleteCard(card);
                setDetail((d) => (d ? { ...d, cards: d.cards.filter((c) => c.id !== card.id) } : d));
                const run = async () => { await api.createCard(card.board_id, { ...card }); await loadBoard(); };
                undoStack.current.push({ label: card.title, run });
                toast(`${t.delete}: ${card.title}`, () => { undoStack.current.pop(); run(); });
              } catch (err) { toast((err as Error).message); loadBoard(); }
            }} />
        )}
        {showSettings && <SettingsPanel key="settings" settings={settings} onChange={updateSettings} onClose={() => setShowSettings(false)} t={t}
          members={users} isAdmin={user.is_admin === 1} onAddMember={async (u, p) => { await api.addUser(u, p); loadUsers(); }} />}
        {showPalette && <CommandPalette key="palette" commands={commands} onClose={() => setShowPalette(false)} placeholder={t.commandHint} />}
        {showKeys && (
          <motion.div key="keys" className="overlay" onMouseDown={() => setShowKeys(false)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div className="modal glass keys" onMouseDown={(e) => e.stopPropagation()} initial={{ scale: 0.96 }} animate={{ scale: 1 }}>
              <h2>{t.shortcuts}</h2>
              <dl>{[['Ctrl K', 'Command palette'], ['N', t.newCard], ['/', t.search], ['1 / 2 / 3', `${t.kanban} / ${t.list} / ${t.calendar}`],
                [',', t.settings], ['Ctrl Z', t.undo], ['?', t.shortcuts], ['Esc', 'Close']].map(([k, v]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{v}</dd></div>)}</dl>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="toasts" aria-live="polite">
        <AnimatePresence>
          {toasts.map((x) => (
            <motion.div key={x.id} className="toast glass" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0, scale: 0.95 }}>
              <span>{x.text}</span>
              {x.undo && <button className="btn ghost small" onClick={() => { x.undo!(); setToasts((ts) => ts.filter((y) => y.id !== x.id)); }}><Undo2 size={13} /> {t.undo}</button>}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
