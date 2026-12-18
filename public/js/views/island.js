// 메인 화면 — 섬과 다섯 마을 (목업 1번)
import { get, post, session } from '../api.js';
import { h, clear, icon, toast, ZONE_COLOR, villageName, villageMark, josa } from '../ui.js';
import { go, askGroup, askTeacher, leaveTeacher } from '../nav.js';
import { IslandScene, ZONE_POS } from '../scene/island.js';

export async function mount(root) {
  let state = await get('/api/state');
  const stageEl = h('div', { class: 'stage', style: { background: '#7fc9d6' } });
  const labels = h('div', { class: 'labels' });
  stageEl.append(labels);
  root.append(stageEl);

  let selected = null;
  const chips = {};
  const card = h('div', { class: 'card zonecard hidden' });
  stageEl.append(card);

  const scene = new IslandScene(stageEl, {
    onHover: (z) => { if (z) select(z); },
    onPick: (z) => { if (z) enter(z); else select(null); },
  });

  const teacher = session.role === 'teacher';
  const byZone = () => Object.fromEntries(state.villages.map((v) => [v.zone, v]));

  function relText(v) {
    if (teacher) return `${v.makerGroup}모둠 제작 · ${v.solverGroup}모둠 해결`;
    if (v.rel === 'solver') return '우리가 고칠 마을';
    if (v.rel === 'maker') return '우리가 만든 마을';
    return `${v.makerGroup}모둠 제작`;
  }

  function buildChips() {
    for (const el of Object.values(chips)) scene.ok ? scene.removeLabel(el) : el.remove();
    const vs = byZone();
    for (const zone of Object.keys(ZONE_POS)) {
      const v = vs[zone];
      const n = v.badges.resident + v.badges.city;
      const el = h('button', {
        class: `zone-chip ${v.rel === 'solver' ? 'mine' : ''} ${v.rel === 'other' && !teacher ? 'dim' : ''}`,
        onmouseenter: () => { select(zone); scene.lift && scene.lift(zone); },
        onmouseleave: () => scene.lift && scene.lift(null),
        onclick: () => enter(zone),
      },
      h('span', { class: 'dot', style: { background: ZONE_COLOR[zone].main } }, villageMark(v)),
      villageName(v),
      h('small', null, relText(v)),
      n && v.rel === 'solver' ? h('span', { class: 'n' }, `새 편지 ${n}`) : null);
      chips[zone] = el;
      labels.append(el);
      if (scene.ok) scene.addLabel(el, scene.labelPos(zone), 'bottom');
    }
  }

  function select(zone) {
    selected = zone;
    for (const [z, el] of Object.entries(chips)) el.style.zIndex = z === zone ? 3 : 1;
    if (!zone) { card.classList.add('hidden'); return; }
    const v = byZone()[zone];
    clear(card);
    const title = villageName(v);
    card.append(h('h3', null, h('i', { style: { background: ZONE_COLOR[zone].main } }), title));
    const line = (...kids) => h('p', null, ...kids);
    const enterBtn = (text, cls = 'teal') => h('button', { class: `btn ${cls} block`, onclick: () => enter(zone) }, text);
    if (teacher) {
      card.append(line(`${v.makerGroup}모둠이 만들고 ${v.solverGroup}모둠이 고쳐요`), line(statusText(v), ' · ', h('em', null, v.status === 'approved' ? v.step.label : '')));
      card.append(enterBtn(v.status === 'approved' ? '마을 들어가 보기 →' : '교사실에서 검토하기 →'));
    } else if (v.rel === 'solver') {
      if (v.status !== 'approved') {
        card.append(line('아직 마을이 도착하지 않았어요'), line('선생님이 검토를 마치면 첫 편지가 와요'));
      } else {
        card.append(
          line('새 편지 ', h('em', null, `${v.badges.resident}통`), ' · 시청 편지 ', h('em', null, `${v.badges.city}통`)),
          line(v.step.n >= 9 ? '최종본까지 저장했어요' : '마을 문제는 직접 찾아야 해요'),
          enterBtn('눌러서 마을로 들어가기 →'));
      }
    } else if (v.rel === 'maker') {
      card.append(line('우리 모둠이 만든 마을이에요'), line(statusText(v)));
      card.append(h('button', { class: 'btn teal block', onclick: () => go('#/make') }, '제작 기록지 열기 →'));
      if (v.open && v.status === 'approved' && (state.settings.showOpen || state.settings.islandOpen)) card.append(enterBtn('고쳐진 마을 구경하기', ''));
    } else {
      card.append(line(`${v.makerGroup}모둠이 만들고 ${v.solverGroup}모둠이 고쳐요`));
      if (v.open && v.status === 'approved') card.append(enterBtn('시연 보러 들어가기 →', ''));
      else card.append(line('시연 시간에 열려요'));
    }
    card.classList.remove('hidden');
    placeCard();
  }

  function statusText(v) {
    if (v.status === 'draft') return '마을을 만드는 중이에요';
    if (v.status === 'submitted') return '선생님이 검토하고 있어요';
    if (v.status === 'returned') return '선생님이 고칠 점을 알려 줬어요';
    return v.rel === 'maker' ? `검토 끝 · ${v.solverGroup}모둠이 고치는 중` : '검토를 마친 마을';
  }

  function placeCard() {
    if (!selected || card.classList.contains('hidden')) return;
    if (!scene.ok) { card.style.left = '50%'; card.style.top = '50%'; return; }
    const p = scene.project(scene.cardPos(selected));
    const w = card.offsetWidth, hh = card.offsetHeight;
    const x = Math.min(Math.max(12, p.x + 6), stageEl.clientWidth - w - 12);
    const y = Math.min(Math.max(90, p.y - 20), stageEl.clientHeight - hh - 90);
    card.style.left = `${x}px`;
    card.style.top = `${y}px`;
  }

  function enter(zone) {
    const v = byZone()[zone];
    if (teacher) return go(v.status === 'approved' ? `#/village/${zone}` : '#/teacher');
    if (v.rel === 'maker' && !(v.open && v.status === 'approved' && (state.settings.showOpen || state.settings.islandOpen))) return go('#/make');
    if (v.status !== 'approved') { select(zone); return toast('아직 선생님 검토가 끝나지 않은 마을이에요.'); }
    if (v.rel === 'other' && !v.open) { select(zone); return toast('다른 모둠의 마을은 시연 시간에 열려요.'); }
    go(`#/village/${zone}`);
  }

  // ── 화면 위 띠
  const tl = h('div', { class: 'hud tl' },
    h('div', { class: 'card titlecard' },
      h('div', { class: 'logo' }, icon('home', 32, 2.4)),
      h('div', null, h('h1', null, '마을 민원 창구'), h('p', null, 'SDG 11 · 도토리의 다섯 마을'))));

  const tr = h('div', { class: 'hud tr' });
  function buildTopRight() {
    clear(tr);
    if (teacher) {
      tr.append(
        h('button', { class: 'pill', onclick: leaveTeacher }, '학생 화면으로'),
        h('button', { class: 'pill coral', onclick: () => go('#/teacher') }, icon('gear', 18), '교사실'));
    } else {
      tr.append(
        h('button', { class: 'pill', title: '교사 화면으로 바꾸기', onclick: () => askTeacher() }, '학생 화면'),
        h('button', { class: 'pill teal', title: '모둠 바꾸기', onclick: () => askGroup() }, session.group ? `${session.group}모둠` : '모둠 고르기'));
    }
  }

  const lockbox = h('button', { class: 'lockbox' });
  function buildLock() {
    clear(lockbox);
    const open = state.settings.islandOpen;
    lockbox.className = `lockbox ${open || teacher ? 'open' : ''}`;
    lockbox.append(
      h('span', { class: 'lk' }, icon(open ? 'city' : 'lock', 18)),
      h('span', null,
        h('b', null, '열린 과제 · 섬 전체 탐구'),
        h('span', null, open ? '다섯 마을을 한 화면에서 함께 읽어요 →' : teacher ? '눌러서 학생들에게 열어 주기 (6차시)' : '다섯 마을이 하나의 도시가 된다면? · 교사가 열어 줘요')));
    lockbox.onclick = async () => {
      if (open) return go('#/city');
      if (!teacher) return toast('섬 전체 탐구는 선생님이 열어 주면 볼 수 있어요.');
      try { await post('/api/teacher/settings', { islandOpen: true }); toast('섬 전체 탐구를 열었어요.', 'good'); await reload(); } catch (e) { toast(e.message, 'bad'); }
    };
  }

  const bl = h('div', { class: 'hud bl' },
    h('div', { class: 'card legend' },
      h('div', { class: 'li' }, h('span', { class: 'sw' }), '마을과 마을을 잇는 길'),
      h('div', { class: 'li' }, h('span', { class: 'sw dock' }), '선착장 · 섬으로 들어오는 입구'),
      lockbox));

  const hint = h('div', { class: 'pill' });
  const bc = h('div', { class: 'hud bc' }, hint);
  function buildHint() {
    const mine = state.villages.find((v) => v.rel === 'solver');
    hint.textContent = teacher ? '마을을 누르면 그 마을로 들어가요 · 검토와 확인은 교사실에서 해요'
      : !session.group ? '오른쪽 위에서 모둠을 먼저 골라 주세요'
        : mine && mine.status === 'approved' ? `${josa(villageName(mine), '을', '를')} 눌러 들어가요 · 우리가 고칠 마을이에요`
          : '우리가 만든 마을을 눌러 제작 기록지를 열어요';
  }

  root.append(tl, tr, bl, bc);

  if (scene.ok) {
    const dockChip = h('div', { class: 'dock-chip' }, '선착장 · 섬 입구');
    labels.append(dockChip);
    scene.addLabel(dockChip, scene.dockTip, 'center');
    scene.tickers.push(() => placeCard());
  } else {
    labels.style.cssText = 'display:flex;flex-wrap:wrap;gap:26px;align-items:center;justify-content:center;padding:140px 40px;pointer-events:auto;position:absolute;inset:0';
  }

  function paint() {
    buildChips();
    buildTopRight();
    buildLock();
    buildHint();
    if (selected) select(selected);
  }

  async function reload() {
    try { state = await get('/api/state'); paint(); } catch { /* 다음 번에 다시 */ }
  }

  paint();
  const timer = setInterval(reload, 8000);

  return () => {
    clearInterval(timer);
    scene.dispose();
  };
}
