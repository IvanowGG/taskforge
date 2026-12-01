import { motion } from 'framer-motion';
import { X, Upload, Check } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { User } from '../api';
import { Avatar } from './CardModal';
import { ACCENTS, FONTS, GRADIENTS, THEMES, type Settings, type ThemeColors } from '../settings';
import type { Strings } from '../i18n';

interface Props {
  settings: Settings; onChange: (patch: Partial<Settings>) => void; onClose: () => void; t: Strings;
  members?: User[]; isAdmin?: boolean; onAddMember?: (username: string, password: string) => Promise<void>;
}

function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>
      ))}
    </div>
  );
}
const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="field"><div className="field-label">{label}</div>{children}</div>
);

export function SettingsPanel({ settings: s, onChange, onClose, t, members = [], isAdmin = false, onAddMember }: Props) {
  const [nu, setNu] = useState('');
  const [np, setNp] = useState('');
  const [memberError, setMemberError] = useState('');
  const setCustom = (patch: Partial<ThemeColors>) => onChange({ theme: 'custom', custom: { ...s.custom, ...patch } });
  const upload = (file: File | undefined) => {
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      // Downscale so the image fits comfortably in the per-user settings record.
      const scale = Math.min(1, 1920 / img.width);
      const c = document.createElement('canvas');
      c.width = img.width * scale; c.height = img.height * scale;
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      onChange({ background: 'image', image: c.toDataURL('image/jpeg', 0.82) });
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(file);
  };

  return (
    <motion.aside className="settings glass" role="dialog" aria-label={t.settings}
      initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 380, damping: 34 }}>
      <header className="settings-head">
        <h2>{t.appearance}</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
      </header>
      <div className="settings-body">
        <Field label={t.theme}>
          <div className="theme-grid">
            {Object.entries(THEMES).map(([key, th]) => (
              <button key={key} className={`theme-swatch ${s.theme === key ? 'on' : ''}`} onClick={() => onChange({ theme: key, accent: null })}
                style={{ background: th.bg, color: th.text }} aria-pressed={s.theme === key}>
                <span className="sw-bar" style={{ background: th.surface }}><i style={{ background: th.accent }} /></span>
                <span className="sw-name">{th.label}</span>
              </button>
            ))}
            <button className={`theme-swatch ${s.theme === 'custom' ? 'on' : ''}`} onClick={() => onChange({ theme: 'custom' })}
              style={{ background: s.custom.bg, color: s.custom.text }} aria-pressed={s.theme === 'custom'}>
              <span className="sw-bar" style={{ background: s.custom.surface }}><i style={{ background: s.custom.accent }} /></span>
              <span className="sw-name">{t.customTheme}</span>
            </button>
          </div>
        </Field>

        {s.theme === 'custom' && (
          <Field label={t.customTheme}>
            <div className="custom-grid">
              {(['bg', 'surface', 'text', 'muted', 'accent'] as const).map((k) => (
                <label key={k} className="color-input">
                  <input type="color" value={s.custom[k]} onChange={(e) => setCustom({ [k]: e.target.value })} />
                  <span>{k}</span>
                </label>
              ))}
              <label className="toggle-row"><input type="checkbox" checked={s.custom.dark} onChange={(e) => setCustom({ dark: e.target.checked })} /> dark</label>
            </div>
          </Field>
        )}

        <Field label={t.accent}>
          <div className="accent-row">
            {ACCENTS.map((a) => (
              <button key={a} className="accent-dot" style={{ background: a }} aria-label={`Accent ${a}`} onClick={() => onChange({ accent: a })}>
                {s.accent === a && <Check size={14} color="#fff" />}
              </button>
            ))}
            <label className="accent-dot custom" title="Custom accent">
              <input type="color" value={s.accent ?? '#8b5cf6'} onChange={(e) => onChange({ accent: e.target.value })} aria-label="Custom accent" />
            </label>
          </div>
        </Field>

        <Field label={t.font}>
          <select value={s.font} onChange={(e) => onChange({ font: e.target.value })} aria-label={t.font}>
            {Object.keys(FONTS).map((f) => <option key={f} value={f} style={{ fontFamily: FONTS[f] }}>{f}</option>)}
          </select>
        </Field>

        <Field label={t.density}>
          <Segmented label={t.density} value={s.density} onChange={(density) => onChange({ density })}
            options={[['compact', 'Compact'], ['cozy', 'Cozy'], ['comfortable', 'Roomy']]} />
        </Field>

        <Field label={`${t.radius} · ${s.radius}px`}>
          <input type="range" min={0} max={28} value={s.radius} onChange={(e) => onChange({ radius: Number(e.target.value) })} aria-label={t.radius} />
        </Field>

        <Field label={t.motion}>
          <Segmented label={t.motion} value={s.motion} onChange={(m) => onChange({ motion: m })}
            options={[['none', 'None'], ['subtle', 'Subtle'], ['full', 'Full']]} />
          <p className="hint">Your system's “reduce motion” preference always wins.</p>
        </Field>

        <Field label={t.background}>
          <Segmented label={t.background} value={s.background} onChange={(background) => onChange({ background })}
            options={[['solid', 'Solid'], ['gradient', 'Gradient'], ['aurora', 'Aurora'], ['mesh', 'Mesh'], ['particles', 'Particles'], ['image', 'Image']]} />
          {s.background === 'gradient' && (
            <div className="gradient-row">
              {GRADIENTS.map((g, i) => (
                <button key={g} className={`gradient-chip ${s.gradient === i ? 'on' : ''}`} style={{ background: g }}
                  onClick={() => onChange({ gradient: i })} aria-label={`Gradient ${i + 1}`} />
              ))}
            </div>
          )}
          {s.background === 'image' && (
            <div className="image-controls">
              <label className="btn ghost"><Upload size={15} /> {t.upload}
                <input type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
              </label>
              <label>{t.blur} {s.imageBlur}px<input type="range" min={0} max={24} value={s.imageBlur} onChange={(e) => onChange({ imageBlur: Number(e.target.value) })} /></label>
              <label>{t.dim} {s.imageDim}%<input type="range" min={0} max={85} value={s.imageDim} onChange={(e) => onChange({ imageDim: Number(e.target.value) })} /></label>
            </div>
          )}
        </Field>

        <Field label={t.glass}>
          <label className="switch">
            <input type="checkbox" checked={s.glass} onChange={(e) => onChange({ glass: e.target.checked })} />
            <span className="track"><span className="thumb" /></span>
          </label>
        </Field>

        <Field label={t.cardStyle}>
          <Segmented label={t.cardStyle} value={s.cardStyle} onChange={(cardStyle) => onChange({ cardStyle })}
            options={[['flat', 'Flat'], ['elevated', 'Elevated'], ['outlined', 'Outlined'], ['glass', 'Glass']]} />
        </Field>

        <Field label={t.language}>
          <Segmented label={t.language} value={s.lang} onChange={(lang) => onChange({ lang })} options={[['en', 'English'], ['bg', 'Български']]} />
        </Field>

        {members.length > 0 && (
          <Field label={t.members}>
            <ul className="members">
              {members.map((m) => <li key={m.id}><Avatar name={m.username} size={24} /> {m.username} {m.is_admin === 1 && <span className="chip">admin</span>}</li>)}
            </ul>
            {isAdmin && onAddMember && (
              <form className="member-form" onSubmit={async (e) => {
                e.preventDefault();
                setMemberError('');
                try { await onAddMember(nu, np); setNu(''); setNp(''); } catch (err) { setMemberError((err as Error).message); }
              }}>
                <input value={nu} onChange={(e) => setNu(e.target.value)} placeholder={t.username} aria-label={t.username} autoComplete="off" />
                <input type="password" value={np} onChange={(e) => setNp(e.target.value)} placeholder={t.password} aria-label={t.password} autoComplete="new-password" />
                <button className="btn primary" type="submit">{t.addMember}</button>
                {memberError && <p className="error" role="alert">{memberError}</p>}
              </form>
            )}
          </Field>
        )}
      </div>
    </motion.aside>
  );
}
