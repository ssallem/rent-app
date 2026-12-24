// 고른 집의 공고: 내 값과 기준을 나란히 놓는다.
import { LABEL } from './rules/judge.js';

const $ = (id) => document.getElementById(id);
const make = (tag, className, text) => Object.assign(document.createElement(tag), { className: className ?? '', textContent: text ?? '' });

/** 막대의 오른쪽 끝은 기준의 1.6배. 그보다 큰 값은 끝까지 채운다. */
function gauge({ value, max }) {
  const bar = make('div', 'gauge');
  const full = max * 1.6 || 1;
  const part = (from, to) => {
    const i = make('i');
    i.style.left = `${from * 100}%`;
    i.style.width = `${Math.max(0, to - from) * 100}%`;
    return i;
  };
  const mine = Math.min(1, value / full), limit = max / full;
  const mark = make('u');
  mark.style.left = `${limit * 100}%`;
  bar.setAttribute('aria-hidden', 'true');
  bar.append(part(0, Math.min(mine, limit)), part(limit, mine), mark);
  return bar;
}

function row(check) {
  const line = make('div');
  const mine = make('dd', 'mine', check.mine);
  mine.prepend(make('span', 'unseen', '내 값 '));
  const limit = make('dd', 'limit', check.limit);
  limit.prepend(make('span', 'unseen', '기준 '));
  line.append(make('dt', '', check.name), mine, limit);
  if (check.max > 0) line.append(gauge(check));
  return line;
}

export function showNotice(notice, judged) {
  $('notice-type').textContent = notice.type;
  $('notice-name').textContent = notice.name;
  $('notice-verdict').dataset.lit = judged.verdict;
  $('notice-verdict').querySelector('b').textContent = LABEL[judged.verdict];
  $('notice-why').textContent = judged.why;
  $('notice-checks').replaceChildren(...judged.checks.map(row));
  $('notice-checks').hidden = judged.checks.length === 0;
}
