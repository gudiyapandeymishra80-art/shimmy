import * as THREE from 'three';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function canonVariant(v) {
  if (v === 'concrete') return 'limestone';
  if (v === 'office') return 'charcoal';
  if (v === 'cyber') return 'mixed';
  if (v === 'glass' || v === 'limestone' || v === 'charcoal' || v === 'mixed') return v;
  return 'charcoal';
}

function finalizeTex(canvas, isColor = false, repeat = true) {
  const t = new THREE.CanvasTexture(canvas);
  if (isColor) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export class ProceduralTextures {
  constructor() {
    this.cache = new Map();
    this.disposables = [];
  }

  _track(tex) {
    this.disposables.push(tex);
    return tex;
  }

  _drawFacadeMidSection(cCtx, eCtx, rCtx, bCtx, ox, oy, w, h, variant, rand) {
    const type = canonVariant(variant);
    const cols = type === 'glass' ? 8 : type === 'limestone' ? 5 : type === 'charcoal' ? 6 : 6;
    const rows = type === 'glass' ? 12 : type === 'limestone' ? 8 : type === 'charcoal' ? 10 : 8;
    const cw = w / cols;
    const ch = h / rows;

    // Base fill
    const base = {
      glass: '#26394b',
      limestone: '#8b887f',
      charcoal: '#26282b',
      mixed: '#1b2538',
    }[type];
    cCtx.fillStyle = base;
    cCtx.fillRect(ox, oy, w, h);

    eCtx.fillStyle = '#000000';
    eCtx.fillRect(ox, oy, w, h);

    rCtx.fillStyle = type === 'glass' ? 'rgb(200,200,200)' : 'rgb(228,228,228)';
    rCtx.fillRect(ox, oy, w, h);

    bCtx.fillStyle = 'rgb(190,190,190)';
    bCtx.fillRect(ox, oy, w, h);

    // Subtle limestone ashlar masonry noise
    if (type === 'limestone') {
      const bw = 32;
      const bh = 16;
      for (let by = 0; by < h; by += bh) {
        const shift = ((by / bh) | 0) % 2 === 0 ? 0 : bw / 2;
        for (let bx = -shift; bx < w; bx += bw) {
          const v = 128 + ((rand() - 0.5) * 26);
          const tone = `rgb(${v | 0},${(v - 3) | 0},${(v - 11) | 0})`;
          cCtx.fillStyle = tone;
          cCtx.fillRect(ox + Math.max(0, bx), oy + by, Math.min(bw - 1, w - bx), bh - 1);
          bCtx.fillStyle = 'rgb(172,172,172)';
          bCtx.fillRect(ox + Math.max(0, bx), oy + by, Math.min(bw, w - bx), 1);
          bCtx.fillRect(ox + Math.max(0, bx), oy + by, 1, bh);
        }
      }
    }

    // Horizontal spandrel / cornice bands (seamless top/bottom)
    for (let r = 0; r < rows; r++) {
      const ry = oy + r * ch;
      if (type === 'glass') {
        cCtx.fillStyle = '#182635';
        cCtx.fillRect(ox, ry, w, 4);
        bCtx.fillStyle = 'rgb(215,215,215)';
        bCtx.fillRect(ox, ry, w, 4);
      } else if (type === 'limestone') {
        cCtx.fillStyle = '#6f6c64';
        cCtx.fillRect(ox, ry, w, 5);
        cCtx.fillStyle = '#a3a096';
        cCtx.fillRect(ox, ry + 1, w, 2);
        bCtx.fillStyle = 'rgb(245,245,245)';
        bCtx.fillRect(ox, ry, w, 5);
      } else if (type === 'charcoal') {
        cCtx.fillStyle = '#1b1d20';
        cCtx.fillRect(ox, ry, w, 4);
        bCtx.fillStyle = 'rgb(205,205,205)';
        bCtx.fillRect(ox, ry, w, 4);
      } else {
        cCtx.fillStyle = '#25334a';
        cCtx.fillRect(ox, ry, w, 5);
        bCtx.fillStyle = 'rgb(225,225,225)';
        bCtx.fillRect(ox, ry, w, 5);
      }
    }

    // Windows + separated emissive mask + blind silhouettes
    for (let r = 0; r < rows; r++) {
      const floorBias = rand() < 0.18 ? 0.56 : 0.28;
      for (let c = 0; c < cols; c++) {
        const padX = type === 'glass' ? 4 : type === 'limestone' ? 11 : type === 'charcoal' ? 8 : 7;
        const padY = type === 'glass' ? 6 : 8;
        const x = ox + c * cw + padX * 0.5;
        const y = oy + r * ch + padY * 0.5;
        const ww = Math.max(6, cw - padX);
        const wh = Math.max(8, ch - padY);

        // Bronze/stone trim casings
        if (type === 'charcoal') {
          cCtx.fillStyle = '#8b7350';
          cCtx.fillRect(x - 2, y - 1, ww + 4, wh + 2);
          rCtx.fillStyle = 'rgb(130,130,130)';
          rCtx.fillRect(x - 2, y - 1, ww + 4, wh + 2);
          bCtx.fillStyle = 'rgb(235,235,235)';
          bCtx.fillRect(x - 2, y - 1, ww + 4, wh + 2);
        } else if (type === 'limestone') {
          cCtx.fillStyle = '#605d56';
          cCtx.fillRect(x - 3, y - 2, ww + 6, wh + 4);
          cCtx.fillStyle = '#a8a499';
          cCtx.fillRect(x - 4, y + wh, ww + 8, 3);
          bCtx.fillStyle = 'rgb(248,248,248)';
          bCtx.fillRect(x - 4, y + wh, ww + 8, 3);
        }

        // Unlit dark glass pane
        cCtx.fillStyle = type === 'glass' ? '#172838' : type === 'mixed' ? '#131d2d' : '#12171d';
        cCtx.fillRect(x, y, ww, wh);
        rCtx.fillStyle = type === 'glass' ? 'rgb(48,48,48)' : 'rgb(64,64,64)';
        rCtx.fillRect(x, y, ww, wh);
        bCtx.fillStyle = 'rgb(75,75,75)';
        bCtx.fillRect(x, y, ww, wh);

        // Double-hung / inner mullion line
        if (type !== 'glass') {
          cCtx.fillStyle = type === 'charcoal' ? '#6d5b40' : '#262e3c';
          cCtx.fillRect(x + ww * 0.5 - 1, y, 2, wh);
          cCtx.fillRect(x, y + wh * 0.52, ww, 2);
          bCtx.fillStyle = 'rgb(180,180,180)';
          bCtx.fillRect(x + ww * 0.5 - 1, y, 2, wh);
        }

        // Emissive window light (strictly separated)
        if (rand() < floorBias) {
          const p = rand();
          let hex = '#ffcf7d';
          if (type === 'glass') {
            hex = p < 0.55 ? '#ffdf9e' : p < 0.85 ? '#dbeafe' : '#fde68a';
          } else if (type === 'limestone') {
            hex = p < 0.78 ? '#ffc76b' : '#ffe4b0';
          } else if (type === 'charcoal') {
            hex = p < 0.82 ? '#ffce7a' : '#fff1d0';
          } else {
            hex = p < 0.48 ? '#ffd384' : p < 0.75 ? '#f472b6' : '#67e8f9';
          }
          eCtx.fillStyle = hex;
          eCtx.fillRect(x + 1, y + 1, Math.max(2, ww - 2), Math.max(2, wh - 2));

          // Subtle horizontal blind / ceiling bar shadow on emissive mask
          eCtx.fillStyle = 'rgba(0,0,0,0.34)';
          const blindH = Math.floor(wh * (0.18 + rand() * 0.25));
          eCtx.fillRect(x + 1, y + 1, Math.max(2, ww - 2), blindH);
          if (type === 'glass') {
            eCtx.fillStyle = 'rgba(255,255,255,0.22)';
            eCtx.fillRect(x + 3, y + 3, Math.max(2, ww - 6), 2);
          }
        }
      }
    }

    // Primary vertical structural mullions
    cCtx.fillStyle = type === 'glass' ? '#131e2a' : type === 'limestone' ? '#827e75' : type === 'charcoal' ? '#1c1e21' : '#26354d';
    bCtx.fillStyle = 'rgb(220,220,220)';
    for (let c = 0; c <= cols; c++) {
      const mx = ox + c * cw - (type === 'glass' ? 1.5 : 2.5);
      const mw = type === 'glass' ? 3 : 5;
      cCtx.fillRect(mx, oy, mw, h);
      bCtx.fillRect(mx, oy, mw, h);
    }
  }

  getFacadeSet(seed = 1, variant = 'charcoal') {
    const type = canonVariant(variant);
    const key = `facade_${seed}_${type}`;
    if (this.cache.has(key)) return this.cache.get(key);

    const w = 512;
    const h = 512;
    const rand = mulberry32(seed * 9973 + type.length * 131);

    const cCan = makeCanvas(w, h);
    const eCan = makeCanvas(w, h);
    const rCan = makeCanvas(w, h);
    const bCan = makeCanvas(w, h);

    this._drawFacadeMidSection(
      cCan.getContext('2d'),
      eCan.getContext('2d'),
      rCan.getContext('2d'),
      bCan.getContext('2d'),
      0, 0, w, h, type, rand
    );

    const set = {
      map: this._track(finalizeTex(cCan, true, true)),
      emissiveMap: this._track(finalizeTex(eCan, true, true)),
      roughnessMap: this._track(finalizeTex(rCan, false, true)),
      bumpMap: this._track(finalizeTex(bCan, false, true)),
    };
    this.cache.set(key, set);
    return set;
  }

  getFacadeAtlas(seed = 1) {
    const key = `atlas_${seed}`;
    if (this.cache.has(key)) return this.cache.get(key);

    const size = 1024;
    const half = 512;
    const rand = mulberry32(seed * 4241);

    const cCan = makeCanvas(size, size);
    const eCan = makeCanvas(size, size);
    const rCan = makeCanvas(size, size);
    const bCan = makeCanvas(size, size);

    const slots = [
      ['glass', 0, 0],
      ['limestone', half, 0],
      ['charcoal', 0, half],
      ['mixed', half, half],
    ];
    for (const [type, ox, oy] of slots) {
      this._drawFacadeMidSection(
        cCan.getContext('2d'),
        eCan.getContext('2d'),
        rCan.getContext('2d'),
        bCan.getContext('2d'),
        ox, oy, half, half, type, rand
      );
    }

    const atlas = {
      map: this._track(finalizeTex(cCan, true, false)),
      emissiveMap: this._track(finalizeTex(eCan, true, false)),
      roughnessMap: this._track(finalizeTex(rCan, false, false)),
      bumpMap: this._track(finalizeTex(bCan, false, false)),
      getQuadrantUV(variant) {
        const t = canonVariant(variant);
        if (t === 'glass') return { offset: [0, 0.5], repeat: [0.5, 0.5] };
        if (t === 'limestone') return { offset: [0.5, 0.5], repeat: [0.5, 0.5] };
        if (t === 'charcoal') return { offset: [0, 0], repeat: [0.5, 0.5] };
        return { offset: [0.5, 0], repeat: [0.5, 0.5] };
      },
    };
    this.cache.set(key, atlas);
    return atlas;
  }

  getWetAsphaltSet() {
    const key = 'wet_asphalt';
    if (this.cache.has(key)) return this.cache.get(key);

    const size = 512;
    const rand = mulberry32(7331);
    const cCan = makeCanvas(size, size);
    const rCan = makeCanvas(size, size);
    const bCan = makeCanvas(size, size);
    const cCtx = cCan.getContext('2d');
    const rCtx = rCan.getContext('2d');
    const bCtx = bCan.getContext('2d');

    cCtx.fillStyle = '#202630';
    cCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = 'rgb(195,195,195)';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = 'rgb(128,128,128)';
    bCtx.fillRect(0, 0, size, size);

    for (let i = 0; i < 4200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const g = 28 + rand() * 24;
      cCtx.fillStyle = `rgb(${g | 0},${(g + 4) | 0},${(g + 10) | 0})`;
      cCtx.fillRect(x, y, 2, 2);
      const b = 100 + rand() * 56;
      bCtx.fillStyle = `rgb(${b | 0},${b | 0},${b | 0})`;
      bCtx.fillRect(x, y, 2, 2);
    }

    // Glossy rain puddle patches
    for (let i = 0; i < 16; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const pr = 26 + rand() * 72;
      const gr = rCtx.createRadialGradient(px, py, 2, px, py, pr);
      gr.addColorStop(0, 'rgba(38,38,38,0.92)');
      gr.addColorStop(1, 'rgba(195,195,195,0)');
      rCtx.fillStyle = gr;
      rCtx.beginPath();
      rCtx.arc(px, py, pr, 0, Math.PI * 2);
      rCtx.fill();
    }

    const set = {
      map: this._track(finalizeTex(cCan, true, true)),
      roughnessMap: this._track(finalizeTex(rCan, false, true)),
      bumpMap: this._track(finalizeTex(bCan, false, true)),
    };
    this.cache.set(key, set);
    return set;
  }

  getSidewalkTileTex() {
    const key = 'sidewalk_tiles';
    if (this.cache.has(key)) return this.cache.get(key);

    const size = 256;
    const rand = mulberry32(2027);
    const cCan = makeCanvas(size, size);
    const ctx = cCan.getContext('2d');
    ctx.fillStyle = '#474f5b';
    ctx.fillRect(0, 0, size, size);

    const step = 64;
    for (let y = 0; y < size; y += step) {
      for (let x = 0; x < size; x += step) {
        const d = ((rand() - 0.5) * 14) | 0;
        ctx.fillStyle = `rgb(${72 + d},${80 + d},${92 + d})`;
        ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
      }
    }
    const tex = this._track(finalizeTex(cCan, true, true));
    this.cache.set(key, tex);
    return tex;
  }

  dispose() {
    for (const d of this.disposables) d?.dispose?.();
    this.disposables = [];
    this.cache.clear();
  }
}
