// 화면을 만드는 작은 도구들. 학생이 쓴 글은 언제나 textContent로만 넣는다(HTML로 해석하지 않는다).

export const ZONE_COLOR = {
  A: { main: '#EE8B7C', soft: '#F9D3C8', hex: 0xf7cfc3 },
  B: { main: '#E6B040', soft: '#FCE4A6', hex: 0xfbe3a4 },
  C: { main: '#4FB893', soft: '#C9ECD8', hex: 0xc6ead6 },
  D: { main: '#A88BD8', soft: '#DFD0F0', hex: 0xdccdee },
  E: { main: '#6DAEDF', soft: '#C9E0F3', hex: 0xc6ddf1 },
};

const ICONS = {
  home: '<path d="M4 11.5 12 4l8 7.5"/><path d="M6.5 10v9.5h4v-5h3v5h4V10"/>',
  mail: '<rect x="3.5" y="6" width="17" height="12" rx="2.5"/><path d="m4.5 8 7.5 5.5L19.5 8"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  lock: '<rect x="5.5" y="11" width="13" height="9" rx="2.5" fill="currentColor" stroke="none"/><path d="M8.5 11V8.5a3.5 3.5 0 0 1 7 0V11"/>',
  back: '<path d="m14.5 5-7 7 7 7"/>',
  next: '<path d="m9.5 5 7 7-7 7"/>',
  list: '<rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 9h6M9 13h6M9 17h3"/>',
  flag: '<path d="M6 21V4"/><path d="M6 5h11l-2.5 4 2.5 4H6" fill="currentColor"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor"/>',
  save: '<path d="M5 5h11l3 3v11H5z"/><path d="M8 5v5h7V5M8 19v-5h8v5"/>',
  tool: '<path d="M14.5 6.5a4 4 0 0 0-5.3 5.3L4 17l3 3 5.2-5.2a4 4 0 0 0 5.3-5.3L15 12l-3-3z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7"/>',
  user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5"/>',
  users: '<circle cx="9" cy="9" r="3"/><path d="M3.5 19c.6-3 2.8-4.5 5.5-4.5s4.9 1.500 5.5 4.5"/><circle cx="17" cy="8" r="2.4"/><path d="M16 13.600c2.600-.2 4.300 1.200 4.800 3.900"/>',
  spark: '<path d="M12 3.500l1.900 5.100 5.100 1.900-5.100 1.900L12 17.500l-1.900-5.100L5 10.500l5.100-1.900z" fill="currentColor"/><path d="M18.500 15.500v4M16.500 17.500h4"/>',
  eye: '<path d="M2.500 12s3.500-6.500 9.500-6.500 9.500 6.500 9.500 6.500-3.500 6.500-9.500 6.500S2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>',
  city: '<rect x="4" y="9" width="7" height="11"/><rect x="13" y="4" width="7" height="16"/><path d="M6.500 12.500h2M6.500 16h2M15.500 8h2M15.500 12h2M15.500 16h2"/>',
  pen: '<path d="M4 20l1-4.500L16.500 4l3.500 3.500L8.500 19z"/><path d="M14 6.500l3.500 3.500"/>',
  send: '<path d="M4 12 20 4.500 14.500 20l-3-6.500z"/><path d="m11.500 13.500 4-4"/>',
  warn: '<path d="M12 4 21 19.500H3z"/><path d="M12 10v4.500M12 17v.500"/>',
  gear: '<circle cx="12" cy="12" r="3.200"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100"/>',
  acorn: '<path d="M6 10.500c0 5 2.600 8.500 6 9.500 3.400-1 6-4.500 6-9.500z" fill="currentColor" stroke="none"/><path d="M4.500 10.500c0-3.300 3.300-5.500 7.500-5.500s7.500 2.200 7.500 5.500z" fill="#b98352" stroke="none"/><path d="M12 5V3" stroke="#8a6238"/>',
  robot: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 8V4.500M9 13v1.500M15 13v1.500"/><circle cx="12" cy="3.800" r="1" fill="currentColor"/>',
  compare: '<rect x="3.500" y="5" width="7" height="14" rx="1.500"/><rect x="13.500" y="5" width="7" height="14" rx="1.500"/>',
  reset: '<path d="M5.500 12a6.500 6.500 0 1 0 2.200-4.900"/><path d="M5 4.500V8.500h4"/>',
};

