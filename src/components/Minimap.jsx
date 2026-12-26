import React, { useEffect, useRef } from 'react';

export function Minimap({ blueprint }) {
  const canvasRef = useRef(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !blueprint) return;
    const ctx = canvas.getContext('2d');
    const size = canvas.width, world = blueprint.worldSize || 560, scale = size / world;
    const toPx = (v) => (v + world * 0.5) * scale;
    ctx.fillStyle = '#' + (blueprint.palette.ground >>> 0).toString(16).padStart(6, '0');
    ctx.fillRect(0, 0, size, size);
    for (const r of blueprint.terrain || []) {
      ctx.fillStyle = r.kind === 'water' ? '#' + (blueprint.palette.water >>> 0).toString(16).padStart(6, '0')
        : r.kind === 'shallow_water' ? '#06b6d4' : r.kind === 'seawall' ? '#94a3b8'
        : r.kind === 'park' ? '#2d5a27' : r.kind === 'beach' ? '#e6c994' : r.kind === 'runway' ? '#27272a' : r.kind === 'cliff' ? '#475569' : '#64748b';
      ctx.fillRect(toPx(r.x - r.w * 0.5), toPx(r.z - r.d * 0.5), r.w * scale, r.d * scale);
    }
    ctx.strokeStyle = '#' + (blueprint.palette.road >>> 0).toString(16).padStart(6, '0');
    for (const rd of blueprint.roads || []) {
      ctx.lineWidth = Math.max(1.5, rd.w * scale);
      ctx.beginPath(); ctx.moveTo(toPx(rd.x1), toPx(rd.z1)); ctx.lineTo(toPx(rd.x2), toPx(rd.z2)); ctx.stroke();
    }
    for (const br of blueprint.bridges || []) {
      ctx.strokeStyle = '#' + ((br.cableColor || 0xfacc15) >>> 0).toString(16).padStart(6, '0');
      ctx.lineWidth = Math.max(2, br.w * scale);
      ctx.beginPath(); ctx.moveTo(toPx(br.x1), toPx(br.z1)); ctx.lineTo(toPx(br.x2), toPx(br.z2)); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
    for (const b of blueprint.buildings || []) {
      ctx.fillRect(toPx(b.x - b.w * 0.5), toPx(b.z - b.d * 0.5), Math.max(2, b.w * scale), Math.max(2, b.d * scale));
    }
    ctx.fillStyle = '#38bdf8';
    for (const lm of blueprint.landmarks || []) {
      const rw = (lm.w || (lm.r || 8) * 2) * scale, rd = (lm.d || (lm.r || 8) * 2) * scale;
      ctx.fillRect(toPx(lm.x) - rw * 0.5, toPx(lm.z) - rd * 0.5, Math.max(3, rw), Math.max(3, rd));
    }
  }, [blueprint]);

  if (!blueprint) return null;
  return (
    <div style={{
      position: 'fixed', top: 'max(64px, calc(env(safe-area-inset-top) + 52px))', right: 'max(12px, env(safe-area-inset-right))',
      width: 112, height: 112, borderRadius: 12, overflow: 'hidden', zIndex: 18,
      border: '1px solid rgba(148,163,184,0.38)', background: 'rgba(10,16,30,0.88)',
      boxShadow: '0 6px 18px rgba(0,0,0,0.45)', pointerEvents: 'none',
    }}>
      <canvas ref={canvasRef} width={112} height={112} style={{ width: '100%', height: '100%', display: 'block' }} />
    </div>
  );
}
