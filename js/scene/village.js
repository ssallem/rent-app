// 동네의 자리 계산. 그리는 일은 하지 않는다.
import { NEWCOMER, NOTICES } from '../notices.js';

export const FLOOR = 1.08; // 한 층의 높이
const GAP = 2.35; // 집 가운데에서 단 끝까지

/** 되풀이해도 늘 같은 난수. 새로고침해도 동네가 바뀌지 않는다. */
export function dice(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 언덕의 단. 위로 갈수록 좁고 뒤로 물러난다. */
export const TERRACES = [
  { top: 0.9, cx: 0.2, rx: 11.4, rz: 17.4, seed: 1 },
  { top: 2.45, cx: 0.9, rx: 10.2, rz: 12.9, seed: 2.2 },
  { top: 4.0, cx: 0, rx: 8.9, rz: 8.5, seed: 3.7 },
  { top: 5.55, cx: -0.1, rx: 6.9, rz: 4.1, seed: 5.1 },
].map((t) => ({ ...t, line: contour(t) }));

function contour({ cx, rx, rz, seed }) {
  const back = 12.2, count = 112;
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    const round = Math.pow(Math.pow(Math.abs(c), 2.7) + Math.pow(Math.abs(s), 2.7), -1 / 2.7);
    const wave = 1 + 0.022 * Math.sin(a * 3 + seed) + 0.014 * Math.sin(a * 7 + seed * 2.3);
    return [cx + c * rx * round * wave, back + s * (s < 0 ? rz : 6) * round * wave]; // [x, -z]. s<0이 앞쪽
  });
}

/** 단의 앞쪽 끝이 x에서 어디인지. */
export function frontEdge(row, x) {
  let z = -Infinity;
  const line = TERRACES[row].line;
  line.forEach(([ax, az], i) => {
    const [bx, bz] = line[(i + 1) % line.length];
    if ((ax - x) * (bx - x) > 0 || ax === bx) return;
    z = Math.max(z, -(az + ((bz - az) * (x - ax)) / (bx - ax)));
  });
  return z;
}

function place(home, index) {
  const z = frontEdge(home.row, home.x) - GAP;
  const slope = (frontEdge(home.row, home.x + 0.6) - frontEdge(home.row, home.x - 0.6)) / 1.2;
  return { ...home, index, z, y: TERRACES[home.row].top, yaw: -Math.atan(slope) * 0.7 + home.turn, lift: home.floors * FLOOR };
}

export const HOMES = [...NOTICES, NEWCOMER].map(place);
export const NEW_HOME = HOMES.length - 1;

/** 집 앞쪽 좌표(집 기준)를 동네 좌표로. */
export function fromHome(home, x, y, z) {
  const c = Math.cos(home.yaw), s = Math.sin(home.yaw);
  return [home.x + (x * c + z * s) * home.size, home.y + y * home.size, home.z + (z * c - x * s) * home.size];
}

/**
 * 창과 문. at은 불빛이 0에서 1로 갈 때 언제 켜지는지다.
 * 반만 켜진 집(0.5)에서는 아래층 앞 창만 켜지고 위층과 문은 어둡다.
 */
export function openings(home) {
  const list = [
    { x: -0.43, y: 0.74, w: 0.36, h: 0.33, at: 0.06 },
    { x: 0.47, y: 0.5, w: 0.25, h: 0.44, at: 0.55, kind: 1 },
    { x: 0, y: 1.63 + home.lift, w: 0.19, h: 0.19, at: 0.86, kind: 2 },
  ];
  for (let floor = 0; floor <= home.floors; floor++) {
    const y = 0.74 + floor * FLOOR;
    if (floor > 0) list.push({ x: -0.47, y, w: 0.28, h: 0.31, at: 0.52 + floor * 0.12 }, { x: 0.47, y, w: 0.28, h: 0.31, at: 0.58 + floor * 0.12 });
    for (const side of [-1, 1]) list.push({ side, x: 0, y, w: 0.3, h: 0.3, at: floor ? 0.6 + floor * 0.12 : 0.12 });
  }
  return list;
}

