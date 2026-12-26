import React, { useEffect, useRef } from 'react';

export function Minimap({ blueprint, engineRef }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !blueprint) return;
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    const world = 780;
    const scale = size / world;
    const toPx = (v) => (v + world * 0.5) * scale;

    const draw = () => {
      const eng = engineRef?.current;
      const mm = eng?.mapManager;
      const pw = eng?.physicsWorld;

      ctx.fillStyle = '#' + ((blueprint.palette.ground >>> 0).toString(16).padStart(6, '0'));
      ctx.fillRect(0, 0, size, size);

      for (const r of blueprint.terrain || []) {
        ctx.fillStyle = r.kind === 'water' ? '#' + ((blueprint.palette.water >>> 0).toString(16).padStart(6, '0'))
          : r.kind === 'shallow_water' ? '#06b6d4'
          : r.kind === 'seawall' ? '#94a3b8'
          : r.kind === 'park' ? '#2d5a27'
          : r.kind === 'beach' ? '#e6c994'
          : r.kind === 'runway' ? '#27272a'
          : r.kind === 'cliff' ? '#475569'
          : '#64748b';
        ctx.fillRect(toPx(r.x - r.w * 0.5), toPx(r.z - r.d * 0.5), r.w * scale, r.d * scale);
      }

      ctx.strokeStyle = '#' + ((blueprint.palette.road >>> 0).toString(16).padStart(6, '0'));
      for (const rd of blueprint.roads || []) {
        ctx.lineWidth = Math.max(1.5, rd.w * scale);
        ctx.beginPath();
        ctx.moveTo(toPx(rd.x1), toPx(rd.z1));
        ctx.lineTo(toPx(rd.x2), toPx(rd.z2));
        ctx.stroke();
      }

      for (const br of blueprint.bridges || []) {
        ctx.strokeStyle = '#' + (((br.cableColor || 0xfacc15) >>> 0).toString(16).padStart(6, '0'));
        ctx.lineWidth = Math.max(2, br.w * scale);
        ctx.beginPath();
        ctx.moveTo(toPx(br.x1), toPx(br.z1));
        ctx.lineTo(toPx(br.x2), toPx(br.z2));
        ctx.stroke();
      }

      // Live intact vs destroyed structure chunks
      if (mm?.solidColliders?.length && pw?.structures) {
        for (let i = 0; i < mm.solidColliders.length; i++) {
          const c = mm.solidColliders[i];
          const st = pw.structures.get(c.id);
          if (st && st.destroyed) continue;
          ctx.fillStyle = st && st.damagedVisual ? 'rgba(251, 146, 60, 0.85)' : 'rgba(226, 232, 240, 0.82)';
          ctx.fillRect(
            toPx(c.minX),
            toPx(c.minZ),
            Math.max(1.6, (c.maxX - c.minX) * scale),
            Math.max(1.6, (c.maxZ - c.minZ) * scale)
          );
        }
      } else {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.82)';
        for (const b of blueprint.buildings || []) {
          ctx.fillRect(toPx(b.x - b.w * 0.5), toPx(b.z - b.d * 0.5), Math.max(2, b.w * scale), Math.max(2, b.d * scale));
        }
      }

      // Landmarks
      ctx.fillStyle = '#38bdf8';
      for (const lm of blueprint.landmarks || []) {
        const rw = (lm.w || (lm.r || 8) * 2) * scale;
        const rd = (lm.d || (lm.r || 8) * 2) * scale;
        ctx.fillRect(toPx(lm.x) - rw * 0.5, toPx(lm.z) - rd * 0.5, Math.max(2.5, rw), Math.max(2.5, rd));
      }

      // Live NPCs
      const npcs = eng?.npcSystem?.npcs;
      if (npcs?.length) {
        ctx.fillStyle = 'rgba(248, 250, 252, 0.65)';
        for (let i = 0; i < npcs.length; i++) {
          const p = npcs[i].group.position;
          ctx.fillRect(toPx(p.x) - 0.8, toPx(p.z) - 0.8, 1.6, 1.6);
        }
      }

      // Live Vehicles
      const vehs = mm?.vehicles;
      if (vehs?.length) {
        for (let i = 0; i < vehs.length; i++) {
          const v = vehs[i];
          if (v.destroyed) continue;
          const p = v.group.position;
          ctx.fillStyle = v.playerDriven ? '#facc15' : v.kind === 'police' ? '#60a5fa' : v.kind === 'heli' ? '#e879f9' : '#f97316';
          ctx.beginPath();
          ctx.arc(toPx(p.x), toPx(p.z), v.playerDriven ? 3.2 : 1.9, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Player / Camera directional arrow
      const fps = eng?.fpsCtrl;
      const cam = eng?.cameraCtrl;
      let px = 0, pz = 0, angle = 0;
      if (fps?.enabled) {
        if (fps.drivingVehicle) {
          px = fps.drivingVehicle.group.position.x;
          pz = fps.drivingVehicle.group.position.z;
          angle = fps.drivingVehicle.driveHeading || 0;
        } else {
          px = fps.position.x;
          pz = fps.position.z;
          angle = fps.yaw + Math.PI;
        }
      } else if (cam?.target) {
        px = cam.target.x;
        pz = cam.target.z;
        angle = cam.theta + Math.PI;
      }

      ctx.save();
      ctx.translate(toPx(px), toPx(pz));
      ctx.rotate(-angle);
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#050a18';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, 6);
      ctx.lineTo(-4, -4);
      ctx.lineTo(0, -2);
      ctx.lineTo(4, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    draw();
    const timer = setInterval(draw, 75);
    return () => clearInterval(timer);
  }, [blueprint, engineRef]);

  if (!blueprint) return null;
  return (
    <div
      style={{
        position: 'fixed',
        top: 'max(60px, calc(env(safe-area-inset-top) + 48px))',
        left: 'max(12px, env(safe-area-inset-left))',
        width: 112,
        height: 112,
        borderRadius: 14,
        overflow: 'hidden',
        zIndex: 18,
        border: '1.5px solid rgba(56,189,248,0.45)',
        background: 'rgba(9,13,22,0.9)',
        boxShadow: '0 8px 22px rgba(0,0,0,0.52)',
        pointerEvents: 'none',
      }}
    >
      <canvas ref={canvasRef} width={112} height={112} style={{ width: '100%', height: '100%', display: 'block' }} />
    </div>
  );
}
