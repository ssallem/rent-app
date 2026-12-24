import { createForm } from './form.js';
import { showNotice } from './notice.js';
import { NEWCOMER, NEWCOMER_TYPES, NOTICES } from './notices.js';
import { judge, LABEL } from './rules/judge.js';
import { LIMITS_2026 } from './rules/limits.js';
import { createScroll } from './scroll.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const demo = document.querySelector('.demo');
const LIGHT = { OK: 1, HOLD: 0.5, NO: 0 };
const still = matchMedia('(prefers-reduced-motion: reduce)');

let me = null, results = [], picked = null, stage = null, newcomer = null, sayLater = 0;

const scroll = createScroll(['village', 'arrive', 'above', 'morning']);

// ── 결과 ─────────────────────────────────────
function answer(next) {
  me = next;
  results = NOTICES.map((notice) => judge(notice.type, me, LIMITS_2026));
  const type = NEWCOMER_TYPES.find((one) => judge(one, me, LIMITS_2026).verdict === 'OK');
  newcomer = type ? `${NEWCOMER.name} ${type}` : null;

  const count = (verdict) => results.filter((one) => one.verdict === verdict).length;
  const fit = count('OK');
  $('result').replaceChildren(`예시 공고 ${NOTICES.length}건 중 `, Object.assign(document.createElement('b'), { textContent: `${fit}건` }), '이 기준에 맞아요');
  for (const item of document.querySelectorAll('.key li')) item.querySelector('b').textContent = count(item.dataset.lit);
  $('visit').textContent = fit ? '맞는 집 보기' : count('HOLD') ? '확인할 집 보기' : '왜 안 되는지 보기';
  results.forEach((one, i) => {
    doors[i].querySelector('i').textContent = LABEL[one.verdict];
    houses[i].dataset.lit = one.verdict;
  });
  showBell();
  if (picked !== null) showNotice(NOTICES[picked], results[picked]);
  stage?.setLights(lights());

  clearTimeout(sayLater); // 미는 동안에는 말하지 않고 멈추면 한 번 말한다
  sayLater = setTimeout(() => { $('say').textContent = `예시 공고 ${NOTICES.length}건 중 ${fit}건이 기준에 맞아요. ${count('HOLD')}건은 확인이 필요해요.`; }, 600);
}

const lights = () => [...results.map((one) => LIGHT[one.verdict]), newcomer ? 1 : 0];

function showBell() {
  document.querySelector('.bell ol').hidden = !newcomer;
  document.querySelector('.quiet').hidden = Boolean(newcomer);
  if (newcomer) $('bell-name').textContent = $('bell-late').textContent = newcomer;
}

// ── 집 고르기 ────────────────────────────────
const houses = [...document.querySelectorAll('.flat-village use')];
const doors = NOTICES.map((notice, i) => {
  const item = document.createElement('li'), button = document.createElement('button'), tag = document.createElement('span');
  button.type = 'button';
  tag.append(Object.assign(document.createElement('b'), { textContent: notice.name }), document.createElement('i'));
  button.append(tag);
  button.addEventListener('click', () => pick(i));
  item.append(button);
  $('doors').append(item);
  return item;
});

/** 불이 밝은 집부터 차례로 돈다. */
function order() {
  return NOTICES.map((_, i) => i).sort((a, b) => LIGHT[results[b].verdict] - LIGHT[results[a].verdict] || a - b);
}

function pick(index) {
  const before = picked;
  picked = index;
  demo.dataset.view = index === null ? 'village' : 'home';
  $('notice').hidden = index === null;
  if (index !== null) {
    showNotice(NOTICES[index], results[index]);
    $('notice-name').focus({ preventScroll: true });
    if (scrollY > demo.offsetTop + 8) scrollTo({ top: demo.offsetTop, behavior: still.matches ? 'auto' : 'smooth' });
  } else if (before !== null) {
    doors[before].firstChild.focus({ preventScroll: true });
  }
  scroll.measure();
  if (stage) stage.look(index); else placeDoors();
}

$('visit').addEventListener('click', () => pick(order()[0]));
$('next').addEventListener('click', () => { const line = order(); pick(line[(line.indexOf(picked) + 1) % line.length]); });
$('back').addEventListener('click', () => pick(null));
addEventListener('keydown', (event) => { if (event.key === 'Escape' && picked !== null) pick(null); });

// ── 화면과 맞추기 ─────────────────────────────
/** 보이지 않는 단추를 집 위로 옮긴다. 손가락으로 누를 수 있게 44px보다 작게 하지 않는다. */
function placeDoors() {
  if (picked !== null) return;
  doors.forEach((item, i) => {
    let spot;
    if (stage) spot = stage.whereIs(i);
    else { const box = houses[i].getBoundingClientRect(); spot = { x: box.left + box.width / 2, y: box.top + box.height / 2, w: box.width, h: box.height }; }
    const w = Math.max(44, spot.w), h = Math.max(44, spot.h);
    item.style.width = `${w}px`;
    item.style.height = `${h}px`;
    item.style.transform = `translate(${spot.x - w / 2}px,${spot.y - h / 2}px)`;
  });
}

function onScroll() {
  const spot = scroll.spot();
  demo.classList.toggle('passed', spot > 0.25);
  const arrived = spot > 0.6 && spot < 1.6;
  $('bell').classList.toggle('on', spot > 0.6);
  if (stage) { stage.raise(arrived || (spot >= 1.6 && spot < 3) || scroll.day ? 1 : 0); stage.wake(); } else placeDoors();
}

function onLayout() {
  scroll.measure();
  stage?.resize();
  stage?.reframe();
  onScroll();
}

function canDraw() {
  try { return Boolean(document.createElement('canvas').getContext('webgl2')); } catch { return false; }
}

async function start() {
  document.querySelector('.flat-village').setAttribute('aria-hidden', 'true'); // 집 단추가 같은 내용을 말로 알려 준다
  createForm(answer).update();
  onLayout();
  new ResizeObserver(onLayout).observe(document.body);
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onLayout);
  const flat = () => { stage = null; root.classList.remove('gl'); root.classList.add('flat'); onLayout(); };
  if (!canDraw()) return flat();
  try {
    const { createStage } = await import('./scene/stage.js');
    const canvas = $('stage');
    stage = createStage({ canvas, place: scroll, still: still.matches, onDraw: placeDoors });
    canvas.addEventListener('webglcontextlost', flat);
    onLayout();
    stage.setLights(lights(), { wait: 500, step: 170 });
    root.classList.add('gl');
    document.addEventListener('visibilitychange', () => stage?.pause(document.hidden));
    if (matchMedia('(hover: hover)').matches && !still.matches) {
      addEventListener('pointermove', (event) => stage?.lean((event.clientX / innerWidth) * 2 - 1, (event.clientY / innerHeight) * 2 - 1), { passive: true });
    }
    canvas.stage = stage; // 검사할 때 들여다보는 구멍
  } catch (error) {
    console.warn('3D를 켜지 못해 그림으로 보여 줘요.', error);
    flat();
  }
}

start();