/** 첫 화면의 카메라에서 본 자리. [가로, 세로, 카메라 쪽으로 가까운 정도] */
function seen(x, y, z) {
  const c = Math.cos(-0.2), s = Math.sin(-0.2), depth = x * s + z * c;
  return [x * c - z * s, y * 0.936 - depth * 0.352, depth * 0.936 + y * 0.352];
}

/** 나무가 어느 집의 창이나 문을 가리는지. */
function hides(x, y, z, size) {
  const [u, v, front] = seen(x, y, z);
  return HOMES.some((h) => {
    const [hu, hv, hf] = seen(h.x, h.y, h.z + 0.75);
    return front > hf - 0.5 && Math.abs(u - hu) < 1.25 * h.size + 0.62 * size && v < hv + (1.7 + h.lift) * h.size && v + 1.95 * size > hv - 0.25;
  });
}

const near = (x, z, room) => HOMES.some((h) => Math.hypot(h.x - x, h.z - z) < room * h.size);

/** 나무 자리. 집 앞을 가리지 않게 집 사이와 뒤, 언덕 아래에 둔다. */
export function trees() {
  const roll = dice(20261224), list = [];
  const add = (x, y, z, size) => list.push({ x, y, z, size, turn: roll() * 6, tone: roll() });
  TERRACES.forEach((terrace, row) => {
    for (let n = 0; n < 140; n++) {
      const x = (roll() * 2 - 1) * terrace.rx, edge = frontEdge(row, x);
      const z = edge - 0.7 - roll() * 3.4;
      const next = row < 3 ? frontEdge(row + 1, x) : -99;
      if (!Number.isFinite(edge) || z < next + 0.55 || near(x, z, 1.95)) continue;
      if (list.some((t) => Math.hypot(t.x - x, t.z - z) < 1.15)) continue;
      const size = 0.55 + roll() * 0.6;
      if (!hides(x, terrace.top, z, size)) add(x, terrace.top, z, size);
    }
  });
  for (let n = 0; n < 130; n++) { // 언덕 아래 숲
    const x = -34 + roll() * 62, z = -22 + roll() * 34;
    const inside = Math.abs(x - 0.2) < 13.2 && z < 7.2;
    if (inside || (z > 4 && x > -15) || list.some((t) => Math.hypot(t.x - x, t.z - z) < 1.7)) continue;
    add(x, 0, z, 0.8 + roll() * 0.9);
  }
  return list;
}

/** 돌계단, 문턱, 창턱, 빈터의 바닥. 모두 모서리가 부드러운 상자 하나로 만든다. */
export function blocks() {
  const list = [];
  const put = (at, half, yaw, tone, home = -1, round = 0.04) => list.push({ at, half, yaw, tone, home, round });
  const steps = [[0, 2.0], [1, -0.2], [2, 2.0], [3, -0.1]];
  for (const [row, x] of steps) {
    const low = row ? TERRACES[row - 1].top : 0, high = TERRACES[row].top;
    const count = 6, edge = frontEdge(row, x);
    for (let i = 0; i < count; i++) {
      const top = low + ((high - low) * (i + 1)) / count;
      put([x, (low + top) / 2 - 0.1, edge + 0.95 - i * 0.24], [0.62, (top - low) / 2 + 0.1, 0.17], 0, 'stone');
    }
  }
  for (const home of HOMES) {
    const own = home.index;
    put(fromHome(home, 0.47, 0.03, 0.95), [0.36 * home.size, 0.06, 0.2 * home.size], home.yaw, 'stone', own);
    for (const o of openings(home)) {
      if (o.kind || o.side) continue;
      put(fromHome(home, o.x, o.y - o.h - 0.05, 0.79), [(o.w + 0.09) * home.size, 0.035, 0.075], home.yaw, 'wall', own, 0.03);
    }
  }
  const lot = HOMES[NEW_HOME];
  put(fromHome(lot, 0, 0.02, 0), [1.28, 0.07, 1.0], lot.yaw, 'stone', -1, 0.06);
  return list;
}
