// 동네를 만든다. 같은 모양은 한 번에 그려서(인스턴싱) 그리기 명령을 줄인다.
import {
  AddEquation, BufferAttribute, BufferGeometry, Color, CustomBlending, DepthTexture, InstancedBufferAttribute, InstancedMesh,
  LessEqualCompare, LinearFilter, Matrix4, Mesh, OneFactor, OrthographicCamera, Scene, ShaderMaterial, Vector3, Vector4, Vector2, WebGLRenderTarget,
} from '../../vendor/three/three.module.min.js';
import { lathe, prism, roundOutline, smoothOutline, softBox } from './prism.js';
import * as shader from './shaders.js';
import { blocks, dice, fromHome, HOMES, NEW_HOME, openings, TERRACES, trees } from './village.js';

const CASTS = 1; // 그림자를 만드는 것들의 층
const linear = (hex) => new Color(hex);
const PAINT = { wall: linear('#F3F7F9'), roof: linear('#2DC8B8'), stone: linear('#B9C8D2'), leaf: linear('#4F8F8C'), trunk: linear('#5B7382') };

// 아이콘의 집과 같은 숫자
const BODY = [[-1.02, 0], [1.02, 0], [1.02, 1.3], [0, 2.25], [-1.02, 1.3]];
const ROOF = [[-1.46, 1.2], [-1.26, 0.94], [0, 2.13], [1.26, 0.94], [1.46, 1.2], [0, 2.58]];

function geometry({ position, normal, index, corner }) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  if (corner) g.setAttribute('aCorner', new BufferAttribute(new Float32Array(corner), 3));
  g.setIndex(index);
  return g;
}

const quad = () => geometry({ position: [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], normal: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], index: [0, 1, 2, 0, 2, 3] });
const pose = (at, yaw, size = 1) => new Matrix4().makeRotationY(yaw).scale(new Vector3(size, size, size)).setPosition(...at);

/** 같은 모양을 rows만큼 놓는다. row는 { matrix, 속성이름: [숫자…] }. */
function repeat(shape, material, rows, casts = true) {
  const mesh = new InstancedMesh(shape, material, rows.length);
  rows.forEach((row, i) => mesh.setMatrixAt(i, row.matrix));
  for (const name of Object.keys(rows[0]).filter((key) => key !== 'matrix')) {
    const size = rows[0][name].length;
    shape.setAttribute(name, new InstancedBufferAttribute(new Float32Array(rows.flatMap((row) => row[name])), size));
  }
  return ready(mesh, casts);
}

function ready(mesh, casts) {
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  if (casts) mesh.layers.enable(CASTS);
  return mesh;
}

const shaded = (color, by) => color.clone().multiplyScalar(by).toArray();

function homes(clay) {
  const roll = dice(7);
  const row = (home, color) => ({ matrix: pose([home.x, home.y, home.z], home.yaw, home.size), aHome: [home.index], aLift: [home.lift], aTint: color });
  const body = geometry(prism(roundOutline(BODY, 0.16, 5), -0.75, 0.75, 0.12, 4));
  const roof = geometry(prism(roundOutline(ROOF, 0.1, 4), -0.98, 0.92, 0.09, 4));
  return [
    repeat(body, clay({ BODY: '' }), HOMES.map((home) => row(home, shaded(PAINT.wall, 0.96 + roll() * 0.04)))),
    repeat(roof, clay({ ROOF: '' }), HOMES.map((home) => row(home, shaded(PAINT.roof, 0.86 + roll() * 0.18)))),
  ];
}

function woods(clay) {
  const crown = lathe([[0.02, 0.34], [0.34, 0.36], [0.52, 0.5], [0.58, 0.72], [0.53, 1.0], [0.41, 1.36], [0.25, 1.72], [0.12, 1.92], [0.01, 1.98]], 14);
  const stem = lathe([[0.1, -0.1], [0.085, 0.45]], 8);
  const offset = crown.position.length / 3;
  const shape = geometry({
    position: [...crown.position, ...stem.position], normal: [...crown.normal, ...stem.normal],
    index: [...crown.index, ...stem.index.map((i) => i + offset)],
  });
  return repeat(shape, clay(), trees().map((tree) => ({
    matrix: pose([tree.x, tree.y, tree.z], tree.turn, tree.size), aHome: [-1], aLift: [0], aTint: shaded(PAINT.leaf, 0.72 + tree.tone * 0.4),
  })));
}

function stones(clay) {
  return repeat(geometry(softBox()), clay({ BOX: '' }), blocks().map((b) => ({
    matrix: pose(b.at, b.yaw), aHome: [b.home], aLift: [0], aSize: [...b.half, b.round], aTint: PAINT[b.tone].toArray(),
  })));
}

/** 언덕의 단. 단마다 집이 셋 이하라 바닥 셰이더가 셋만 살핀다. */
function hill(shared) {
  const layer = (line, bottom, top, yard, tone) => {
    const shape = geometry(prism(smoothOutline(line), bottom, top, 0.16, 4, { closeBack: false }));
    const count = shape.getAttribute('position').count;
    const tint = shaded(PAINT.stone, tone);
    shape.setAttribute('aTint', new BufferAttribute(new Float32Array(Array.from({ length: count }, () => tint).flat()), 3));
    shape.setAttribute('aHome', new BufferAttribute(new Float32Array(count).fill(-1), 1));
    shape.rotateX(-Math.PI / 2);
    const slots = [0, 1, 2].map((i) => yard[i]);
    const material = new ShaderMaterial({
      vertexShader: shader.clayVertex, fragmentShader: shader.groundFragment,
      uniforms: {
        ...shared,
        uTop: { value: top },
        uYard: { value: slots.map((h) => new Vector4(h?.x ?? 0, h?.z ?? 0, h?.size ?? 1, h && h.index !== NEW_HOME ? 1 : 0)) },
        uTurn: { value: slots.map((h) => new Vector2(Math.cos(h?.yaw ?? 0), Math.sin(h?.yaw ?? 0))) },
        uWho: { value: slots.map((h) => h?.index ?? -1) },
      },
    });
    return ready(new Mesh(shape, material), true);
  };
  const plain = Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * Math.PI * 2; return [Math.cos(a) * 110, Math.sin(a) * 110]; });
  return [
    layer(plain, -1, 0, [], 0.42),
    ...TERRACES.map((t, row) => layer(t.line, row ? TERRACES[row - 1].top - 0.3 : -0.3, t.top, HOMES.filter((h) => h.row === row), 0.62 + row * 0.05)),
  ];
}

