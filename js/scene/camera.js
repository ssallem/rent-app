// 카메라 자리. 화면 어디에 무엇을 얼마나 크게 담을지는 HTML의 .frame 상자가 정한다.
import { MathUtils, Matrix4, PerspectiveCamera, Vector3 } from '../../vendor/three/three.module.min.js';
import { HOMES } from './village.js';

const FOV = 21; // 멀리서 당겨 찍은 듯 납작하게

export const SHOTS = {
  village: { at: [0.75, 4.15, -3.6], yaw: -0.2, pitch: 0.36, wide: 16.2, tall: 15.2 },
  arrive: { at: [5.3, 3.55, -2.9], yaw: -0.14, pitch: 0.26, wide: 8.0, tall: 5.8 },
  above: { at: [0.5, 3.2, -3.9], yaw: -0.3, pitch: 1.34, wide: 17.2, tall: 18.5 },
  morning: { at: [0.6, 4.55, -3.6], yaw: 0.2, pitch: 0.3, wide: 17.2, tall: 15.6 },
};

const LEANS = [0.4, -0.4, 0.56, -0.56, 0.24, -0.24];

/** 그 방향에서 볼 때 앞집이 얼마나 가리는지. 가장 덜 가리는 쪽에서 본다. */
function blocked(home, yaw, pitch) {
  return HOMES.slice(0, -1).reduce((sum, other) => {
    const dx = other.x - home.x, dz = other.z - home.z;
    const ahead = dx * Math.sin(yaw) + dz * Math.cos(yaw), aside = Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw));
    if (other === home || ahead < 1) return sum;
    const over = other.y + (2.5 + other.lift) * other.size - (home.y + ahead * Math.tan(pitch));
    return sum + Math.max(0, 2.7 - aside) * Math.max(0, over);
  }, 0);
}

/** 집 하나를 비스듬히 바라보는 자리. */
export function homeShot(index) {
  const home = HOMES[index];
  const pitch = 0.27;
  const lean = LEANS.reduce((best, one) => (blocked(home, home.yaw + one, pitch) < blocked(home, home.yaw + best, pitch) - 0.05 ? one : best));
  const tall = (2.75 + home.lift) * home.size;
  return {
    at: [home.x, home.y + tall * 0.47, home.z + 0.3], yaw: home.yaw + lean, pitch,
    wide: 4.9 * home.size, tall: tall * 1.32,
  };
}

const lerp = MathUtils.lerp;

/** 두 자리 사이. 멀리 옮길 때는 한 번 물러났다가 다가간다. */
export function between(a, b, t, lift = 0) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const far = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2]);
  const back = 1 + lift * Math.min(1, far / 7) * Math.sin(Math.PI * t);
  const scale = (p, q) => Math.exp(lerp(Math.log(p), Math.log(q), t)) * back;
  return {
    at: a.at.map((v, i) => lerp(v, b.at[i], t)), yaw: lerp(a.yaw, b.yaw, t), pitch: lerp(a.pitch, b.pitch, t),
    wide: scale(a.wide, b.wide), tall: scale(a.tall, b.tall),
  };
}

export const mixRect = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t), h: lerp(a.h, b.h, t) });

export function createCamera() {
  const camera = new PerspectiveCamera(FOV, 1, 4, 260);
  const target = new Vector3(), spot = new Vector3(), unproject = new Matrix4();
  camera.matrixAutoUpdate = false;
  return {
    camera,
    unproject,
    /** shot을 화면(vw×vh)의 rect 안에 꼭 맞게 담는다. */
    aim(shot, rect, vw, vh) {
      const perPixel = Math.max(shot.wide / rect.w, shot.tall / rect.h);
      const distance = (perPixel * vh) / (2 * Math.tan(MathUtils.degToRad(FOV / 2)));
      target.set(...shot.at);
      const flat = Math.cos(shot.pitch) * distance;
      spot.set(target.x + Math.sin(shot.yaw) * flat, target.y + Math.sin(shot.pitch) * distance, target.z + Math.cos(shot.yaw) * flat);
      camera.position.copy(spot);
      camera.updateMatrix(); // lookAt이 지금 자리를 알 수 있게 먼저 셈해 둔다
      camera.lookAt(target);
      camera.updateMatrix();
      camera.updateMatrixWorld(true);
      camera.aspect = vw / vh;
      camera.near = Math.max(1, distance * 0.35);
      camera.far = distance + 170;
      // 렌즈를 옮기듯 화면만 밀어서, 원근은 그대로 두고 rect 가운데로 보낸다
      camera.setViewOffset(vw, vh, vw / 2 - (rect.x + rect.w / 2), vh / 2 - (rect.y + rect.h / 2), vw, vh);
      unproject.copy(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
      return distance;
    },
  };
}