export function icon(name, size = 20, strokeWidth = 2.2) {
  const span = document.createElement('span');
  span.style.display = 'contents';
  span.innerHTML = `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
  return span.firstChild;
}

/** h('div', { class: 'card', onclick }, '글', 자식…) */
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  add(el, kids);
  return el;
}

export function add(el, kids) {
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

export function toast(message, kind = '') {
  const box = document.getElementById('toasts');
  const t = h('div', { class: `toast ${kind}` }, message);
  box.append(t);
  setTimeout(() => { t.style.transition = 'opacity .3s'; t.style.opacity = '0'; }, kind === 'bad' ? 4200 : 2600);
  setTimeout(() => t.remove(), kind === 'bad' ? 4600 : 3000);
}

/** 가운데 뜨는 창. { close } 를 돌려준다. */
export function modal({ title, body, footer, size = '', tabs, onClose, lead }) {
  const layer = document.getElementById('layer');
  const veil = h('div', { class: 'veil' });
  const mbody = h('div', { class: 'mbody' });
  const head = h('header', null, lead || null, h('h2', null, title || ''), h('button', { class: 'xbtn', 'aria-label': '닫기', onclick: () => close() }, icon('x')));
  const box = h('div', { class: `card modal ${size}`, role: 'dialog', 'aria-modal': 'true' }, head, tabs || null, mbody, footer ? h('footer', null, footer) : null);
  add(mbody, [body]);
  veil.append(box);
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  function close() {
    document.removeEventListener('keydown', onKey);
    veil.remove();
    if (onClose) onClose();
  }
  veil.addEventListener('mousedown', (e) => { if (e.target === veil) close(); });
  document.addEventListener('keydown', onKey);
  layer.append(veil);
  return { close, body: mbody, box, head };
}

export function confirmBox(message, { ok = '확인', cancel = '취소', danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); m.close(); } };
    const m = modal({
      title: '확인해 주세요', size: 'narrow',
      body: h('p', { style: { fontSize: '16px', whiteSpace: 'pre-line' } }, message),
      footer: [h('button', { class: 'btn', onclick: () => finish(false) }, cancel), h('button', { class: `btn ${danger ? 'coral' : 'teal'}`, onclick: () => finish(true) }, ok)],
      onClose: () => { if (!done) { done = true; resolve(false); } },
    });
  });
}

export function field(label, control, hint) {
  return h('div', { class: 'field' }, label ? h('label', null, label) : null, control, hint ? h('span', { class: 'hint' }, hint) : null);
}

export function input(value, props = {}) {
  return h('input', { class: 'inp', type: 'text', value: value ?? '', ...props });
}

export function textarea(value, props = {}) {
  return h('textarea', { class: 'inp', rows: 2, ...props }, value ?? '');
}

export function select(value, options, props = {}) {
  const el = h('select', { class: 'inp', ...props });
  for (const o of options) {
    const [val, text] = Array.isArray(o) ? o : [o, o];
    el.append(h('option', { value: val, selected: String(val) === String(value) }, text));
  }
  return el;
}

export function toggle(checked, onchange, disabled = false) {
  return h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked, disabled, onchange: (e) => onchange(e.target.checked) }), h('i'));
}

export function acorn(n, suffix = '') {
  return h('span', { class: 'acorn' }, icon('acorn', 16, 2), `${n}${suffix}`);
}

/** 버튼을 누른 동안 돌아가는 표시를 보여 주고, 끝나면 되돌린다 */
export async function busy(button, fn) {
  if (button.disabled) return;
  const keep = [...button.childNodes];
  button.disabled = true;
  clear(button).append(h('span', { class: `spin ${button.classList.contains('coral') || button.classList.contains('teal') || button.classList.contains('blue') ? '' : 'dark'}` }), ' 잠시만요');
  try {
    return await fn();
  } catch (e) {
    toast(e.message || '문제가 생겼어요.', 'bad');
  } finally {
    button.disabled = false;
    clear(button).append(...keep);
  }
}

/** 화면에 적을 마을 이름. 아직 이름이 없으면(만드는 중이거나 검토 전) 그 사정을 적는다. */
export function villageName(v) {
  const n = String((v && v.name) || '').trim();
  if (n) return n;
  return v && v.status && v.status !== 'approved' ? '준비 중인 마을' : '이름 없는 마을';
}

/** 색 배지에 넣는 한 글자: 마을 이름의 첫 글자 */
export function villageMark(v) {
  const n = String((v && v.name) || '').trim();
  return n ? [...n][0] : '?';
}

/** 받침에 따라 조사를 고른다: josa('나루마을', '을', '를') → '나루마을을' */
export function josa(word, withBatchim, without) {
  const w = String(word || '').trim();
  const code = w.charCodeAt(w.length - 1);
  if (!(code >= 0xac00 && code <= 0xd7a3)) return `${w}${withBatchim}(${without})`;
  return w + ((code - 0xac00) % 28 ? withBatchim : without);
}

export const DECISION = { accept: '수용', partial: '일부 수용 (조정)', reject: '거부' };

/** 교사가 그 마을에서 지금 할 일 (서버의 teacherTodo와 짝) */
export const TODO_TEXT = { review: '검토를 기다려요', confirm: '문제 확인을 요청했어요', letter: '시청 편지를 쓸 차례예요', fallback: '대체 편지를 확인해 주세요' };

export function when(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
