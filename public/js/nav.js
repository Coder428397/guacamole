// 화면 이동, 모둠 고르기, 교사 화면 전환
import { session, setGroup, setTeacher, post } from './api.js';
import { h, modal, input, toast, icon } from './ui.js';

let rerender = () => {};
export function onRender(fn) { rerender = fn; }

export function go(hash) {
  if (location.hash === hash) rerender();
  else location.hash = hash;
}

export function refresh() {
  rerender();
}

export function askGroup({ force = false } = {}) {
  return new Promise((resolve) => {
    let picked = false;
    const m = modal({
      title: '어느 모둠인가요?', size: 'narrow',
      body: h('div', { class: 'stack' },
        h('p', { class: 'muted' }, '모둠을 고르면 우리 모둠이 만든 마을과 고칠 마을이 섬에 표시돼요.'),
        h('div', { class: 'seg', style: { gridAutoColumns: '1fr' } },
          [1, 2, 3, 4, 5].map((n) => h('button', {
            class: session.group === n ? 'on accept' : '',
            onclick: () => { picked = true; setGroup(n); setTeacher(''); m.close(); resolve(n); rerender(); },
          }, `${n}모둠`))),
        h('button', { class: 'btn ghost sm', onclick: () => { picked = true; m.close(); askTeacher().then(resolve); } }, icon('user', 16), '교사 화면으로 들어가기')),
      onClose: () => {
        if (picked) return;
        if (force && !session.group && session.role !== 'teacher') { askGroup({ force }).then(resolve); return; }
        resolve(session.group);
      },
    });
  });
}

export function askTeacher() {
  return new Promise((resolve) => {
    const pin = input('', { type: 'password', inputmode: 'numeric', placeholder: '교사 확인 번호', autocomplete: 'off' });
    const submit = async () => {
      try {
        const out = await post('/api/teacher/login', { pin: pin.value });
        setTeacher(pin.value);
        m.close();
        if (out.defaultPin) toast('교사 확인 번호가 기본값(0000)이에요. .env에서 바꿔 주세요.');
        resolve(true);
        go('#/teacher');
      } catch (e) {
        toast(e.message, 'bad');
        pin.select();
      }
    };
    pin.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    const m = modal({
      title: '교사 화면', size: 'narrow',
      body: h('div', { class: 'stack' },
        h('p', { class: 'muted' }, '교사 화면에서는 마을 검토, 문제 확인, 시청 편지 쓰기, AI 연결을 할 수 있어요.'),
        pin),
      footer: [h('button', { class: 'btn', onclick: () => { m.close(); resolve(false); } }, '취소'), h('button', { class: 'btn teal', onclick: submit }, '들어가기')],
    });
    setTimeout(() => pin.focus(), 50);
  });
}

export function leaveTeacher() {
  setTeacher('');
  if (!session.group) setGroup(1);
  go('#/island');
}
