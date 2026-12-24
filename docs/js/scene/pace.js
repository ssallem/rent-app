/**
 * 느린 기기에서는 그림을 조금 성기게 그려 부드러움을 지킨다.
 * 성기게 해도 빨라지지 않으면 화면이 원래 느린 것이므로 되돌리고 그만둔다.
 */
export function createPace(first, apply) {
  let ratio = first, gaps = [], tried = null, done = false;
  const set = (next) => { ratio = next; apply(ratio); };
  return {
    get ratio() { return ratio; },
    /** 앞 장과의 사이(ms)를 알려 준다. */
    watch(gap) {
      if (done || gap > 200) return;
      gaps.push(gap);
      if (gaps.length < 40) return;
      const middle = gaps.sort((a, b) => a - b)[20];
      gaps = [];
      if (tried && middle > tried.middle * 0.85) { done = true; set(tried.ratio); return; }
      tried = null;
      if (middle < 21 || ratio <= 1) return;
      tried = { middle, ratio };
      set(Math.max(1, ratio - 0.4));
    },
  };
}
