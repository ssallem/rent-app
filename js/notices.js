// 지어낸 예시 공고. 집 하나가 공고 하나다. row는 언덕의 몇째 단인지, x는 좌우 자리, floors는 1층 위에 얹는 층수.
export const NOTICES = Object.freeze([
  { type: '국민임대', name: '솔바람 국민임대', row: 0, x: -4.7, size: 1, floors: 0, turn: 0.1 },
  { type: '통합공공임대', name: '느티길 통합공공임대', row: 0, x: -0.3, size: 1.14, floors: 0, turn: -0.06 },
  { type: '행복주택', name: '징검돌 행복주택', row: 0, x: 4.3, size: 1.02, floors: 0, turn: -0.12 },
  { type: '통합공공임대', name: '보름골 통합공공임대', row: 1, x: -2.6, size: 1.02, floors: 1, turn: 0.12 },
  { type: '국민임대', name: '돌담길 국민임대', row: 1, x: 2.1, size: 1.05, floors: 0, turn: -0.08 },
  { type: '행복주택', name: '물안골 행복주택', row: 2, x: -4.9, size: 1, floors: 1, turn: 0.14 },
  { type: '영구임대', name: '이슬터 영구임대', row: 2, x: -0.35, size: 1.08, floors: 1, turn: 0.02 },
  { type: '통합공공임대', name: '노을재 통합공공임대', row: 2, x: 4.3, size: 1.04, floors: 1, turn: -0.14 },
  { type: '국민임대', name: '구름재 국민임대', row: 3, x: -2.5, size: 1.04, floors: 2, turn: 0.08 },
  { type: '통합공공임대', name: '첫눈골 통합공공임대', row: 3, x: 2.2, size: 1, floors: 2, turn: -0.1 },
]);

/** 알림 장면에서 빈터에 새로 생기는 집. 유형은 그때 조건에 맞는 것으로 정한다. */
export const NEWCOMER = Object.freeze({ name: '새솔터', row: 1, x: 6.5, size: 1, floors: 0, turn: -0.2 });
export const NEWCOMER_TYPES = Object.freeze(['통합공공임대', '국민임대', '행복주택']);
