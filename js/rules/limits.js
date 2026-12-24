// core/.../Limits.kt를 옮긴 것. 숫자를 바꿀 때는 그 파일과 함께 고친다(test/judge.test.mjs가 두 파일을 견준다).

export const LIMITS_2026 = Object.freeze({
  year: 2026,
  // 도시근로자 가구원수별 월평균소득 100%(원). 첫 칸이 1인 가구
  urban: Object.freeze([3813363, 5866270, 8168429, 8802202, 9326985, 9906263, 10485541]),
  // 기준 중위소득 100%(원)
  median: Object.freeze([2564238, 4199292, 5359036, 6494738, 7556719, 8555952, 9515150, 10474348]),
  // 여기부터는 만 원
  asset: 34500,
  youthAsset: 25100,
  studentAsset: 10800,
  car: 4542,
});

/** 표의 percent%. 1인 가구는 20, 2인 가구는 10을 더해 준다(법이 정한 가산). */
export function share(table, people, percent) {
  const size = Math.min(Math.max(people, 1), table.length);
  const bonus = size === 1 ? 20 : size === 2 ? 10 : 0;
  return Math.floor((table[size - 1] * (percent + bonus) + 50) / 100);
}
