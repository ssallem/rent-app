// LH 공고를 받아 앱이 읽는 파일(notices.json)로 바꾼다. 두 시간마다 GitHub Actions가 돌린다(workflow.yml).
// 인증키는 공공데이터포털(data.go.kr)의 "한국토지주택공사_분양임대공고문 조회 서비스"에서 받는다. 앱에는 넣지 않는다.
//   LH_SERVICE_KEY=... node fetch.mjs out/notices.json   파일 만들기
//   LH_SERVICE_KEY=... node fetch.mjs --probe            받은 그대로 보기(칸 이름이 바뀌었을 때)
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ENDPOINT = process.env.LH_ENDPOINT || 'https://apis.data.go.kr/B552555/lhLeaseNoticeInfo1/lhLeaseNoticeInfo1';
const LH_SITE = 'https://apply.lh.or.kr/';
/** 06 임대주택, 13 주거복지(매입임대·전세임대), 39 신혼희망타운(행복주택이 섞여 있다) */
const KINDS = ['06', '13', '39'];
/** 임대로 사는 집이 아닌 것. 06에는 어린이집 운영자 모집이, 39에는 분양이 섞여 온다. */
const NOT_RENT = /어린이집|분양/;
/** 상시모집은 거의 한 해 전에 올라온 것도 아직 받고 있다. */
const PAGE_SIZE = 200, MAX_PAGES = 20, LOOK_BACK_DAYS = 365, TRIES = 3, KEEP_HOURS = 36;
/** 마감일을 모를 때 상태 글로 거른다. 문서에는 접수마감만 있지만 비슷한 말이 와도 끝난 공고로 본다. */
const CLOSED = /마감|취소|종료/;
const REGIONS = [
  ['서울', '서울'], ['경기', '경기'], ['인천', '인천'], ['부산', '부산'], ['대구', '대구'], ['광주', '전남광주'], ['대전', '대전'], ['울산', '울산'], ['세종', '세종'],
  ['강원', '강원'], ['충청북', '충북'], ['충북', '충북'], ['충청남', '충남'], ['충남', '충남'], ['전라북', '전북'], ['전북', '전북'], ['전라남', '전남광주'], ['전남', '전남광주'],
  ['경상북', '경북'], ['경북', '경북'], ['경상남', '경남'], ['경남', '경남'], ['제주', '제주'],
];
/** "대구광역시 외"가 뜻하는 나머지 한 곳. 한 해 치 공고 이름을 보고 정했다. 여기 없는 "외"는 전국 공고였다. */
const BESIDE = { 대구: '경북', 대전: '충남', 인천: '경기', 부산: '울산' };
const FIXED = /^(\s*\[정정공고\]\s*)+/;

/** "2026.12.30"이나 "20261230" → "2026-12-30". 날짜가 아니면 빈 글. */
export function isoDate(text) {
  const hit = /^(\d{4})[.\-/]?(\d{2})[.\-/]?(\d{2})$/.exec(String(text ?? '').trim());
  if (!hit) return '';
  const [, y, m, d] = hit, date = new Date(Date.UTC(+y, +m - 1, +d));
  return date.getUTCMonth() === +m - 1 && date.getUTCDate() === +d ? `${y}-${m}-${d}` : '';
}

/** "경기도" → "경기", "대구광역시 외" → "대구·경북". 어디인지 정할 수 없으면 "전국". */
export function region(name) {
  const text = String(name ?? '').trim();
  const one = REGIONS.find(([starts]) => text.startsWith(starts))?.[1] ?? '전국';
  if (!text.endsWith(' 외')) return one;
  return BESIDE[one] ? `${one}·${BESIDE[one]}` : '전국';
}

