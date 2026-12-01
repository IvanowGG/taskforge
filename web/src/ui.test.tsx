import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Markdown } from './components/CardModal';
import { CardTile } from './components/CardTile';
import { CommandPalette } from './components/CommandPalette';
import { SettingsPanel } from './components/SettingsPanel';
import { monthGrid } from './components/CalendarView';
import type { Card } from './api';
import { applyFilters, EMPTY_FILTERS, positionBetween } from './filters';
import { STRINGS } from './i18n';
import { contrast, cssVariables, DEFAULT_SETTINGS, normalizeSettings, THEMES } from './settings';

const card = (over: Partial<Card> = {}): Card => ({
  id: 1, board_id: 1, column_id: 1, title: 'Ship it', description: '', priority: 'none', due_date: null, labels: [],
  checklist: [], position: 1000, archived: false, assignees: [], reminder_at: null, reminded: false,
  version: 1, created_at: '', updated_at: '', ...over,
});

describe('settings', () => {
  it('every preset theme has readable text (WCAG AA 4.5:1) and readable accent buttons', () => {
    for (const [name, th] of Object.entries(THEMES)) {
      expect(contrast(th.text, th.bg), name).toBeGreaterThanOrEqual(4.5);
      expect(contrast(th.text, th.surface), name).toBeGreaterThanOrEqual(4.5);
      const vars = cssVariables({ ...DEFAULT_SETTINGS, theme: name });
      expect(contrast(vars['--accent-text'], th.accent), name).toBeGreaterThanOrEqual(3);
    }
  });

  it('maps density, radius, glass and motion to CSS variables, and reduced motion wins', () => {
    const v = cssVariables({ ...DEFAULT_SETTINGS, density: 'compact', radius: 20, glass: false, motion: 'full' });
    expect(v['--pad']).toBe('8px');
    expect(v['--radius']).toBe('20px');
    expect(v['--blur']).toBe('0px');
    expect(v['--speed']).toBe('220ms');
    expect(cssVariables({ ...DEFAULT_SETTINGS, motion: 'full' }, true)['--speed']).toBe('0ms');
  });

  it('normalizes old or broken saved settings', () => {
    const s = normalizeSettings({ theme: 'gone', font: 'Comic', radius: 99 });
    expect(s.theme).toBe('midnight');
    expect(s.font).toBe('Inter');
    expect(s.radius).toBe(28);
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS);
  });

  it('uses the custom theme colours and accent override', () => {
    const v = cssVariables({ ...DEFAULT_SETTINGS, theme: 'custom', custom: { ...DEFAULT_SETTINGS.custom, bg: '#000000' }, accent: '#ef4444' });
    expect(v['--bg']).toBe('#000000');
    expect(v['--accent']).toBe('#ef4444');
  });

  it('has the same keys in every language', () => {
    expect(Object.keys(STRINGS.bg).sort()).toEqual(Object.keys(STRINGS.en).sort());
  });
});

describe('filters and positions', () => {
  const cards = [
    card({ id: 1, title: 'Alpha', priority: 'high', labels: ['ui'], due_date: '2026-01-01' }),
    card({ id: 2, title: 'Beta', description: 'alpha inside', due_date: '2026-01-05' }),
    card({ id: 3, title: 'Gamma', archived: true }),
  ];
  it('filters by text, priority, label, due window and archive', () => {
    const ids = (f: Partial<typeof EMPTY_FILTERS>) => applyFilters(cards, { ...EMPTY_FILTERS, ...f }, '2026-01-03').map((c) => c.id);
    expect(ids({ text: 'alpha' })).toEqual([1, 2]);
    expect(ids({ priority: 'high' })).toEqual([1]);
    expect(ids({ label: 'ui' })).toEqual([1]);
    expect(ids({ due: 'overdue' })).toEqual([1]);
    expect(ids({ due: 'week' })).toEqual([2]);
    expect(ids({ archived: true })).toEqual([3]);
  });
  it('computes positions between neighbours', () => {
    expect(positionBetween(undefined, undefined)).toBe(1000);
    expect(positionBetween(1000, 2000)).toBe(1500);
    expect(positionBetween(undefined, 1000)).toBe(0);
    expect(positionBetween(3000, undefined)).toBe(4000);
  });
  it('builds a Monday-first 6-week month grid', () => {
    const grid = monthGrid(2026, 11);
    expect(grid).toHaveLength(42);
    expect(grid[0]).toBe('2026-11-30');
    expect(grid).toContain('2026-12-31');
  });
});

