// 기록지 칸을 SHEETS 목록으로 그린다. 쓰던 글은 저장 전까지 sessionStorage에 남겨
// 화면이 다시 그려지거나 새로 고쳐도 잃지 않게 한다.
import { h } from './dom.js';

let seq = 0;
let scope = 'mmc';

export function setDraftScope(name) {
  scope = `mmc:${name}`;
}

export const drafts = {
  get(key) {
    try {
      const raw = sessionStorage.getItem(`${scope}:${key}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      sessionStorage.setItem(`${scope}:${key}`, JSON.stringify(value));
    } catch {
      /* 저장 공간이 없으면 그냥 넘어간다 */
    }
  },
  forget(key) {
    try {
      sessionStorage.removeItem(`${scope}:${key}`);
    } catch {
      /* 무시 */
    }
  },
};

export function counted(ta, max) {
  const count = h('span', { class: 'count', 'aria-hidden': 'true' });
  const update = () => {
    count.textContent = `${ta.value.length} / ${max}`;
    count.classList.toggle('over', ta.value.length > max);
  };
  ta.addEventListener('input', update);
  update();
  return count;
}

// specs: [{ key, label, hint?, max, rows?, placeholder? }]
// draftKey가 있으면 입력할 때마다 임시 저장하고, 다시 그릴 때 임시 저장한 글을 먼저 쓴다.
export function sheetFields(specs, values = {}, { disabled = false, rows = 2, draftKey = null, onInput = null } = {}) {
  const saved = draftKey ? drafts.get(draftKey) : null;
  const start = { ...values, ...(saved ?? {}) };
  const inputs = new Map();
  const el = h('div', { class: 'stack sheet' });
  for (const spec of specs) {
    seq += 1;
    const id = `f${seq}-${spec.key}`;
    const ta = h('textarea', {
      id,
      rows: spec.rows ?? rows,
      maxLength: spec.max,
      value: start[spec.key] ?? '',
      disabled,
      placeholder: spec.placeholder ?? '',
      'aria-describedby': spec.hint ? `${id}-hint` : null,
    });
    ta.addEventListener('input', () => {
      if (draftKey) drafts.set(draftKey, read());
      onInput?.(spec.key, ta.value);
    });
    el.append(
      h(
        'div',
        { class: 'field' },
        h('label', { for: id, text: spec.label }),
        spec.hint ? h('p', { class: 'hint', id: `${id}-hint`, text: spec.hint }) : null,
        ta,
        counted(ta, spec.max),
      ),
    );
    inputs.set(spec.key, ta);
  }
  function read() {
    return Object.fromEntries([...inputs].map(([k, ta]) => [k, ta.value.trim()]));
  }
  return {
    el,
    inputs,
    read,
    hasDraft: Boolean(saved),
    forget() {
      if (draftKey) drafts.forget(draftKey);
    },
    disable(flag) {
      for (const ta of inputs.values()) ta.disabled = flag;
    },
  };
}
