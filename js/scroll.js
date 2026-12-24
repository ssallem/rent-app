// 스크롤 자리를 장면 사이의 자리로 바꾼다. 각 구역의 .frame 상자가 그 장면을 담을 창이다.
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const HEAD = 56; // 위쪽 앱 이름 자리

export function createScroll(names) {
  const sections = names.map((name) => document.querySelector(`[data-scene="${name}"]`));
  let stops = [];

  function measure() {
    stops = sections.map((section, i) => {
      const box = section.getBoundingClientRect(), frame = section.querySelector('.frame').getBoundingClientRect();
      return {
        name: names[i], first: i === 0, last: i === names.length - 1, top: box.top + scrollY, height: box.height,
        frame: { x: frame.left, y: frame.top - box.top, w: Math.max(frame.width, 1), h: Math.max(frame.height, 1) },
      };
    });
  }

  /** 창이 지금 화면 어디에 있는지. */
  function rectOf(stop) {
    const { frame } = stop, y = stop.top + frame.y - scrollY;
    // 아침 동네는 제자리에 서 있고 글이 걷히면서 드러난다
    if (stop.last) return { ...frame, y: frame.y - Math.max(0, stop.height - innerHeight) };
    if (!stop.first) return { ...frame, y };
    // 첫 화면은 조건 칸이 밀고 올라와도 남은 자리에 동네를 줄여 담는다
    const cut = clamp(HEAD - y, 0, frame.h * 0.45);
    return { ...frame, y: Math.max(y + cut, HEAD), h: frame.h - cut };
  }

  /** 창이 화면에 얼마나 보이는지(0~1). */
  function shown(stop) {
    const y = stop.top + stop.frame.y - scrollY;
    return Math.max(0, Math.min(y + stop.frame.h, innerHeight) - Math.max(y, 0)) / Math.min(stop.frame.h, innerHeight);
  }

  function at(spot) {
    const i = clamp(Math.floor(spot), 0, stops.length - 2);
    const one = (stop) => ({ name: stop.name, rect: rectOf(stop) });
    return { from: one(stops[i]), to: one(stops[i + 1]), mix: clamp(spot - i, 0, 1) };
  }

  /** 0은 첫 장면, 1은 다음 장면… 두 창이 함께 보이는 동안만 그 사이 값이 된다. */
  function spot() {
    for (let i = 0; i + 1 < stops.length; i++) {
      const next = stops[i + 1];
      if (scrollY >= next.top) continue;
      const from = shown(stops[i]), to = next.last ? 0 : shown(next);
      if (from + to > 0) return i + to / (from + to);
      return i + (scrollY > next.top - innerHeight ? 1 : 0);
    }
    return stops.length - 1;
  }

  return {
    measure, at, spot,
    /** 밝은 글이 화면을 다 덮은 뒤에만 아침으로 바꾼다. 바뀌는 순간은 보이지 않는다. */
    get day() { return stops.length && scrollY >= stops.at(-1).top + 110 ? 1 : 0; },
    /** 밝은 글이 화면을 다 가려서 동네를 그릴 까닭이 없는 때. */
    get covered() {
      const last = stops.at(-1);
      return Boolean(last) && scrollY > last.top + 130 && scrollY + innerHeight < last.top + last.frame.y - 120;
    },
  };
}
