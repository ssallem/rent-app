// 앞에서 본 윤곽을 늘려 모서리가 부드러운 덩어리를 만든다. store/icon/icon.py의 prism과 같은 생각이다.
import { ShapeUtils, Vector2 } from '../../vendor/three/three.module.min.js';

const unit = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };

/** 윤곽의 꺾인 곳을 둥글려 [x, y, 법선x, 법선y] 점들로 바꾼다. 점은 반시계 방향이어야 한다. */
export function roundOutline(points, radius, steps) {
  const out = [];
  points.forEach(([x, y], i) => {
    const [px, py] = points[(i + points.length - 1) % points.length];
    const [qx, qy] = points[(i + 1) % points.length];
    const a = unit(x - px, y - py);
    const b = unit(qx - x, qy - y);
    const turn = Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1])));
    const cut = Math.min(radius * Math.tan(turn / 2), Math.hypot(x - px, y - py) * 0.45, Math.hypot(qx - x, qy - y) * 0.45);
    for (let k = 0; k <= steps; k++) {
      const t = k / steps, s = 1 - t;
      const n = unit(a[1] * s + b[1] * t, -(a[0] * s + b[0] * t));
      out.push([x - a[0] * cut * s * s + b[0] * cut * t * t, y - a[1] * cut * s * s + b[1] * cut * t * t, n[0], n[1]]);
    }
  });
  return out;
}

/** 이미 매끈한 닫힌 선(언덕의 등고선)에 법선을 붙인다. */
export function smoothOutline(points) {
  return points.map(([x, y], i) => {
    const p = points[(i + points.length - 1) % points.length], q = points[(i + 1) % points.length];
    const d = unit(q[0] - p[0], q[1] - p[1]);
    return [x, y, d[1], -d[0]];
  });
}

/** 윤곽을 z 방향 back..front로 늘린다. 돌려주는 것은 { position, normal, index }. */
export function prism(outline, back, front, bevel, steps, { closeBack = true } = {}) {
  const position = [], normal = [], index = [];
  const n = outline.length;
  const ring = (inset, z, side, up) => {
    for (const [x, y, nx, ny] of outline) {
      position.push(x - nx * inset, y - ny * inset, z);
      normal.push(nx * side, ny * side, up);
    }
  };
  const turns = Array.from({ length: steps + 1 }, (_, j) => (j / steps) * Math.PI / 2);
  for (const a of turns) ring(bevel * (1 - Math.sin(a)), front - bevel * (1 - Math.cos(a)), Math.sin(a), Math.cos(a));
  if (closeBack) for (const a of [...turns].reverse()) ring(bevel * (1 - Math.sin(a)), back + bevel * (1 - Math.cos(a)), Math.sin(a), -Math.cos(a));
  else ring(0, back, 1, 0);
  const rings = position.length / 3 / n;
  for (let r = 0; r + 1 < rings; r++) {
    for (let i = 0; i < n; i++) {
      const a = r * n + i, b = r * n + (i + 1) % n;
      index.push(a, a + n, b, b, a + n, b + n);
    }
  }
  const cap = (first, flip) => {
    const contour = Array.from({ length: n }, (_, i) => new Vector2(position[(first + i) * 3], position[(first + i) * 3 + 1]));
    for (const [a, b, c] of ShapeUtils.triangulateShape(contour, [])) index.push(first + a, first + (flip ? c : b), first + (flip ? b : c));
  };
  cap(0, false);
  if (closeBack) cap((rings - 1) * n, true);
  return { position, normal, index };
}

/** 세로축으로 돌려 만든 둥근 덩어리. profile은 아래에서 위로 [반지름, 높이]. */
export function lathe(profile, sides) {
  const position = [], normal = [], index = [];
  profile.forEach(([r, y], i) => {
    const p = profile[Math.max(0, i - 1)], q = profile[Math.min(profile.length - 1, i + 1)];
    const [dr, dy] = unit(q[0] - p[0], q[1] - p[1]);
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      position.push(Math.sin(a) * r, y, Math.cos(a) * r);
      normal.push(Math.sin(a) * dy, -dr, Math.cos(a) * dy);
    }
    if (i === 0) return;
    for (let s = 0; s < sides; s++) {
      const a = (i - 1) * sides + s, b = (i - 1) * sides + (s + 1) % sides;
      index.push(a, b, a + sides, b, b + sides, a + sides);
    }
  });
  return { position, normal, index };
}

/** 어떤 크기로 늘려도 모서리 둥글기가 같은 상자. position은 모서리 안쪽의 공, corner는 어느 모서리인지(±1)다. */
export function softBox() {
  const position = [], normal = [], corner = [], index = [];
  const grid = [[-1, -1], [-1, 0], [1, 0], [1, 1]]; // [모서리, 공 위의 자리]
  const axes = [[0, 1, 2], [1, 2, 0], [2, 0, 1]];
  for (const [u, v, w] of axes) {
    for (const side of [-1, 1]) {
      const first = position.length / 3;
      for (const [cv, pv] of grid) {
        for (const [cu, pu] of grid) {
          const p = [0, 0, 0], c = [0, 0, 0];
          p[u] = pu; p[v] = pv; p[w] = side;
          c[u] = cu; c[v] = cv; c[w] = side;
          const l = Math.hypot(...p);
          position.push(p[0] / l, p[1] / l, p[2] / l);
          normal.push(p[0] / l, p[1] / l, p[2] / l);
          corner.push(...c);
        }
      }
      for (let j = 0; j < 3; j++) {
        for (let i = 0; i < 3; i++) {
          const a = first + j * 4 + i, b = a + 1, d = a + 4, e = a + 5;
          if (side > 0) index.push(a, b, d, b, e, d); else index.push(a, d, b, b, d, e);
        }
      }
    }
  }
  return { position, normal, corner, index };
}
