import { DOWNTOWN_MAP } from './downtown.js';
import { HARBOR_MAP } from './harbor.js';
import { COASTAL_MAP } from './coastal.js';
import { CYBERPUNK_MAP } from './cyberpunk.js';
import { DESERT_MAP } from './desert.js';
import { ALPINE_MAP } from './alpine.js';

export const MAP_BLUEPRINTS = {
  downtown: DOWNTOWN_MAP,
  harbor: HARBOR_MAP,
  coastal: COASTAL_MAP,
  cyberpunk: CYBERPUNK_MAP,
  desert: DESERT_MAP,
  alpine: ALPINE_MAP,
};

export function getMapBlueprint(mapId) {
  return MAP_BLUEPRINTS[mapId] || DOWNTOWN_MAP;
}

export function getTerrainHeightAt(bp, x, z) {
  let y = 0;
  for (let i = 0; i < bp.terrain.length; i++) {
    const r = bp.terrain[i];
    if (r.kind === 'water') continue;
    if (Math.abs(x - r.x) <= r.w * 0.5 && Math.abs(z - r.z) <= r.d * 0.5) {
      if ((r.y || 0) > y) y = r.y || 0;
    }
  }
  return y;
}
