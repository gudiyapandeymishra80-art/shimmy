import * as THREE from 'three';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class ProceduralTextures {
  constructor() { this.cache = new Map(); }

  getFacadeSet(seed = 1, variant = 'office') {
    const key = `facade_${seed}_${variant}`;
    if (this.cache.has(key)) return this.cache.get(key);
    const rand = mulberry32(seed * 9973 + variant.length * 131);
    const w = 256, h = 512;
    const mk = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    const colorCanvas = mk(), emissiveCanvas = mk(), roughCanvas = mk();
    const cCtx = colorCanvas.getContext('2d'), eCtx = emissiveCanvas.getContext('2d'), rCtx = roughCanvas.getContext('2d');

    const baseColors = {
      office: ['#1b2432', '#232c3a', '#171f2b'],
      glass: ['#132638', '#193247', '#0f1d2b'],
      cyber: ['#19142c', '#23173b', '#121529'],
      concrete: ['#4b4d4a', '#595b56', '#3f413e'],
    };
    const pal = baseColors[variant] || baseColors.office;
    cCtx.fillStyle = pal[0]; cCtx.fillRect(0, 0, w, h);
    eCtx.fillStyle = '#000000'; eCtx.fillRect(0, 0, w, h);
    rCtx.fillStyle = 'rgb(210,210,210)'; rCtx.fillRect(0, 0, w, h);

    const cols = variant === 'cyber' ? 10 : 8, rows = 24, padX = 6, padY = 5;
    const cellW = w / cols, cellH = h / rows;
    cCtx.fillStyle = pal[2];
    for (let r = 0; r < rows; r++) cCtx.fillRect(0, r * cellH, w, 3);

    for (let r = 0; r < rows; r++) {
      const bias = rand() < 0.14 ? 0.55 : 0.24;
      for (let c = 0; c < cols; c++) {
        const x = c * cellW + padX * 0.5, y = r * cellH + padY * 0.5;
        const winW = Math.max(4, cellW - padX), winH = Math.max(5, cellH - padY);
        cCtx.fillStyle = variant === 'glass' ? '#1e3a52' : '#101620';
        cCtx.fillRect(x, y, winW, winH);
        rCtx.fillStyle = 'rgb(70,70,70)'; rCtx.fillRect(x, y, winW, winH);
        if (rand() < bias) {
          const p = rand();
          const hex = variant === 'cyber'
            ? (p < 0.45 ? '#38bdf8' : p < 0.8 ? '#f472b6' : '#fde68a')
            : (p < 0.72 ? '#ffcf7d' : p < 0.9 ? '#fff1d0' : '#93c5fd');
          eCtx.fillStyle = hex; eCtx.fillRect(x + 1, y + 1, Math.max(2, winW - 2), Math.max(2, winH - 2));
          cCtx.fillStyle = hex; cCtx.globalAlpha = 0.28; cCtx.fillRect(x, y, winW, winH); cCtx.globalAlpha = 1;
        }
      }
    }
    cCtx.fillStyle = pal[1];
    for (let c = 0; c <= cols; c++) cCtx.fillRect(c * cellW - 1.5, 0, 3, h);

    const map = new THREE.CanvasTexture(colorCanvas);
    const emissiveMap = new THREE.CanvasTexture(emissiveCanvas);
    const roughnessMap = new THREE.CanvasTexture(roughCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    emissiveMap.colorSpace = THREE.SRGBColorSpace;
    [map, emissiveMap, roughnessMap].forEach((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; });
    const set = { map, emissiveMap, roughnessMap };
    this.cache.set(key, set);
    return set;
  }

  dispose() {
    for (const val of this.cache.values()) {
      if (val instanceof THREE.Texture) val.dispose();
      else if (val && typeof val === 'object') Object.values(val).forEach((t) => t?.dispose?.());
    }
    this.cache.clear();
  }
}
