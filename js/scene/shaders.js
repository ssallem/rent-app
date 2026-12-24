// 진짜 조명은 쓰지 않는다. 달빛 하나와 창에서 새는 빛을 셰이더에서 직접 셈해 휴대폰에서도 가볍다.
import { HOMES, NEW_HOME } from './village.js';

const COUNT = HOMES.length;

const COMMON = /* glsl */`
precision highp float;
precision highp sampler2DShadow;
#define COUNT ${COUNT}
uniform float uDay;
uniform vec3 uMoon;
uniform vec3 uFogNight;
uniform vec3 uFogDay;
uniform vec2 uFogRange;
uniform float uLit[COUNT];
uniform vec3 uGlow[COUNT];
const vec3 AMBER = vec3(1.0, 0.578, 0.181);
const vec3 HEART = vec3(1.0, 0.811, 0.539);
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

/** 새 집은 빈터에서 솟는다. 나머지 집은 늘 제자리다. */
const RISE = /* glsl */`
uniform vec4 uLot;
vec3 rise(vec3 world, float home) {
  if (abs(home - ${NEW_HOME.toFixed(1)}) > 0.5) return world;
  float up = uLot.w, wide = smoothstep(0.0, 0.35, up);
  return uLot.xyz + (world - uLot.xyz) * vec3(wide, up, wide);
}
`;

export const clayVertex = /* glsl */`
${COMMON}
${RISE}
attribute vec3 aCorner;
attribute vec4 aSize;
attribute float aHome;
attribute float aLift;
attribute vec3 aTint;
uniform mat4 uShade;
varying vec3 vNormal2;
varying vec3 vWorld;
varying vec3 vLocal;
varying vec3 vTint;
varying vec3 vShade;
varying float vLift;
varying float vWarm;
varying float vOwn;
void main() {
  vec3 p = position;
  #ifdef BOX
    p = aCorner * (aSize.xyz - aSize.w) + position * aSize.w;
  #endif
  if (p.y > 0.65) p.y += aLift;
  vLocal = p;
  vLift = aLift;
  vTint = aTint;
  vec4 world = vec4(p, 1.0);
  vec3 n = normal;
  #ifdef USE_INSTANCING
    world = instanceMatrix * world;
    n = mat3(instanceMatrix) * n;
  #endif
  world.xyz = rise(world.xyz, aHome);
  n = normalize(n);
  vNormal2 = n;
  vWorld = world.xyz;
  vShade = (uShade * vec4(world.xyz + n * 0.035, 1.0)).xyz;
  vOwn = 0.0;
  vWarm = 0.0;
  for (int i = 0; i < COUNT; i++) {
    float mine = 1.0 - step(0.5, abs(float(i) - aHome));
    vOwn += mine * uLit[i];
    vec3 to = uGlow[i] - world.xyz;
    float d2 = dot(to, to);
    vWarm += uLit[i] * (0.35 + 0.65 * max(dot(n, to * inversesqrt(d2 + 0.01)), 0.0)) / (1.0 + d2 * 0.9);
  }
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const LIGHT = /* glsl */`
uniform sampler2DShadow uShadow;
varying vec3 vNormal2;
varying vec3 vWorld;
varying vec3 vLocal;
varying vec3 vTint;
varying vec3 vShade;
varying float vLift;
varying float vWarm;
varying float vOwn;

float shadow() {
  // 달빛을 재지 않은 먼 땅은 그냥 밝다
  vec2 rim = smoothstep(0.5, 0.42, abs(vShade.xy - 0.5));
  float turn = grain(gl_FragCoord.xy) * 6.2831853, sum = 0.0;
  for (int i = 0; i < 8; i++) {
    float r = sqrt((float(i) + 0.5) / 8.0) * 0.0021, a = float(i) * 2.39996 + turn;
    sum += textureLod(uShadow, vec3(vShade.xy + r * vec2(cos(a), sin(a)), vShade.z - 0.0012), 0.0);
  }
  return mix(1.0, sum / 8.0, rim.x * rim.y);
}

vec3 clay(vec3 albedo, float open, float lit) {
  vec3 n = normalize(vNormal2);
  vec3 eye = normalize(cameraPosition - vWorld);
  float up = n.y * 0.5 + 0.5;
  float sun = max(dot(n, uMoon), 0.0) * lit;
  vec3 night = mix(vec3(0.024, 0.042, 0.056), vec3(0.056, 0.098, 0.128), up) * open + vec3(0.17, 0.285, 0.36) * sun;
  vec3 day = mix(vec3(0.44, 0.50, 0.54), vec3(0.62, 0.68, 0.71), up) * open + vec3(0.42, 0.40, 0.385) * sun;
  float rim = pow(1.0 - max(dot(n, eye), 0.0), 3.0);
  night += vec3(0.05, 0.10, 0.13) * rim * up * open;
  return albedo * mix(night, day, uDay);
}

vec3 finish(vec3 color) {
  float far = smoothstep(uFogRange.x, uFogRange.y, length(cameraPosition - vWorld));
  color = mix(color, mix(uFogNight, uFogDay, uDay), far);
  return color;
}
#define OUT(c) gl_FragColor = linearToOutputTexel(vec4(c, 1.0)); gl_FragColor.rgb += (grain(gl_FragCoord.xy + 17.0) - 0.5) / 255.0;
`;

export const clayFragment = /* glsl */`
${COMMON}
${LIGHT}
void main() {
  vec3 n = normalize(vNormal2);
  float open = 1.0;
  float warm = vWarm * 0.5;
  #if defined(BODY) || defined(ROOF)
    // 면이 커서 꼭짓점으로는 얼룩이 진다. 이웃집 불빛을 점마다 셈한다
    warm = 0.0;
    for (int i = 0; i < COUNT; i++) {
      vec3 to = uGlow[i] - vWorld;
      float d2 = dot(to, to);
      warm += uLit[i] * max(dot(n, to * inversesqrt(d2 + 0.01)), 0.0) / (1.0 + d2 * 0.9);
    }
  #endif
  #ifdef BODY
    // 처마 밑과 땅에 닿는 곳은 어둡고, 불이 켜지면 앞마당에서 튄 빛이 벽 아래를 데운다
    float eave = 2.13 + vLift - abs(vLocal.x) * 0.944 - vLocal.y;
    open = (0.45 + 0.55 * smoothstep(-0.05, 0.6, eave)) * (0.7 + 0.3 * smoothstep(0.0, 0.5, vLocal.y));
    float front = smoothstep(0.55, 0.75, vLocal.z);
    warm = warm * 0.42 + vOwn * vOwn * front * (0.17 * exp(-vLocal.y * 1.3) + 0.035);
  #endif
  #ifdef ROOF
    float under = smoothstep(0.1, -0.7, n.y);
    warm = warm * 0.35 + vOwn * under * 0.14 * smoothstep(0.0, 0.95, vLocal.z);
  #endif
  vec3 color = clay(vTint, open, shadow()) + vTint * AMBER * warm * (1.0 - uDay * 0.6);
  OUT(finish(color))
}
`;

/** 언덕의 단 하나. 그 단에 있는 집 셋까지의 그늘과 창 무늬를 바닥에 그린다. */
export const groundFragment = /* glsl */`
${COMMON}
${LIGHT}
uniform vec4 uYard[3];
uniform vec2 uTurn[3];
uniform int uWho[3];
uniform float uTop;

float beam(float x, float half_, float blur) {
  return smoothstep(half_ + blur, half_ - blur, abs(x));
}

void main() {
  float open = 1.0, pool = 0.0;
  float flat_ = smoothstep(0.6, 0.95, normalize(vNormal2).y) * (1.0 - smoothstep(0.02, 0.12, abs(vWorld.y - uTop)));
  for (int i = 0; i < 3; i++) {
    if (uWho[i] < 0) continue;
    vec2 d = vWorld.xz - uYard[i].xy;
    vec2 l = vec2(d.x * uTurn[i].x - d.y * uTurn[i].y, d.x * uTurn[i].y + d.y * uTurn[i].x) / uYard[i].z;
    vec2 q = abs(l) - vec2(1.02, 0.75);
    float away = length(max(q, 0.0));
    float here = uYard[i].w;
    open *= 1.0 - 0.62 * here * exp(-away * 3.0);
    float f = l.y - 0.75;
    if (f <= 0.0 || f > 4.0) continue;
    float level = 0.0;
    for (int k = 0; k < COUNT; k++) if (k == uWho[i]) level = uLit[k];
    float blur = 0.05 + 0.24 * f, wide = 0.12 * f;
    float bars = 1.0 - 0.45 * exp(-pow((l.x + 0.43 + 0.1 * f) / (0.035 + 0.09 * f), 2.0)) * exp(-f * 0.6);
    float sill = 1.0 - 0.4 * exp(-pow((f - 0.62) / 0.09, 2.0));
    float window = beam(l.x + 0.43 + 0.1 * f, 0.33 + wide, blur) * bars * sill * smoothstep(0.02, 0.3, level);
    float door = beam(l.x - 0.47 - 0.06 * f, 0.2 + wide, blur) * smoothstep(0.55, 0.8, level) * 0.9;
    float haze = beam(l.x, 0.9 + 0.3 * f, 0.7 + 0.2 * f) * level * 0.32;
    pool += here * ((window + door) * smoothstep(0.02, 0.28, f) * exp(-f * 0.95) + haze * exp(-f * 0.7)) * (0.25 + 0.75 * level);
  }
  open = mix(1.0, open, flat_);
  float spread = 0.0;
  for (int i = 0; i < COUNT; i++) {
    vec3 to = uGlow[i] - vWorld;
    spread += uLit[i] / (1.0 + dot(to, to) * 1.3);
  }
  vec3 tint = mix(vTint, vec3(0.80, 0.87, 0.91) * (0.86 + vTint.g * 0.35), uDay); // 아침 땅은 하늘빛에 녹아든다
  vec3 color = clay(tint, open, shadow());
  color += vTint * mix(AMBER, HEART, 0.25) * (pool * flat_ * 1.9 + spread * 0.24) * (1.0 - uDay * 0.75);
  OUT(finish(color))
}
`;

export const paneVertex = /* glsl */`
${COMMON}
${RISE}
attribute vec4 aPane;  // 반폭, 반높이, 켜지는 때, 종류(0 창, 1 문, 2 둥근 창)
attribute float aHome;
varying vec2 vAt;
varying vec4 vPane;
varying vec3 vEye;
varying vec3 vWorld;
varying float vLevel;
varying float vHouse;
const float EDGE = 0.10;
void main() {
  vPane = aPane;
  vHouse = aHome;
  vLevel = 0.0;
  for (int i = 0; i < COUNT; i++) vLevel += (1.0 - step(0.5, abs(float(i) - aHome))) * uLit[i];
  vAt = position.xy * (aPane.xy + EDGE);
  vec4 world = instanceMatrix * vec4(vAt, 0.0, 1.0);
  mat3 turn = mat3(instanceMatrix);
  world.xyz = rise(world.xyz, aHome);
  vWorld = world.xyz;
  vEye = (world.xyz - cameraPosition) * turn; // 창 안을 들여다보는 방향(창 기준)
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

/** 창 한 칸. 평면이지만 안쪽에 방이 있는 것처럼 시선을 따라 벽과 천장을 찾는다. */
export const paneFragment = /* glsl */`
${COMMON}
varying vec2 vAt;
varying vec4 vPane;
varying vec3 vEye;
varying vec3 vWorld;
varying float vLevel;
varying float vHouse;

float box(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

vec3 room(vec2 p, vec3 dir, vec2 size, float on) {
  vec3 half_ = vec3(size.x * 1.7, size.y * 1.35, 1.1);
  vec3 from = vec3(p, 0.0);
  vec3 inv = 1.0 / (dir + vec3(1e-4));
  float tx = max((half_.x - from.x) * inv.x, (-half_.x - from.x) * inv.x);
  float ty = max((half_.y - from.y) * inv.y, (-half_.y - from.y) * inv.y);
  float tz = -half_.z * inv.z;
  float t = min(min(tx, ty), tz);
  vec3 hit = from + dir * t;
  vec3 lamp = vec3(0.12 * half_.x, half_.y * 0.55, -0.55);
  float near = 1.0 / (1.0 + dot(hit - lamp, hit - lamp) * 1.9);
  float face = t == ty ? (dir.y > 0.0 ? 1.12 : 0.62) : t == tx ? 0.80 : 1.0;
  vec3 toLamp = lamp - from;
  float along = max(dot(toLamp, dir), 0.0);
  float miss = length(toLamp - dir * along);
  float bulb = smoothstep(0.10, 0.07, miss), halo = exp(-miss * miss * 9.0);
  vec3 lit = mix(AMBER * 0.62, HEART * 1.08, clamp(near * face * 1.05, 0.0, 1.0));
  lit = mix(lit, HEART * 1.25, clamp(halo * 0.55 + bulb, 0.0, 1.0));
  vec3 dark = mix(vec3(0.010, 0.019, 0.027), vec3(0.13, 0.19, 0.23), uDay) * (0.6 + near);
  return mix(dark, lit, on);
}

void main() {
  float round_ = vPane.w > 1.5 ? vPane.x : (vPane.w > 0.5 ? 0.12 : 0.07);
  float d = box(vAt, vPane.xy, round_);
  float aa = fwidth(d);
  float outer = box(vAt, vPane.xy + 0.065, round_ + 0.065);
  float alpha = 1.0 - smoothstep(-aa, aa, outer);
  if (alpha < 0.01) discard;

  // 창마다 켜지는 때가 달라 하나씩 톡톡 켜진다. 켜지는 순간만 살짝 밝다
  float on = smoothstep(vPane.z, vPane.z + 0.12, vLevel);
  float pop = on * (1.0 - smoothstep(vPane.z + 0.12, vPane.z + 0.4, vLevel)) * 0.25;
  float full = smoothstep(0.5, 0.95, vLevel);
  vec3 dir = normalize(vEye);
  vec3 color;
  if (vPane.w > 0.5 && vPane.w < 1.5) {
    // 문: 위쪽 작은 유리로만 빛이 샌다
    vec2 q = vAt - vec2(0.0, vPane.y * 0.42);
    float glass = 1.0 - smoothstep(-aa, aa, box(q, vec2(0.115, 0.12), 0.05));
    vec3 wood = vec3(0.060, 0.105, 0.135) * (1.0 + 0.5 * uDay * 3.0) + AMBER * 0.035 * on;
    float knob = 1.0 - smoothstep(0.018, 0.018 + aa, length(vAt - vec2(-0.15, -0.06)));
    color = mix(wood, room(q, dir, vec2(0.14), on) * mix(0.8, 1.0, full), glass) + knob * 0.12;
  } else {
    color = room(vAt, dir, vPane.xy, on);
    // 반만 켜진 집은 가리개가 창의 반을 덮는다
    float drop = mix(vPane.y * 2.0, 0.0, 0.5 + 0.5 * full) * step(0.01, on);
    float edge = vPane.y - drop;
    float shade = smoothstep(edge - aa, edge + aa, vAt.y) * step(0.02, drop);
    vec3 cloth = mix(vec3(0.030, 0.052, 0.068), AMBER * vec3(0.20, 0.17, 0.13), on);
    color = mix(color, cloth, shade * (1.0 - step(1.5, vPane.w)));
    vec2 bar = abs(vAt);
    float cross_ = min(bar.x, vPane.w > 1.5 ? bar.y : abs(vAt.y - vPane.y * 0.12));
    vec3 wood = mix(vec3(0.045, 0.075, 0.095), AMBER * 0.30, on * 0.8);
    color = mix(color, mix(wood, vec3(0.75), uDay * 0.7), 1.0 - smoothstep(0.014, 0.014 + aa * 1.2, cross_));
    color += vec3(0.05, 0.085, 0.11) * smoothstep(0.25, 0.0, abs(vAt.x * 0.8 + vAt.y - 0.1)) * (1.0 - on) * (0.6 + uDay * 2.0); // 꺼진 유리에 비친 하늘
  }
  color *= 1.0 + pop;
  color *= 1.0 - 0.45 * smoothstep(-0.10, 0.0, d) * (0.6 + 0.4 * step(0.0, vAt.y)); // 창틀이 드리운 그늘

  float frame = smoothstep(-aa, aa, d);
  vec3 trim = mix(vec3(0.105, 0.160, 0.195), vec3(0.80, 0.85, 0.88), uDay) + AMBER * on * 0.10 * smoothstep(0.065, 0.0, d);
  color = mix(color, trim * (0.85 + 0.3 * smoothstep(-1.0, 1.0, vAt.y / vPane.y)), frame);

  float far = smoothstep(uFogRange.x, uFogRange.y, length(cameraPosition - vWorld));
  color = mix(color, mix(uFogNight, uFogDay, uDay), far * (1.0 - on * 0.5));
  gl_FragColor = linearToOutputTexel(vec4(color, 1.0));
  gl_FragColor.a = alpha;
}
`;

/** 창 둘레로 번지는 빛. 화면 전체를 흐리는 후처리 대신 쓴다. */
export const haloVertex = /* glsl */`
${COMMON}
${RISE}
attribute vec4 aSpot;  // 크기, 켜지는 때, 세기, 카메라 쪽으로 당기는 거리
attribute float aHome;
varying vec2 vAt;
varying float vPower;
void main() {
  float level = 0.0;
  for (int i = 0; i < COUNT; i++) level += (1.0 - step(0.5, abs(float(i) - aHome))) * uLit[i];
  vec3 at = rise(instanceMatrix[3].xyz, aHome);
  float facing = smoothstep(-0.05, 0.45, dot(normalize(mat3(instanceMatrix)[2]), normalize(cameraPosition - at)));
  vPower = smoothstep(aSpot.y, aSpot.y + 0.14, level) * mix(0.38, 1.0, smoothstep(0.5, 1.0, level)) * aSpot.z * facing * (1.0 - 0.72 * uDay);
  vAt = position.xy;
  vec4 view = viewMatrix * vec4(at + normalize(cameraPosition - at) * aSpot.w, 1.0);
  view.xy += position.xy * aSpot.x * step(0.001, vPower);
  gl_Position = projectionMatrix * view;
}
`;

export const haloFragment = /* glsl */`
${COMMON}
varying vec2 vAt;
varying float vPower;
void main() {
  float r = dot(vAt, vAt);
  float glow = (exp(-r * 4.2) - 0.015) * vPower;
  if (glow < 0.002) discard;
  gl_FragColor = vec4(AMBER * vec3(1.0, 0.92, 0.85) * glow + (grain(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}
`;

/** 하늘과 먼 산. 화면을 덮는 삼각형 하나에 시선 방향으로 그린다. */
export const skyVertex = /* glsl */`
varying vec2 vNdc;
void main() { vNdc = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }
`;

export const skyFragment = /* glsl */`
${COMMON}
uniform mat4 uUnproject;
uniform vec3 uSkyNight;
varying vec2 vNdc;
float ridge(float a, float s) { return sin(a * 3.1 + s) * 0.5 + sin(a * 7.3 + s * 2.1) * 0.25 + sin(a * 15.7 + s * 0.7) * 0.10; }
void main() {
  vec4 a = uUnproject * vec4(vNdc, -1.0, 1.0), b = uUnproject * vec4(vNdc, 1.0, 1.0);
  vec3 dir = normalize(b.xyz / b.w - a.xyz / a.w);
  float up = dir.y, side = atan(dir.x, -dir.z);
  vec3 fog = mix(uFogNight, uFogDay, uDay);
  vec3 sky = mix(mix(uFogNight * 1.25, uSkyNight, smoothstep(-0.02, 0.17, up)), uFogDay, uDay);
  float far = smoothstep(0.0, 0.004, 0.045 + 0.030 * ridge(side * 1.6, 1.3) - up);
  float close = smoothstep(0.0, 0.004, 0.005 + 0.030 * ridge(side * 2.2, 4.2) - up);
  sky = mix(sky, mix(uFogNight * 0.92, uFogDay * 0.93, uDay), far);
  sky = mix(sky, mix(uFogNight * 0.78, uFogDay * 0.86, uDay), close * 0.9);
  sky = mix(sky, fog, smoothstep(0.0, -0.10, up));
  gl_FragColor = linearToOutputTexel(vec4(sky, 1.0));
  gl_FragColor.rgb += (grain(gl_FragCoord.xy) - 0.5) / 255.0;
}
`;
