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
  try {
    const mod = await (views[name] || views.island)();
    if (mine !== token) return;
    const out = await mod.mount(root, arg);
    if (mine !== token) { if (typeof out === 'function') out(); return; }
    cleanup = typeof out === 'function' ? out : null;
  } catch (e) {
    console.error(e);
    if (mine !== token) return;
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