function panes(shared) {
  const material = new ShaderMaterial({ vertexShader: shader.paneVertex, fragmentShader: shader.paneFragment, uniforms: shared, transparent: true, depthWrite: false });
  const halo = new ShaderMaterial({
    vertexShader: shader.haloVertex, fragmentShader: shader.haloFragment, uniforms: shared, transparent: true, depthWrite: false,
    blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor,
  });
  const glass = [], glow = [];
  for (const home of HOMES) {
    for (const o of openings(home)) {
      const side = o.side ?? 0;
      const at = side ? fromHome(home, side * 1.026, o.y, 0) : fromHome(home, o.x, o.y, 0.757);
      const matrix = pose(at, home.yaw + side * Math.PI / 2, home.size);
      glass.push({ matrix, aPane: [o.w, o.h, o.at, o.kind ?? 0], aHome: [home.index] });
      glow.push({ matrix, aSpot: [(o.kind ? 0.75 : 1.25) * home.size, o.at, o.kind ? 0.10 : 0.21, 1.7], aHome: [home.index] });
    }
    glow.push({ matrix: pose(fromHome(home, 0, 0.45 + home.lift * 0.5, 0.8), home.yaw), aSpot: [(3.0 + home.lift * 0.6) * home.size, 0.1, 0.045, 2.2], aHome: [home.index] });
  }
  const glasses = repeat(quad(), material, glass, false), glows = repeat(quad(), halo, glow, false);
  glasses.renderOrder = 1;
  glows.renderOrder = 2;
  return [glasses, glows];
}

function sky(shared) {
  const shape = geometry({ position: [-1, -1, 0, 3, -1, 0, -1, 3, 0], normal: [0, 0, 1, 0, 0, 1, 0, 0, 1], index: [0, 1, 2] });
  const mesh = ready(new Mesh(shape, new ShaderMaterial({ vertexShader: shader.skyVertex, fragmentShader: shader.skyFragment, uniforms: shared, depthWrite: false })), false);
  mesh.renderOrder = 9; // 가려진 곳은 그리지 않게 맨 뒤에
  return mesh;
}

/** 달이 만드는 그림자. 동네가 움직이지 않아 한 번만 그려 두고 계속 쓴다. */
function moonlight(scene, shared) {
  const size = 2048;
  const target = new WebGLRenderTarget(size, size, { depthTexture: new DepthTexture(size, size) });
  target.depthTexture.compareFunction = LessEqualCompare;
  target.depthTexture.minFilter = target.depthTexture.magFilter = LinearFilter;
  const camera = new OrthographicCamera(-19, 19, 17, -15, 1, 90);
  camera.position.copy(shared.uMoon.value).multiplyScalar(45).add(new Vector3(0, 2, -4));
  camera.lookAt(0, 2, -4);
  camera.updateMatrixWorld();
  camera.layers.set(CASTS);
  shared.uShade.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
  const depth = (defines) => new ShaderMaterial({ defines, vertexShader: shader.clayVertex, fragmentShader: 'void main() {}', uniforms: { ...shared, uShadow: { value: null } }, colorWrite: false });
  const plain = depth({}), box = depth({ BOX: '' });
  return (renderer) => {
    const casters = scene.children.filter((mesh) => mesh.layers.isEnabled(CASTS));
    const worn = casters.map((mesh) => mesh.material);
    casters.forEach((mesh) => { mesh.material = mesh.geometry.hasAttribute('aCorner') ? box : plain; });
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    casters.forEach((mesh, i) => { mesh.material = worn[i]; });
    shared.uShadow.value = target.depthTexture;
  };
}

export function buildWorld() {
  const lot = HOMES[NEW_HOME];
  const shared = {
    uDay: { value: 0 },
    uMoon: { value: new Vector3(-0.62, 0.66, -0.2).normalize() },
    uFogNight: { value: linear('#1A2A36') },
    uFogDay: { value: linear('#DFE8EE') },
    uSkyNight: { value: linear('#15212C') },
    uFogRange: { value: new Vector2(60, 120) },
    uLit: { value: new Float32Array(HOMES.length) },
    uGlow: { value: HOMES.map((home) => new Vector3(...fromHome(home, 0, 0.55, 1.5))) },
    uLot: { value: new Vector4(lot.x, lot.y, lot.z, 0) },
    uShade: { value: new Matrix4() },
    uShadow: { value: null },
    uUnproject: { value: new Matrix4() },
  };
  const clay = (defines = {}) => new ShaderMaterial({ defines, vertexShader: shader.clayVertex, fragmentShader: shader.clayFragment, uniforms: shared });
  const scene = new Scene();
  scene.matrixAutoUpdate = false;
  scene.add(...homes(clay), woods(clay), stones(clay), ...hill(shared), ...panes(shared), sky(shared));
  return { scene, uniforms: shared, castShadows: moonlight(scene, shared) };
}