/** 받은 글 어디에 있든 공고 줄(dsList)을 모두 찾는다. LH는 [{dsSch}, {dsList, resHeader}] 꼴로 준다. */
export function rows(raw) {
  if (Array.isArray(raw)) return raw.flatMap(rows);
  if (!raw || typeof raw !== 'object') return [];
  return Object.entries(raw).flatMap(([key, value]) => (key === 'dsList' && Array.isArray(value) ? value : rows(value)));
}

const idOf = (row) => String(row.PAN_ID ?? /PAN_ID:(\w+)/.exec(String(row.DTL_URL ?? ''))?.[1] ?? '').trim();
const plainName = (row) => String(row.PAN_NM ?? '').replace(FIXED, '').replace(/\([^)]*\)|\s/g, '');

/**
 * 공고를 정정하면 LH는 새 번호로 다시 올리고, 옛 것은 '정정공고중'으로 남겨 둔다.
 * 새 내용에 옛 번호를 붙여 하나로 합친다. 그래야 같은 공고가 두 번 보이지 않고, 옛 공고에 걸어 둔 마감 알림도 이어진다.
 */
export function merge(all) {
  const old = new Set(all.filter((row) => row.PAN_SS === '정정공고중'));
  const gone = new Set();
  const merged = all.map((row) => {
    if (old.has(row) || !FIXED.test(String(row.PAN_NM ?? ''))) return row;
    const near = [...old].filter((one) => !gone.has(one) && one.AIS_TP_CD_NM === row.AIS_TP_CD_NM && one.CNP_CD_NM === row.CNP_CD_NM);
    const sameName = near.filter((one) => plainName(one) === plainName(row));
    const sameDay = near.filter((one) => one.CLSG_DT === row.CLSG_DT);
    const before = sameName.length ? sameName : sameDay.length === 1 ? sameDay : [];
    before.forEach((one) => gone.add(one));
    return before.length ? { ...row, PAN_ID: before.map(idOf).sort()[0] } : row;
  });
  return merged.filter((row) => !gone.has(row));
}

/** LH가 준 줄 하나 → 앱의 공고 하나. 쓸 수 없는 줄은 null. */
export function notice(row, today) {
  const url = String(row.DTL_URL ?? ''), id = idOf(row);
  const name = String(row.PAN_NM ?? '').replace(/\s+/g, ' ').trim().replace(FIXED, '[정정] ');
  const type = String(row.AIS_TP_CD_NM ?? '').trim();
  const closes = isoDate(row.CLSG_DT);
  if (!id || !name || NOT_RENT.test(type)) return null;
  if (closes && closes < today) return null;
  if (CLOSED.test(String(row.PAN_SS ?? '')) && closes !== today) return null;
  return { id, type, name, region: region(row.CNP_CD_NM), closes, url: url.startsWith(LH_SITE) ? url : LH_SITE };
}

/** 받은 글 여러 장 → 앱이 읽는 파일. 같은 공고는 하나만, 마감이 가까운 순서로. */
export function build(pages, limits, today, updated) {
  const all = new Map();
  for (const row of merge(pages.flatMap(rows))) { const one = notice(row, today); if (one && !all.has(one.id)) all.set(one.id, one); }
  const notices = [...all.values()].sort((a, b) => (a.closes || '9').localeCompare(b.closes || '9') || a.id.localeCompare(b.id));
  return { updated, limits, notices };
}

/** 포털은 같은 열쇠를 두 가지로 준다. %가 든 것(Encoding)을 그대로 쓰면 두 번 바뀌어 거절당한다. */
export const plainKey = (key) => (key.includes('%') ? decodeURIComponent(key.trim()) : key.trim());

const digits = (date) => date.toISOString().slice(0, 10).replaceAll('-', '');
const plusDays = (date, days) => new Date(date.getTime() + days * 86_400_000);

