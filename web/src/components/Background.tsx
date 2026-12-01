import { useEffect, useRef } from 'react';
import { GRADIENTS, themeColors, type Settings } from '../settings';

/** Fixed layer behind the app: solid, gradient, animated aurora / mesh, particles, or an uploaded image. */
export function Background({ settings, still }: { settings: Settings; still: boolean }) {
  const t = themeColors(settings);
  const kind = settings.background;
  return (
    <div className="bg-layer" aria-hidden="true" style={{ background: t.bg }} data-kind={kind}>
      {kind === 'gradient' && <div className="bg-fill" style={{ background: GRADIENTS[settings.gradient % GRADIENTS.length] }} />}
      {kind === 'aurora' && (
        <div className={`aurora ${still ? 'still' : ''}`}>
          <span style={{ background: t.accent }} />
          <span style={{ background: '#06b6d4' }} />
          <span style={{ background: '#ec4899' }} />
        </div>
      )}
      {kind === 'mesh' && (
        <div className={`bg-fill mesh ${still ? 'still' : ''}`} style={{
          backgroundImage: `radial-gradient(at 15% 20%, ${t.accent}66 0, transparent 45%),
            radial-gradient(at 85% 10%, #22d3ee55 0, transparent 40%),
            radial-gradient(at 70% 85%, #f472b655 0, transparent 45%),
            radial-gradient(at 20% 90%, #a3e63533 0, transparent 40%)`,
        }} />
      )}
      {kind === 'particles' && <Particles color={t.accent} still={still} />}
      {kind === 'image' && settings.image && (
        <>
          <div className="bg-fill" style={{
            backgroundImage: `url(${settings.image})`, backgroundSize: 'cover', backgroundPosition: 'center',
            filter: `blur(${settings.imageBlur}px)`, transform: 'scale(1.06)',
          }} />
          <div className="bg-fill" style={{ background: `rgba(0,0,0,${settings.imageDim / 100})` }} />
        </>
      )}
      <div className="bg-noise" />
    </div>
  );
}

function Particles({ color, still }: { color: string; still: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let w = 0, h = 0, raf = 0;
    const resize = () => { w = canvas.width = window.innerWidth; h = canvas.height = window.innerHeight; };
    resize();
    window.addEventListener('resize', resize);
    const dots = Array.from({ length: 70 }, () => ({
      x: Math.random() * w, y: Math.random() * h, vx: (Math.random() - 0.5) * 0.3, vy: (Math.random() - 0.5) * 0.3, r: Math.random() * 2 + 0.6,
    }));
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      for (const d of dots) {
        if (!still) { d.x = (d.x + d.vx + w) % w; d.y = (d.y + d.vy + h) % h; }
        ctx.globalAlpha = 0.7;
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = color;
      for (let i = 0; i < dots.length; i++) {
        for (let j = i + 1; j < dots.length; j++) {
          const dist = Math.hypot(dots[i].x - dots[j].x, dots[i].y - dots[j].y);
          if (dist < 120) {
            ctx.globalAlpha = (1 - dist / 120) * 0.25;
            ctx.beginPath(); ctx.moveTo(dots[i].x, dots[i].y); ctx.lineTo(dots[j].x, dots[j].y); ctx.stroke();
          }
        }
      }
      if (!still) raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); };
  }, [color, still]);
  return <canvas ref={ref} className="bg-fill" />;
}
