// 화면 공통 도구. CSP 때문에 innerHTML과 style 속성 대신 DOM API와 CSSOM만 쓴다.
const PROPS = new Set(['value', 'checked', 'disabled', 'hidden', 'selected', 'readOnly', 'required', 'multiple', 'maxLength', 'rows', 'tabIndex', 'open']);

export function append(el, kids) {
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false || kid === true) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || (v === false && !PROPS.has(k))) continue;
    if (k === 'class') el.className = Array.isArray(v) ? v.filter(Boolean).join(' ') : v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (PROPS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  return append(el, kids);
}

export function $(sel, root = document) {
  return root.querySelector(sel);
}

// 24×24 선 아이콘. 'c:x,y,r'은 원, 'r:x,y,w,h,rx'는 사각형, 나머지는 path.
const ICONS = {
  home: ['M3 11 12 3l9 8', 'M5 9.5V21h14V9.5', 'M10 21v-6h4v6'],
  mail: ['r:3,5,18,14,2', 'M3.5 6.5 12 13l8.5-6.5'],
  check: ['M5 12.5 10 17.5 19 7'],
  lock: ['r:5,11,14,10,2', 'M8 11V8a4 4 0 0 1 8 0v3'],
  clipboard: ['r:5,4,14,17,2', 'M9 4V3h6v1', 'M9 10h6', 'M9 14h6', 'M9 18h4'],
  left: ['M15 5 8 12l7 7'],
  right: ['M9 5l7 7-7 7'],
  arrow: ['M5 12h14', 'M13 6l6 6-6 6'],
  flag: ['M5 21V4', 'M5 4h12l-3 4 3 4H5'],
  play: ['M7 4.5v15L19 12z'],
  pause: ['M8 5v14', 'M16 5v14'],
  refresh: ['M20 12a8 8 0 1 1-2.34-5.66', 'M20 4v5h-5'],
  send: ['M3 11 21 3l-8 18-2-8z', 'M11 13l10-10'],
  pen: ['M4 20l4-1L19 8l-3-3L5 16z', 'M14 7l3 3'],
  eye: ['M2 12c3-6 17-6 20 0-3 6-17 6-20 0z', 'c:12,12,3'],
  user: ['c:12,8,4', 'M4 21c1-5 15-5 16 0'],
  users: ['c:9,8,3.5', 'M2.5 20c.8-4.5 12.2-4.5 13 0', 'c:17,9,2.8', 'M16.5 14.5c3 0 5 1.5 5.5 4.5'],
  acorn: ['M5 10c0-4 14-4 14 0z', 'M6.5 10c0 6 5.5 10 5.5 10s5.5-4 5.5-10', 'M12 6V3.5'],
  save: ['M5 3h11l5 5v13H5z', 'M8 3v5h7V3', 'M8 21v-7h8v7'],
  clock: ['c:12,12,9', 'M12 7v5l3 2'],
  spark: ['M12 3l1.6 6.4L20 11l-6.4 1.6L12 19l-1.6-6.4L4 11l6.4-1.6z'],
  warn: ['M12 3 22 20H2z', 'M12 9v5', 'M12 17v.5'],
  x: ['M6 6l12 12', 'M18 6 6 18'],
  plus: ['M12 5v14', 'M5 12h14'],
  download: ['M12 4v12', 'M6 11l6 6 6-6', 'M4 20h16'],
  layers: ['M12 3l9 5-9 5-9-5z', 'M3 13l9 5 9-5'],
  monitor: ['r:3,4,18,12,2', 'M8 20h8', 'M12 16v4'],
  key: ['c:8,15,4', 'M11 12l9-9', 'M16 7l3 3'],
  logout: ['M15 4h4v16h-4', 'M10 8l-4 4 4 4', 'M6 12h10'],
  trash: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13'],
  grid: ['r:4,4,7,7,1.5', 'r:13,4,7,7,1.5', 'r:4,13,7,7,1.5', 'r:13,13,7,7,1.5'],
  cube: ['M12 3l8 4.5v9L12 21l-8-4.5v-9z', 'M12 12l8-4.5', 'M12 12 4 7.5', 'M12 12v9'],
  map: ['M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z', 'M9 4v14', 'M15 6v14'],
  list: ['M8 6h12', 'M8 12h12', 'M8 18h12', 'M4 6h.5', 'M4 12h.5', 'M4 18h.5'],
  printer: ['M6 9V3h12v6', 'r:3,9,18,8,2', 'M7 14h10v7H7z'],
  island: ['M3 17c3-2 15-2 18 0', 'M6 15c1-4 11-4 12 0', 'M12 11V5', 'M12 5l4 2-4 2'],
};

