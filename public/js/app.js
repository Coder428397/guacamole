// 마을 민원 창구 — 화면 갈아 끼우기
import { session } from './api.js';
import { clear, h, toast } from './ui.js';
import { onRender, askGroup } from './nav.js';

const views = {
  island: () => import('./views/island.js'),
  village: () => import('./views/village.js'),
  make: () => import('./views/maker.js'),
  teacher: () => import('./views/teacher.js'),
  city: () => import('./views/city.js'),
};

let cleanup = null;
let token = 0;

async function render() {
  const mine = ++token;
  const [, name = 'island', arg = ''] = location.hash.split('/');
  const root = document.getElementById('app');
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  clear(root);
  clear(document.getElementById('layer'));
  // 화면마다 자기 자리(host)에 그린다. 화면을 여는 도중에 다른 화면으로 넘어가면, 늦게 끝난 앞 화면은 자리째 치운다.
  // (그러지 않으면 앞 화면의 단추가 새 화면 위에 겹쳐 남는다.)
  const host = h('div', { style: { display: 'contents' } });
  root.append(host);
  try {
    const mod = await (views[name] || views.island)();
    if (mine !== token) { host.remove(); return; }
    const out = await mod.mount(host, arg);
    if (mine !== token) { if (typeof out === 'function') out(); host.remove(); return; }
    cleanup = typeof out === 'function' ? out : null;
  } catch (e) {
    console.error(e);
    if (mine !== token) { host.remove(); return; }
    clear(root).append(h('div', { class: 'page' }, h('div', { class: 'page-in' },
      h('div', { class: 'card sect' },
        h('h2', null, '화면을 열지 못했어요'),
        h('p', { class: 'desc' }, e.message || String(e)),
        h('a', { class: 'btn teal', href: '#/island' }, '섬으로 돌아가기')))));
    if (e.status === 401) toast('교사 화면에서만 볼 수 있어요.', 'bad');
  }
  if (!session.group && session.role !== 'teacher' && name !== 'teacher') askGroup({ force: true });
}

onRender(render);
window.addEventListener('hashchange', render);
render();
