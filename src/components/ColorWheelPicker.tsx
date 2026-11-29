import React, { useCallback, useEffect, useRef, useState } from 'react';

interface ColorWheelPickerProps {
  color: string;
  onChange: (hex: string) => void;
  isCustomActive?: boolean;
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`.toUpperCase();
}

function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return { h: 0, s: 1, v: 1 };
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

const WHEEL_SIZE = 156;
const WHEEL_RADIUS = WHEEL_SIZE / 2;

export const ColorWheelPicker: React.FC<ColorWheelPickerProps> = ({
  color,
  onChange,
  isCustomActive = false,
}) => {
  const [open, setOpen] = useState(false);
  const [hsv, setHsv] = useState(() => hexToHsv(color));
  const [hexDraft, setHexDraft] = useState(color.toUpperCase());
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    setHsv(hexToHsv(color));
    setHexDraft(color.toUpperCase());
  }, [color]);

  // Draw HSV color wheel onto canvas whenever popover opens or brightness changes
  useEffect(() => {
    if (!open || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const img = ctx.createImageData(WHEEL_SIZE, WHEEL_SIZE);
    const data = img.data;
    for (let y = 0; y < WHEEL_SIZE; y++) {
      for (let x = 0; x < WHEEL_SIZE; x++) {
        const dx = x - WHEEL_RADIUS;
        const dy = y - WHEEL_RADIUS;
        const dist = Math.hypot(dx, dy);
        const idx = (y * WHEEL_SIZE + x) * 4;
        if (dist > WHEEL_RADIUS) {
          data[idx + 3] = 0;
          continue;
        }
        let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (angle < 0) angle += 360;
        const sat = Math.min(1, dist / WHEEL_RADIUS);
        const [r, g, b] = hsvToRgb(angle, sat, hsv.v);
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [open, hsv.v]);

  // Close popover on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pickAtPoint = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const dx = ((clientX - rect.left) / rect.width) * WHEEL_SIZE - WHEEL_RADIUS;
      const dy = ((clientY - rect.top) / rect.height) * WHEEL_SIZE - WHEEL_RADIUS;
      let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (angle < 0) angle += 360;
      const sat = Math.min(1, Math.hypot(dx, dy) / WHEEL_RADIUS);
      const next = { h: angle, s: sat, v: hsv.v };
      setHsv(next);
      const [r, g, b] = hsvToRgb(next.h, next.s, next.v);
      onChange(rgbToHex(r, g, b));
    },
    [hsv.v, onChange]
  );

  const thumbRad = (hsv.h * Math.PI) / 180;
  const thumbX = WHEEL_RADIUS + Math.cos(thumbRad) * hsv.s * (WHEEL_RADIUS - 3);
  const thumbY = WHEEL_RADIUS + Math.sin(thumbRad) * hsv.s * (WHEEL_RADIUS - 3);
  const [brightR, brightG, brightB] = hsvToRgb(hsv.h, hsv.s, 1);

  return (
    <div ref={containerRef} className="relative flex items-center">
      <button
        type="button"
        aria-label="Open color wheel"
        title="Custom color wheel"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="relative flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full cursor-pointer transition-transform hover:scale-110 focus-ring"
        style={{
          background:
            'conic-gradient(from 0deg, #FF3B30, #FF9500, #FFCC00, #34C759, #00C7BE, #007AFF, #AF52DE, #FF2D55, #FF3B30)',
          boxShadow: isCustomActive
            ? '0 0 0 2px var(--bg-shell), 0 0 0 3.5px var(--accent)'
            : 'inset 0 0 0 1px rgba(128,128,128,0.35)',
        }}
      >
        {isCustomActive && (
          <span
            className="h-2 w-2 rounded-full border border-white/80"
            style={{ backgroundColor: color }}
          />
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Color wheel picker"
          className="glass-popover absolute right-0 top-[calc(100%+10px)] z-50 flex w-[196px] flex-col gap-2.5 rounded-2xl p-3"
        >
          <div className="relative mx-auto" style={{ width: WHEEL_SIZE, height: WHEEL_SIZE }}>
            <canvas
              ref={canvasRef}
              width={WHEEL_SIZE}
              height={WHEEL_SIZE}
              className="block rounded-full cursor-crosshair touch-none"
              style={{ boxShadow: 'inset 0 0 0 1px rgba(128,128,128,0.28)' }}
              onPointerDown={(e) => {
                draggingRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                pickAtPoint(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (draggingRef.current) pickAtPoint(e.clientX, e.clientY);
              }}
              onPointerUp={() => {
                draggingRef.current = false;
              }}
            />
            <span
              className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow"
              style={{ left: thumbX, top: thumbY, backgroundColor: color }}
            />
          </div>

          <label className="flex flex-col gap-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            <div className="flex justify-between">
              <span>Brightness</span>
              <span className="tabular-nums">{Math.round(hsv.v * 100)}%</span>
            </div>
            <input
              type="range"
              aria-label="Color brightness"
              min={0.05}
              max={1}
              step={0.01}
              value={hsv.v}
              onInput={(e) => {
                const v = Number((e.target as HTMLInputElement).value);
                const next = { ...hsv, v };
                setHsv(next);
                const [r, g, b] = hsvToRgb(next.h, next.s, next.v);
                onChange(rgbToHex(r, g, b));
              }}
              onChange={(e) => {
                const v = Number(e.target.value);
                const next = { ...hsv, v };
                setHsv(next);
                const [r, g, b] = hsvToRgb(next.h, next.s, next.v);
                onChange(rgbToHex(r, g, b));
              }}
              className="h-2 w-full cursor-pointer appearance-none rounded-full"
              style={{
                background: `linear-gradient(to right, #000000, ${rgbToHex(brightR, brightG, brightB)})`,
              }}
            />
          </label>

          <div className="flex items-center gap-2">
            <span
              className="h-6 w-6 shrink-0 rounded-md"
              style={{ backgroundColor: color, boxShadow: 'inset 0 0 0 1px rgba(128,128,128,0.35)' }}
            />
            <input
              type="text"
              aria-label="Hex color"
              value={hexDraft}
              onChange={(e) => {
                const val = e.target.value.toUpperCase();
                setHexDraft(val);
                if (/^#[0-9A-F]{6}$/.test(val)) {
                  onChange(val);
                }
              }}
              className="min-w-0 flex-1 rounded-lg px-2 py-1 text-[12px] font-mono uppercase focus-ring"
              style={{
                backgroundColor: 'var(--bg-control)',
                border: '0.5px solid var(--hairline)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
