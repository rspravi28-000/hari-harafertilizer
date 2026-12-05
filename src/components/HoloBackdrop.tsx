import React, { useEffect, useRef } from 'react';

interface HoloBackdropProps {
  reducedMotion: boolean;
}

export const HoloBackdrop: React.FC<HoloBackdropProps> = ({ reducedMotion }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      reducedMotion ||
      (typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const onResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', onResize);

    // Lightweight soil-nutrient / crop-spore particles (kept small for fast mobile performance)
    const count = width < 768 ? 18 : 34;
    const particles = Array.from({ length: count }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.2 + Math.random() * 2.1,
      vx: (Math.random() - 0.5) * 0.22,
      vy: -0.15 - Math.random() * 0.35,
      hue: idx % 2 === 0 ? 'rgba(34, 211, 238, 0.36)' : 'rgba(163, 230, 53, 0.34)',
    }));

    const drawStatic = () => {
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.hue;
        ctx.fill();
      }
    };

    if (prefersReduced) {
      drawStatic();
      return () => window.removeEventListener('resize', onResize);
    }

    let rafId = 0;
    const tick = () => {
      ctx.clearRect(0, 0, width, height);
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -10) {
          p.y = height + 10;
          p.x = Math.random() * width;
        }
        if (p.x < -10) p.x = width + 10;
        if (p.x > width + 10) p.x = -10;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.hue;
        ctx.fill();
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
    };
  }, [reducedMotion]);

  return (
    <div className="holo-backdrop" aria-hidden="true">
      <canvas ref={canvasRef} />
      <div className="holo-grid-floor" />
    </div>
  );
};

