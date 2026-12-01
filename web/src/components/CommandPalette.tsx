import { Command } from 'cmdk';
import { motion } from 'framer-motion';
import type { ReactNode } from 'react';

export interface PaletteCommand { id: string; label: string; group: string; icon?: ReactNode; shortcut?: string; run: () => void }

export function CommandPalette({ commands, onClose, placeholder }: { commands: PaletteCommand[]; onClose: () => void; placeholder: string }) {
  const groups = [...new Set(commands.map((c) => c.group))];
  return (
    <motion.div className="overlay" onMouseDown={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="palette glass" onMouseDown={(e) => e.stopPropagation()}
        initial={{ y: -16, scale: 0.97, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} exit={{ y: -10, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 32 }}>
        <Command label="Command palette" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
          <Command.Input autoFocus placeholder={placeholder} />
          <Command.List>
            <Command.Empty>No results.</Command.Empty>
            {groups.map((g) => (
              <Command.Group key={g} heading={g}>
                {commands.filter((c) => c.group === g).map((c) => (
                  <Command.Item key={c.id} value={`${c.label} ${c.id}`} onSelect={() => { onClose(); c.run(); }}>
                    {c.icon}<span>{c.label}</span>{c.shortcut && <kbd>{c.shortcut}</kbd>}
                  </Command.Item>
                ))}
              </Command.Group>
            ))}
          </Command.List>
        </Command>
      </motion.div>
    </motion.div>
  );
}