const SVG = 'http://www.w3.org/2000/svg';

export function icon(name, cls = '') {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `icon ${cls}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const spec of ICONS[name] ?? []) {
    let node;
    if (spec.startsWith('c:')) {
      const [cx, cy, r] = spec.slice(2).split(',');
      node = document.createElementNS(SVG, 'circle');
      node.setAttribute('cx', cx);
      node.setAttribute('cy', cy);
      node.setAttribute('r', r);
    } else if (spec.startsWith('r:')) {
      const [x, y, w, ht, rx] = spec.slice(2).split(',');
      node = document.createElementNS(SVG, 'rect');
      for (const [k, v] of Object.entries({ x, y, width: w, height: ht, rx: rx ?? 0 })) node.setAttribute(k, v);
    } else {
      node = document.createElementNS(SVG, 'path');
      node.setAttribute('d', spec);
    }
    svg.append(node);
  }
  return svg;
}

let toastBox = null;

export function toast(message, tone = '') {
  if (!toastBox) {
    toastBox = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(toastBox);
  }
  const el = h('div', { class: ['toast', tone], text: message });
  toastBox.append(el);
  setTimeout(() => el.remove(), tone === 'warn' ? 5200 : 3200);
  return el;
}

// <dialog> 기반 대화 상자. 닫히면 DOM에서 지운다.
export function modal({ title, body, actions = [], wide = false, onClose, label } = {}) {
  const dlg = h('dialog', { class: ['modal', wide && 'wide'], 'aria-label': label ?? title });
  const close = () => {
    if (dlg.open) dlg.close();
  };
  const card = h(
    'div',
    { class: 'card paper' },
    h(
      'div',
      { class: 'modal-head' },
      h('h2', { text: title }),
      h('button', { class: 'btn ghost small', type: 'button', 'aria-label': '닫기', onclick: close }, icon('x')),
    ),
    body,
    actions.length ? h('div', { class: 'row end modal-actions' }, actions) : null,
  );
  dlg.append(card);
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) close();
  });
  dlg.addEventListener('close', () => {
    dlg.remove();
    onClose?.();
  });
  document.body.append(dlg);
  dlg.showModal();
  return { el: dlg, card, close };
}

export function confirmBox(text, { title = '확인해 주세요', ok = '확인', cancel = '취소', tone = 'primary' } = {}) {
  return new Promise((resolve) => {
    let answer = false;
    const m = modal({
      title,
      body: h('p', { class: 'confirm-text', text }),
      actions: [
        h('button', { class: 'btn', type: 'button', onclick: () => m.close() }, cancel),
        h('button', {
          class: ['btn', tone],
          type: 'button',
          onclick: () => {
            answer = true;
            m.close();
          },
        }, ok),
      ],
      onClose: () => resolve(answer),
    });
  });
}

export function busyButton(btn, busy, label) {
  if (busy) {
    btn.dataset.label = btn.textContent;
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    if (label) btn.textContent = label;
  } else {
    btn.disabled = false;
    btn.removeAttribute('aria-busy');
    if (label && btn.dataset.label) btn.textContent = btn.dataset.label;
  }
}

export function timeText(at) {
  if (!at) return '';
  const d = new Date(at);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