/** 설명서에는 PAN_NT_ST_DT와 CLSG_DT라고 적혀 있지만 LH는 그 둘을 무시하고 두 달 치만 준다. 아래 이름을 알아듣는다(2026-12-25에 확인). */
export const question = (key, kind, number, now) => new URLSearchParams({
  serviceKey: key, PG_SZ: String(PAGE_SIZE), PAGE: String(number), UPP_AIS_TP_CD: kind,
  PAN_ST_DT: digits(plusDays(now, -LOOK_BACK_DAYS)), PAN_ED_DT: digits(now),
});

/**
 * 지금 있는 파일로 버텨도 되는가. GitHub의 컴퓨터 가운데 LH에 접속이 안 되는 것이 많다(2026-12-25에 세 번 가운데 두 번).
 * 한 번 안 되면 그 컴퓨터에서는 계속 안 되므로, 자주 돌리고 다음 번에 맡긴다. 오래되면 실패로 끝내 메일이 오게 한다.
 */
export function canKeep(text, now) {
  try { return now - new Date(JSON.parse(text).updated) < KEEP_HOURS * 3_600_000; } catch { return false; }
}

/** LH가 잠깐 멈추는 일이 있어 몇 번 더 물어본다. */
async function page(key, kind, number, now) {
  for (let left = TRIES - 1; ; left -= 1) {
    try { return await ask(question(key, kind, number, now)); } catch (error) {
      if (left === 0) throw error;
      console.log(`다시 물어봅니다(${kind}, ${left}번 남음): ${error.message} ${error.cause?.code ?? ''}`);
      await new Promise((done) => setTimeout(done, 5_000));
    }
  }
}

async function ask(query) {
  const answer = await fetch(`${ENDPOINT}?${query}`, { signal: AbortSignal.timeout(30_000) });
  const text = await answer.text();
  if (!answer.ok) throw new Error(`LH가 ${answer.status}로 답했습니다: ${text.slice(0, 200)}`);
  try { return JSON.parse(text); } catch { throw new Error(`LH의 답이 JSON이 아닙니다: ${text.slice(0, 200)}`); }
}

async function download(key, now) {
  const pages = [];
  for (const kind of KINDS) {
    for (let number = 1; number <= MAX_PAGES; number += 1) {
      const one = await page(key, kind, number, now);
      pages.push(one);
      if (rows(one).length < PAGE_SIZE) break;
    }
  }
  return pages;
}

async function main([target]) {
  const key = plainKey(process.env.LH_SERVICE_KEY ?? '');
  if (!key) throw new Error('LH_SERVICE_KEY가 없습니다');
  const now = new Date(), korea = plusDays(now, 9 / 24); // 한국 시간의 오늘
  if (target === '--probe') {
    const one = await page(key, KINDS[0], 1, korea);
    return console.log(JSON.stringify(one, null, 1).slice(0, 3000), `\n공고 줄: ${rows(one).length}개, 칸: ${Object.keys(rows(one)[0] ?? {}).join(' ')}`);
  }
  const here = dirname(fileURLToPath(import.meta.url));
  const limits = JSON.parse(readFileSync(`${here}/limits.json`, 'utf8'));
  let pages;
  try { pages = await download(key, korea); } catch (error) {
    if (!existsSync(target) || !canKeep(readFileSync(target, 'utf8'), now)) throw error;
    return console.log(`이번에는 받지 못했습니다. 있던 공고를 그대로 둡니다: ${error.message} ${error.cause?.code ?? ''}`);
  }
  const feed = build(pages, limits, korea.toISOString().slice(0, 10), now.toISOString());
  // 하나도 못 받았으면 어제 파일을 그대로 둔다. 빈 파일이 나가면 모든 사용자의 목록이 비어 버린다.
  if (feed.notices.length === 0) throw new Error('공고를 하나도 받지 못했습니다. 파일을 바꾸지 않습니다');
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, JSON.stringify(feed));
  console.log(`공고 ${feed.notices.length}건을 ${target}에 썼습니다`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).catch((error) => { console.error(error.message, error.cause?.code ?? ''); process.exit(1); });
