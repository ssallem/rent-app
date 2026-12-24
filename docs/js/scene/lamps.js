// 집집의 불빛과, 빈터에서 솟는 새 집의 시간표.
import { HOMES, NEW_HOME } from './village.js';

const RISE_TIME = 1100;
const clamp = (v) => Math.min(1, Math.max(0, v));
const settle = (t) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2; // 살짝 넘쳤다가 자리 잡는다

export function createLamps(uniforms, still) {
  const lamps = HOMES.map(() => ({ now: 0, from: 0, to: 0, start: 0, length: 1 }));
  const rising = { now: 0, from: 0, to: 0, start: 0 };

  /** 0은 꺼짐, 0.5는 반, 1은 가득. wait는 켜지기까지 기다리는 시간, step은 집과 집 사이의 시간(ms)이다. */
  function set(levels, { wait = 0, step = 70 } = {}) {
    const time = performance.now();
    let order = 0;
    levels.forEach((to, i) => {
      const lamp = lamps[i];
      if (lamp.to === to) return;
      Object.assign(lamp, { from: lamp.now, to, start: time + wait + step * order++, length: 420 + 520 * Math.abs(to - lamp.now) });
      if (still) lamp.now = to;
    });
  }

  /** 새 집을 세우거나(1) 거둔다(0). 바뀔 것이 있으면 참. */
  function raise(to) {
    if (rising.to === to) return false;
    Object.assign(rising, { from: rising.now, to, start: performance.now() });
    if (still) rising.now = to;
    return true;
  }

  /** 시간을 한 걸음 옮긴다. busy는 아직 움직이는지, grew는 새 집의 모양이 바뀌어 그림자를 다시 그려야 하는지. */
  function advance(time) {
    let busy = false, grew = false;
    if (rising.now !== rising.to) {
      const t = clamp((time - rising.start) / (rising.to ? RISE_TIME : 420));
      rising.now = t >= 1 ? rising.to : rising.from + (rising.to - rising.from) * (rising.to ? settle(t) : t * t);
      busy = grew = true;
    }
    lamps.forEach((lamp, i) => {
      if (lamp.now !== lamp.to) {
        const t = clamp((time - lamp.start) / lamp.length);
        lamp.now = t >= 1 ? lamp.to : lamp.from + (lamp.to - lamp.from) * t * t * (3 - 2 * t);
        busy = true;
      }
      uniforms.uLit.value[i] = lamp.now;
    });
    uniforms.uLit.value[NEW_HOME] *= clamp(rising.now * 2 - 1); // 새 집은 다 솟은 뒤에 불이 켜진다
    uniforms.uLot.value.w = Math.max(rising.now, 1e-4);
    return { busy, grew };
  }

  return { set, raise, advance };
}
