// core/.../Money.kt를 옮긴 것.

/** 4542 → "4,542" */
export const comma = (number) => String(number).replace(/\B(?=(\d{3})+$)/g, ',');

/** 만 원 단위 돈을 읽기 쉬운 말로. 12000 → "1억 2,000만 원" */
export function won(man) {
  if (man <= 0) return '없음';
  const eok = Math.floor(man / 10000);
  const rest = man % 10000;
  return [eok > 0 && `${eok}억`, rest > 0 && `${comma(rest)}만`].filter(Boolean).join(' ') + ' 원';
}
