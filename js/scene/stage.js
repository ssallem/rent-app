// 무대: 렌더러와 카메라의 움직임. 바뀌는 것이 없으면 한 장도 그리지 않는다.
import { Vector3, WebGLRenderer } from '../../vendor/three/three.module.min.js';
import { between, createCamera, homeShot, mixRect, SHOTS } from './camera.js';
import { createLamps } from './lamps.js';
import { createPace } from './pace.js';
import { HOMES } from './village.js';
import { buildWorld } from './world.js';

const TRAVEL = 1500; // 카메라가 집까지 가는 시간(ms)
const INTRO = 3200;
const MAX_RATIO = 1.75;
const clamp = (v) => Math.min(1, Math.max(0, v));
const soft = (t) => t * t * (3 - 2 * t);
const glide = (t) => (t < 0.5 ? 8 * t ** 4 : 1 - (-2 * t + 2) ** 4 / 2); // 천천히 떠나 길게 멈춘다

/**
 * @param canvas 그릴 곳
 * @param place  scroll.js가 만든 것. 지금 어느 장면에 있고 화면 어디에 담을지 알려 준다
 * @param still  참이면 움직임 없이 결과만 보인다
 * @param onDraw 한 장 그릴 때마다 부른다
 */
export function createStage({ canvas, place, still, onDraw }) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const { scene, uniforms, castShadows } = buildWorld();
  const rig = createCamera();
  const lamps = createLamps(uniforms, still);
  const pace = createPace(Math.min(devicePixelRatio || 1, MAX_RATIO), fit);

  const trip = { from: SHOTS.village, to: SHOTS.village, start: 0, now: 1 }; // 동네와 집 사이를 오가는 길
  const slide = { from: null, start: 0, length: 1, now: 1 }; // 담을 창이 갑자기 바뀔 때 따라가는 길
  const intro = { start: 0, now: still ? 1 : 0 };
  const pointer = { x: 0, y: 0, toX: 0, toY: 0 };
  let size = { w: 0, h: 0 }, framedWidth = 0, mix = null, rect = null;
  let frame = 0, last = 0, awake = true, shadowsDirty = true;

  renderer.setClearColor(0x15212c, 1);
  renderer.info.autoReset = false;

  function fit() {
    renderer.setPixelRatio(pace.ratio);
    renderer.setSize(size.w, size.h, false);
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w === size.w && h === size.h) return;
    size = { w, h };
    fit();
    wake();
  }

  function wake() {
    if (!frame && awake) frame = requestAnimationFrame(tick);
  }

  const currentTrip = () => between(trip.from, trip.to, glide(trip.now), 0.32);

  /** 집 하나를 보러 간다. null이면 동네로 돌아온다. */
  function look(index) {
    const to = index === null ? SHOTS.village : homeShot(index);
    Object.assign(trip, { from: currentTrip(), to, start: performance.now(), now: still ? 1 : 0 });
    follow(TRAVEL);
  }

  function follow(length) {
    if (!still && rect) Object.assign(slide, { from: rect, start: performance.now(), length, now: 0 });
    wake();
  }

  /** 글이나 화면 크기가 바뀌어 창이 달라졌을 때. 카메라가 이미 가는 중이면 그 길에 맡긴다. */
  function reframe() {
    if (trip.now >= 1 && size.w === framedWidth) follow(520); else wake();
    framedWidth = size.w;
  }

  function advance(time, dt) {
    const { busy, grew } = lamps.advance(time);
    shadowsDirty ||= grew;
    let moving = busy;
    if (trip.now < 1) { trip.now = clamp((time - trip.start) / TRAVEL); moving = true; }
    if (slide.now < 1) { slide.now = clamp((time - slide.start) / slide.length); moving = true; }
    if (intro.now < 1) { intro.start ||= time; intro.now = clamp((time - intro.start) / INTRO); moving = true; }
    const ease = 1 - Math.exp(-dt * 3.2);
    for (const [now, to] of [['x', 'toX'], ['y', 'toY']]) {
      const gap = pointer[to] - pointer[now];
      if (Math.abs(gap) < 0.0008) pointer[now] = pointer[to];
      else { pointer[now] += gap * ease; moving = true; }
    }
    return moving;
  }

  /** 스크롤 자리를 부드럽게 따라간다. 아직 덜 왔으면 참. */
  function chase(dt) {
    const spot = still ? Math.round(place.spot()) : place.spot();
    const gap = mix === null || still ? 0 : spot - mix;
    const moving = Math.abs(gap) > 0.0006;
    mix = moving ? mix + gap * (1 - Math.exp(-dt * 9)) : spot;
    return moving;
  }

  function aim() {
    const near = place.at(mix), t = soft(near.mix);
    const shotOf = (name) => (name === 'village' ? currentTrip() : SHOTS[name]);
    const shot = between(shotOf(near.from.name), shotOf(near.to.name), t);
    rect = mixRect(near.from.rect, near.to.rect, t);
    if (slide.now < 1) rect = mixRect(slide.from, rect, (slide.length === TRAVEL ? glide : soft)(slide.now));
    const far = (1 - intro.now) ** 3; // 처음에는 조금 떨어진 데서 다가온다
    const distance = rig.aim({
      at: shot.at, wide: shot.wide * (1 + 0.22 * far), tall: shot.tall * (1 + 0.22 * far),
      yaw: shot.yaw - 0.16 * far + pointer.x * 0.055, pitch: shot.pitch + 0.07 * far + pointer.y * 0.022,
    }, rect, size.w, size.h);
    uniforms.uDay.value = place.day;
    uniforms.uFogRange.value.set(distance + 7, distance + 62);
    uniforms.uUnproject.value.copy(rig.unproject);
  }

  function draw() {
    if (shadowsDirty) { castShadows(renderer); shadowsDirty = false; }
    renderer.info.reset();
    renderer.render(scene, rig.camera);
    onDraw?.();
  }

  function tick(time) {
    frame = 0;
    if (!size.w || !awake) return;
    const dt = last ? Math.min(0.05, (time - last) / 1000) : 0.016;
    if (last) pace.watch(time - last);
    last = time;
    const moving = [advance(time, dt), chase(dt)].some(Boolean);
    aim();
    if (!place.covered) draw();
    if (moving) wake(); else last = 0;
  }

  const point = new Vector3();
  /** 집이 화면 어디에 보이는지. x, y는 가운데이고 단위는 CSS 픽셀이다. */
  function whereIs(index) {
    const home = HOMES[index], units = 2.5 + home.lift;
    const flat = (y) => {
      point.set(home.x, y, home.z).project(rig.camera);
      return [(point.x * 0.5 + 0.5) * size.w, (0.5 - point.y * 0.5) * size.h];
    };
    const [x, top] = flat(home.y + units * home.size), [, bottom] = flat(home.y);
    return { x, y: (top + bottom) / 2, w: ((bottom - top) / units) * 2.9, h: bottom - top };
  }

  return {
    resize, reframe, wake, look, whereIs,
    setLights(levels, timing) { lamps.set(levels, timing); wake(); },
    raise(up) { if (lamps.raise(up)) { shadowsDirty = true; wake(); } },
    lean(x, y) { pointer.toX = x; pointer.toY = y; wake(); },
    pause(off) {
      awake = !off;
      last = 0;
      if (awake) wake(); else { cancelAnimationFrame(frame); frame = 0; }
    },
    get stats() { const { calls, triangles, frame: frames } = renderer.info.render; return { calls, triangles, ratio: pace.ratio, frames }; },
  };
}
