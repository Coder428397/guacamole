// 편지 카드. 레퍼런스 구성: 왼쪽 위 인사, 소제목 없는 본문, 오른쪽 아래 서명.
import { h, icon } from './dom.js';

const TONE = { first: 'done', resident: 'new', mayor: 'mayor' };

function stamp() {
  return h('div', { class: 'letter-stamp', 'aria-hidden': 'true' }, h('span', { class: 'stamp-mark' }, icon('home')), 'SDG 11');
}

export function letterCard(letter, { onReport, small = false, showFrom = true, extra = null } = {}) {
  if (!letter) return null;
  const wrap = h('article', { class: 'letter-wrap', 'aria-label': letter.from || '편지' });
  if (showFrom && letter.from) wrap.append(h('span', { class: ['badge', 'letter-from', TONE[letter.kind] ?? ''], text: letter.from }));
  if (letter.pending) {
    wrap.append(h('div', { class: ['letter', 'pending', letter.kind, small && 'small'] }, stamp(), h('p', { class: 'letter-body', text: letter.message || '편지를 준비하고 있어요.' })));
    return wrap;
  }
  wrap.append(
    h(
      'div',
      { class: ['letter', letter.kind, small && 'small'] },
      stamp(),
      h('p', { class: 'letter-greeting', text: letter.greeting ?? '' }),
      h('p', { class: 'letter-body', text: letter.body ?? '' }),
      h('p', { class: 'letter-sign', text: letter.signature ?? '' }),
    ),
  );
  if (extra) wrap.append(extra);
  if (onReport) {
    wrap.append(
      h('div', { class: 'row end' }, h('button', { class: 'btn small danger', type: 'button', onclick: onReport }, icon('flag'), '이상한 편지 신고')),
    );
  }
  return wrap;
}
