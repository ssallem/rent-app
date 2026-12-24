// 내 조건을 넣는 칸들. 값은 이 화면의 메모리에만 있고 어디에도 적거나 보내지 않는다.
import { comma, won } from './rules/money.js';

const $ = (id) => document.getElementById(id);

const PEOPLE = [1, 2, 3, 4, 5, 6, 7].map((n) => ({ value: String(n), label: String(n), name: `${n}명` }));
/** 앱은 나이를 따로 묻지만 여기서는 나이로 갈리는 것을 함께 고른다. */
const KINDS = [
  { value: 'YOUTH', label: '청년', age: 30 },
  { value: 'STUDENT', label: '대학생', age: 22 },
  { value: 'NEWLYWED', label: '신혼부부', age: 34 },
  { value: 'ELDER', label: '고령자', age: 65 },
  { value: 'OTHER', label: '그 밖', age: 45 },
];

function radios(box, name, options, picked) {
  for (const option of options) {
    const label = document.createElement('label');
    const input = Object.assign(document.createElement('input'), { type: 'radio', name, value: option.value, defaultChecked: option.value === picked });
    if (option.name) input.setAttribute('aria-label', option.name);
    label.append(input, Object.assign(document.createElement('span'), { textContent: option.label }));
    box.append(label);
  }
}

const picked = (name) => document.querySelector(`input[name="${name}"]:checked`).value;

export function createForm(onChange) {
  radios($('people'), 'people', PEOPLE, '4');
  radios($('kind'), 'kind', KINDS, 'NEWLYWED');
  const slides = { income: (v) => `${comma(v)}만 원`, asset: won, car: won };

  function read() {
    const kind = KINDS.find((one) => one.value === picked('kind'));
    return {
      people: Number(picked('people')), kind: kind.value, age: kind.age, kindLabel: kind.label,
      income: Number($('income').value), asset: Number($('asset').value), car: Number($('car').value), house: $('house').checked,
    };
  }

  function show(me) {
    $('people-now').textContent = `${me.people}명`;
    for (const [id, say] of Object.entries(slides)) {
      const input = $(id), text = say(me[id]);
      $(`${id}-now`).textContent = text;
      input.setAttribute('aria-valuetext', text);
      input.style.setProperty('--fill', `${(me[id] / Number(input.max)) * 100}%`);
    }
    $('more-now').replaceChildren(...[me.kindLabel, `자산 ${won(me.asset)}`, `차 ${won(me.car)}`, `집 ${me.house ? '있음' : '없음'}`]
      .map((text) => Object.assign(document.createElement('span'), { textContent: text })));
  }

  const update = () => { const me = read(); show(me); onChange(me); };
  const form = document.querySelector('.me');
  form.addEventListener('input', update);
  form.addEventListener('submit', (event) => event.preventDefault());

  // 막대 위에 손가락을 대고 화면을 넘기면 값이 튄다. 브라우저가 스크롤로 받아 가면 원래 값으로 되돌린다
  let held = null;
  form.addEventListener('pointerdown', ({ target }) => { held = target.type === 'range' ? { target, value: target.value } : null; });
  form.addEventListener('pointercancel', () => {
    if (!held) return;
    held.target.value = held.value;
    held = null;
    update();
  });
  return { update };
}