describe('components', () => {
  it('CardTile shows checklist progress, priority and labels', () => {
    render(<CardTile card={card({ priority: 'urgent', labels: ['api'], checklist: [{ id: 'a', text: 'x', done: true }, { id: 'b', text: 'y', done: false }] })} />);
    expect(screen.getByText('1/2')).toBeInTheDocument();
    expect(screen.getByText('urgent')).toBeInTheDocument();
    expect(screen.getByText('api')).toBeInTheDocument();
  });

  it('CardTile shows avatars of assigned members only', () => {
    const users = [{ id: 1, username: 'ana', is_admin: 1 }, { id: 2, username: 'bob', is_admin: 0 }];
    render(<CardTile card={card({ assignees: [2] })} users={users} />);
    expect(screen.getByTitle('bob')).toBeInTheDocument();
    expect(screen.queryByTitle('ana')).toBeNull();
  });

  it('Markdown renders formatting but never raw HTML', () => {
    const { container } = render(<Markdown text={'**bold** <img src=x onerror="alert(1)">'} />);
    expect(container.querySelector('strong')?.textContent).toBe('bold');
    expect(container.querySelector('img')).toBeNull();
  });

  it('CommandPalette filters commands and runs the chosen one', () => {
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
    Element.prototype.scrollIntoView ??= () => {};
    const run = vi.fn();
    const onClose = vi.fn();
    render(<CommandPalette placeholder="Search" onClose={onClose} commands={[
      { id: 'a', group: 'Actions', label: 'New card', run },
      { id: 'b', group: 'Actions', label: 'Export board', run: vi.fn() },
    ]} />);
    fireEvent.change(screen.getByPlaceholderText('Search'), { target: { value: 'export' } });
    expect(screen.queryByText('New card')).toBeNull();
    fireEvent.change(screen.getByPlaceholderText('Search'), { target: { value: 'new' } });
    fireEvent.click(screen.getByText('New card'));
    expect(run).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalled();
  });

  it('SettingsPanel switches theme, density and language', () => {
    const onChange = vi.fn();
    const { rerender } = render(<SettingsPanel settings={DEFAULT_SETTINGS} onChange={onChange} onClose={() => {}} t={STRINGS.en} />);
    fireEvent.click(screen.getByRole('button', { name: /Synthwave/ }));
    expect(onChange).toHaveBeenCalledWith({ theme: 'synthwave', accent: null });
    fireEvent.click(screen.getByRole('radio', { name: 'Compact' }));
    expect(onChange).toHaveBeenCalledWith({ density: 'compact' });
    fireEvent.click(screen.getByRole('radio', { name: 'Български' }));
    expect(onChange).toHaveBeenCalledWith({ lang: 'bg' });
    fireEvent.click(screen.getByRole('button', { name: /Custom theme/ }));
    expect(onChange).toHaveBeenCalledWith({ theme: 'custom' });
    rerender(<SettingsPanel settings={{ ...DEFAULT_SETTINGS, theme: 'custom' }} onChange={onChange} onClose={() => {}} t={STRINGS.en} />);
    fireEvent.change(screen.getByLabelText('accent'), { target: { value: '#123456' } });
    expect(onChange).toHaveBeenLastCalledWith({ theme: 'custom', custom: { ...DEFAULT_SETTINGS.custom, accent: '#123456' } });
  });
});
