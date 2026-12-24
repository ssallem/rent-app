// core/.../Judge.kt와 Me.kt를 그대로 옮긴 것. 규칙이나 글을 여기서 따로 고치지 않는다.
// 예시 공고에 없는 신혼희망타운과, 공고 이름을 보는 규칙(완화, 고령자 전용)은 옮기지 않았다.
import { share } from './limits.js';
import { comma, won } from './money.js';

export const LABEL = Object.freeze({ OK: '기준에 맞아요', HOLD: '확인이 필요해요', NO: '안 돼요' });

const NEAR_PERCENT = 95;
const YOUTH_UNTIL = 39;
const ELDER_FROM = 65;

const BOTH_WORK = '맞벌이면 넣을 수 있어요';
const NO_HOUSE = '집이 없는 세대만 넣을 수 있어요';
const MINE_ONLY = '가족과 함께 살면 내 것만 보기도 해요. 공고문에서 확인해요';
const STUDENT = '대학생은 부모님 소득까지 더해서 봐요. 공고문에서 확인해요';

/** 공고가 따로 뽑는 계층. kind는 YOUTH, STUDENT, NEWLYWED, OTHER 가운데 하나다. */
export function groupOf(me) {
  if (me.age >= ELDER_FROM) return 'ELDER';
  if (me.kind === 'YOUTH' && me.age <= YOUTH_UNTIL) return 'YOUTH';
  if (me.kind === 'STUDENT' || me.kind === 'NEWLYWED') return me.kind;
  return null;
}

function planOf(type, me, limits) {
  const { urban, median, asset, youthAsset, studentAsset, car } = limits;
  const group = groupOf(me);
  const mineOnly = me.people > 1;
  if (type.includes('국민임대')) {
    return { table: urban, percent: 70, asset, car, soft: 100, softWhy: '전용 60㎡가 넘는 집만 넣을 수 있어요' };
  }
  if (type.includes('행복주택')) {
    if (group === 'YOUTH') return { table: urban, percent: 100, asset: youthAsset, car, mineOnly };
    if (group === 'STUDENT') return { table: urban, percent: null, asset: studentAsset, car: 0, mineOnly, ask: STUDENT };
    if (group === 'NEWLYWED') return { table: urban, percent: 100, asset, car, soft: 120, softWhy: BOTH_WORK };
    if (group === 'ELDER') return { table: urban, percent: 100, asset, car };
    return null;
  }
  if (type.includes('통합공공임대')) {
    const plan = { table: median, percent: 150, asset, car };
    return group === 'NEWLYWED' ? { ...plan, soft: 180, softWhy: BOTH_WORK } : plan;
  }
  return null;
}

/** 숫자로 가릴 수 없는 유형. 틀리게 "안 돼요"라고 하느니 확인하라고 한다. */
function unplanned(type, me) {
  const say = (verdict, why) => ({ verdict, why, checks: [] });
  const forever = type.includes('영구임대');
  const happy = type.includes('행복주택');
  if (me.house && (forever || happy)) return say('NO', NO_HOUSE);
  if (forever) return say('HOLD', '수급자·한부모 같은 자격으로 뽑아요. 주민센터에서 확인해요');
  if (happy) return say('HOLD', '청년·신혼부부·고령자 같은 정해진 계층만 뽑아요. 공고문에서 확인해요');
  return say('HOLD', '이 유형은 아직 숫자로 가리지 못해요. 공고문에서 확인해요');
}

function mark(value, max, hard = max) {
  if (value > hard) return 'NO';
  return value > max || value * 100 > max * NEAR_PERCENT ? 'HOLD' : 'OK';
}

/** 화면의 막대를 그리려고 견준 숫자(value, max)도 함께 넘긴다. Kotlin 쪽에는 없는 칸이다. */
function incomeCheck(plan, me) {
  const value = me.income * 10000;
  const max = share(plan.table, me.people, plan.percent);
  const hard = plan.soft ? share(plan.table, me.people, plan.soft) : max;
  const check = {
    name: '월 소득', mine: `${comma(me.income)}만 원`, limit: `${comma(Math.floor(max / 10000))}만 원 이하`,
    mark: mark(value, max, hard), value, max,
  };
  return { check, soft: value > max && value <= hard };
}

const subject = (check) => (check.name === '자동차' ? '자동차 값이' : `${check.name}이`);

/** 공고 유형 하나를 한 사람의 조건과 맞대어 판정과 까닭을 돌려준다. */
export function judge(type, me, limits) {
  const plan = planOf(type, me, limits);
  if (!plan) return unplanned(type, me);
  const income = plan.percent === null ? null : incomeCheck(plan, me);
  const all = [
    ...(income ? [income.check] : []),
    { name: '총자산', mine: won(me.asset), limit: `${won(plan.asset)} 이하`, mark: mark(me.asset, plan.asset), value: me.asset, max: plan.asset },
    { name: '자동차', mine: won(me.car), limit: plan.car === 0 ? '없어야 함' : `${won(plan.car)} 이하`, mark: mark(me.car, plan.car), value: me.car, max: plan.car },
    { name: '집', mine: me.house ? '있어요' : '없어요', limit: plan.mineOnly ? '내 이름의 집이 없을 것' : '집이 없는 세대', mark: me.house ? 'NO' : 'OK' },
  ];
  const over = all.find((check) => check.mark === 'NO');
  if (over && plan.mineOnly) {
    return { verdict: 'HOLD', why: MINE_ONLY, checks: all.map((check) => (check.mark === 'NO' ? { ...check, mark: 'HOLD' } : check)) };
  }
  const near = all.find((check) => check.mark === 'HOLD');
  const say = (verdict, why) => ({ verdict, why, checks: all });
  if (me.house) return say('NO', NO_HOUSE);
  if (over && plan.car === 0 && over.name === '자동차') return say('NO', '자동차가 없어야 해요');
  if (over) return say('NO', `${subject(over)} 기준을 넘어요`);
  if (income?.soft) return say('HOLD', plan.softWhy);
  if (near) return say('HOLD', `${subject(near)} 기준에 가까워요. 실제 조사 금액에 따라 갈려요`);
  if (plan.ask) return say('HOLD', plan.ask);
  return say('OK', '소득, 자산, 자동차, 집 모두 기준 안이에요');
}
