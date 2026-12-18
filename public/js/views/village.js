// 마을 화면 (목업 2·3번) — 우체통과 아래 띠(지금 할 일 한 문장 + 다섯 단계)
import { get, post } from '../api.js';
import { h, add, clear, icon, toast, modal, ZONE_COLOR, villageName, villageMark } from '../ui.js';
import { go } from '../nav.js';
import { VillageScene } from '../scene/village.js';
import { chosenOption, PHASES } from '../sim.js';
import { openPaper, renderRight } from './village-letter.js';
import { renderWork, openConditions, openCompare } from './village-work.js';

/** 지금 할 일 한 문장 (아래 띠의 윗줄) */
const HINTS = {
  wait: '마을을 준비하는 중이에요',
  letter: '우체통을 눌러 첫 편지를 읽어요',
  run: '초기 마을을 실행해, 주민에게 무슨 일이 일어나는지 봐요',
  problem: '문제를 한 문장으로 적고 선생님께 확인받아요',
  waitTeacher: '선생님 확인을 기다리는 중이에요',
  recheck: '선생님이 알려 준 장면을 다시 살펴봐요',
  first: '사업을 켜고 실행해 본 뒤, 1차 수정본으로 저장해요',
  visit: 'AI 주민이 바뀐 마을을 이용해 보게 해요',
  waitLetter: '주민 편지를 선생님이 확인하고 있어요',
  judgeComplaint: '주민 편지를 읽고, 받아들일지 판단해요',
  waitCity: '시청 편지를 기다리는 중이에요',
  judgeCity: '시청 편지를 읽고, 받아들일지 판단해요',
  final: '한 번 더 고치고 최종본으로 저장해요',
  done: '끝! 세 마을을 나란히 놓고 볼 수 있어요',
};

/** 아래 띠에서 지금 단계 밑에 붙는 짧은 말 */
const STEP_SUB = {
  letter: '우체통 누르기', run: '초기 마을 실행하기', problem: '문제 한 문장 적기', waitTeacher: '선생님 확인 기다리는 중', recheck: '다시 살펴보기',
  first: '사업 켜고 저장하기', visit: 'AI 주민 이용 결과 듣기', waitLetter: '선생님이 편지 확인 중', judgeComplaint: '주민 편지 판단하기',
  waitCity: '시청 편지 기다리는 중', judgeCity: '시청 편지 판단하기', final: '다시 고치고 저장하기',
};
const WAITING = new Set(['wait', 'waitTeacher', 'waitLetter', 'waitCity']);
const VIEW_NAME = { initial: '초기 마을', first: '1차 수정본', final: '최종본' };

export async function mount(root, zoneArg) {
  const zone = String(zoneArg || '').toUpperCase();
  let v;
  try {
    v = (await get(`/api/village/${zone}`)).village;
  } catch (e) {
    toast(e.message, 'bad');
    go('#/island');
    return;
  }
  if (!v) { toast('아직 열 수 없는 마을이에요.'); go('#/island'); return; }

  const canEdit = v.rel === 'solver';
  const color = ZONE_COLOR[zone];

  const stageEl = h('div', { class: 'stage sky' });
  const labels = h('div', { class: 'labels' });
  stageEl.append(labels);
  const rightEl = h('div', { class: 'side rightside hidden' });
  const leftEl = h('div', { class: 'side leftside hidden' });
  root.append(stageEl, leftEl, rightEl);

  const latestSaved = () => (v.solve.versions.final ? 'final' : v.solve.versions.first ? 'first' : 'initial');
  const runOf = (key) => (key === 'work' ? (canEdit ? (v.solve.lastRun || v.solve.initialRun) : ctx.tryRun) : key === 'initial' ? v.solve.initialRun : (v.solve.versions[key] || {}).run) || null;

  const ctx = {
    zone, canEdit, color,
    get v() { return v; },
    working: canEdit ? [...(v.solve.working || [])] : [],
    view: canEdit ? 'work' : latestSaved(),   // 'work'(고치는 중) | 'initial' | 'first' | 'final'
    shownRun: null,
    tryRun: null,            // 구경하는 화면에서 저장 없이 실행해 본 결과
    tryBase: null,           // 구경하는 화면에서 견줄 초기 마을 실행 결과
    justRan: false,          // 방금 실행했는가 (결과가 보이게 패널을 내려 준다)
    right: null,             // 'first' | 'complaint' | 'city'
    left: false,
    draft: null,
    scene: null,
    apply, paint, savePatch, requestCity, openLetter, openRight, closeRight, openWork, closeWork, visit, showRun, showVersion, syncProps, stepKey,
    openConditions: () => openConditions(ctx),
    openCompare: () => openCompare(ctx),
  };
  ctx.shownRun = runOf(ctx.view);
  resetDraft();

  /** 적고 있는 글은 서버 답이 와도 지워지지 않게 따로 들고 있는다 */
  function resetDraft() {
    const s = v.solve;
    const j = (x) => ({ decision: x ? x.decision : '', reason: x ? x.reason : '' });
    ctx.draft = {
      problem: { statement: s.problem.statement || '', clueLetter: s.problem.clueLetter || '', clueScreen: s.problem.clueScreen || '', recheck: s.problem.recheck || '' },
      judg: { complaint: j(s.judgments.complaint), city: j(s.judgments.city) },
    };
  }

  function stepKey() { return v.step ? v.step.key : 'wait'; }
  const phase = () => (v.step ? v.step.phase : 0);

  const scene = new VillageScene(stageEl, {
    topic: v.scene,
    residents: v.residents,
    onMailbox: (id) => openLetter(id),
  });
  ctx.scene = scene;

  // ── 위쪽: 돌아가기 · 마을 이름 · 조건표
  const compareBtn = h('button', { class: 'pill', onclick: () => ctx.openCompare() }, icon('compare', 18), '나란히 보기');
  root.append(
    h('div', { class: 'hud tl' },
      h('button', { class: 'card backbtn', onclick: () => go('#/island') }, icon('back', 20, 2.6), '섬으로'),
      h('div', { class: 'card titlecard' },
        h('div', { class: 'logo z', style: { background: color.main } }, villageMark(v)),
        h('div', null,
          h('h1', null, villageName(v)),
          h('p', null, v.rel === 'solver' ? `${v.solverGroup}모둠이 고치는 마을`
            : v.rel === 'teacher' ? `${v.makerGroup}모둠 제작 · ${v.solverGroup}모둠 해결`
              : `${v.solverGroup}모둠이 고친 마을`)))),
    h('div', { class: 'hud tr' },
      compareBtn,
      h('button', { class: 'pill', onclick: () => (ctx.left ? closeWork() : openWork()) }, icon('tool', 18), canEdit ? '마을 고치기' : '실행해 보기'),
      h('button', { class: 'pill', onclick: () => ctx.openConditions() }, icon('list', 18), '조건표')));

  // ── 아래 띠: 지금 할 일 한 문장 + 다섯 단계
  const nowline = h('div', { class: 'nowline' });
  const bar = h('div', { class: 'steps5' });
  root.append(h('div', { class: 'hud bottom' }, h('div', { class: 'card stepbar' }, nowline, bar)));

  // ── 주민 이름표
  const chips = {};
  const propChips = new Map();
  for (const r of v.residents.slice(0, 4)) {
    const el = h('button', { class: 'mail-chip', onclick: () => openLetter(r.id) });
    chips[r.id] = el;
    labels.append(el);
    if (scene.ok) scene.addLabel(el, scene.anchor(r.id), 'bottom');
  }
  if (!scene.ok) labels.style.cssText = 'display:flex;gap:20px;flex-wrap:wrap;justify-content:center;align-items:center;padding:150px 40px 200px;position:absolute;inset:0;pointer-events:auto';

  const complaintReady = () => !!(v.solve.complaint && !v.solve.complaint.pending);

  /** 이 주민에게 온 편지가 있는가 */
  function letterState(residentId) {
    const s = v.solve;
    if (complaintReady() && s.complaint.parts.some((p) => p.residentId === residentId)) {
      return s.judgments.complaint ? { cls: 'done', text: '', kind: 'complaint' } : { cls: 'new', text: '새 편지', kind: 'complaint' };
    }
    if (v.firstLetter.residentId === residentId) return s.letterRead ? { cls: 'read', text: '', kind: 'first' } : { cls: 'new', text: '새 편지', kind: 'first' };
    return { cls: 'quiet', text: '', kind: null };
  }

  /** 지금 보이는 실행에서 그 주민에게 생긴 일 가운데 가장 짧은 한마디 */
  function shortFact(residentId) {
    const run = ctx.shownRun;
    const rr = run ? run.residents.find((x) => x.id === residentId) : null;
    const opt = rr ? chosenOption(rr) : null;
    if (!opt) return null;
    if (opt.onTime === true) return { text: `${opt.spare}분 남음`, cls: 'ok' };
    if (opt.onTime === false) return { text: `${opt.late}분 늦음`, cls: 'late' };
    const base = v.solve.initialRun || ctx.tryBase;
    const rb = base && base !== run ? base.residents.find((x) => x.id === residentId) : null;
    if (rb && rb.chosenId !== rr.chosenId) return { text: '행동이 달라졌어요', cls: 'ok' };
    return null;
  }

  function paintChips() {
    for (const r of v.residents.slice(0, 4)) {
      const el = chips[r.id];
      const st = letterState(r.id);
      const reading = ctx.right && st.kind === ctx.right;
      const fact = shortFact(r.id);
      clear(el);
      el.className = `mail-chip ${st.cls} ${reading ? 'reading' : ''}`;
      add(el, [
        h('span', { class: 'ico' }, icon(st.cls === 'done' ? 'check' : st.kind ? 'mail' : 'user', 16, 2.4)),
        r.name,
        st.text ? h('small', null, st.text) : null,
        fact ? h('span', { class: `fact ${fact.cls}` }, fact.text) : null]);
      scene.setMail(r.id, st.cls === 'new');
    }
  }

  /** 지금 보는 판에 켜진 사업을 마을에 세운다 */
  function syncProps() {
    const ids = ctx.view === 'work' ? ctx.working : ctx.view === 'initial' ? [] : ((v.solve.versions[ctx.view] || {}).projects || []);
    const list = v.projects.filter((p) => ids.includes(p.id)).map((p) => ({ id: p.id, prop: p.prop, name: p.name, place: p.place }));
    const anchors = scene.setProps(list);
    for (const [id, el] of propChips) {
      if (!list.some((p) => p.id === id)) { scene.removeLabel(el); propChips.delete(id); }
    }
    for (const a of anchors) {
      if (propChips.has(a.id)) continue;
      const p = v.projects.find((x) => x.id === a.id);
      const el = h('div', { class: 'prop-chip' }, p.name);
      labels.append(el);
      scene.addLabel(el, a.pos, 'bottom');
      propChips.set(a.id, el);
    }
  }

  function showRun(run, { hop = false } = {}) {
    ctx.shownRun = run;
    paintChips();
    if (hop && run) for (const r of run.residents) scene.hop(r.id);
  }

  /** 저장해 둔 판(초기 · 1차 · 최종)을 마을 화면에 보인다 */
  function showVersion(key) {
    if (!runOf(key)) return;
    if (ctx.left) { ctx.left = false; leftEl.classList.add('hidden'); setShift(); }
    ctx.view = key;
    syncProps();
    showRun(runOf(key), { hop: true });
    paint();
  }

  function backToWork() {
    ctx.view = 'work';
    syncProps();
    showRun(runOf('work'));
    paint();
  }

  /** 아래 띠의 윗줄: 지금 할 일 한 문장 */
  function paintTop() {
    clear(nowline);
    const key = stepKey();
    const watching = ctx.view !== 'work' && VIEW_NAME[ctx.view];
    if (!canEdit) {
      add(nowline, [h('span', { class: 'lab view' }, '구경하는 화면'), h('span', null, watching ? `지금 보는 마을은 ${watching}이에요` : '편지와 실행 결과를 볼 수 있어요')]);
    } else if (watching) {
      nowline.append(h('span', { class: 'lab view' }, '보는 중'), h('span', null, `${watching}을 보고 있어요`),
        h('button', { class: 'btn sm', onclick: () => backToWork() }, '고치던 마을로 돌아가기'));
    } else {
      const wait = WAITING.has(key);
      add(nowline, [h('span', { class: `lab ${wait ? 'wait' : ''}` }, key === 'done' ? '완료' : wait ? '기다리는 중' : '지금 할 일'), h('span', null, HINTS[key] || ''),
        key === 'done' ? h('button', { class: 'btn sm teal', onclick: () => ctx.openCompare() }, icon('compare', 16), '나란히 보기') : null]);
    }
    compareBtn.classList.toggle('hidden', !v.solve.versions.first);
  }

  // ── 아래 띠의 아랫줄: 다섯 단계
  function paintBar() {
    clear(bar);
    const key = stepKey();
    const now = phase();
    PHASES.forEach((title, i) => {
      const n = i + 1;
      const state = n < now ? 'done' : n === now ? 'now' : 'todo';
      const go = state === 'now' && canEdit && !WAITING.has(key);
      bar.append(h('button', {
        class: `step ${state} ${go ? 'go' : ''} ${state === 'now' && WAITING.has(key) ? 'wait' : ''}`,
        'aria-current': state === 'now' ? 'step' : null,
        onclick: () => openStep(n),
      },
      h('span', { class: 'num' }, state === 'done' ? icon('check', 18, 3) : n),
      h('span', { class: 'txt' }, h('b', null, title), state === 'now' && STEP_SUB[key] ? h('small', null, STEP_SUB[key]) : null),
      go ? h('span', { class: 'arrow' }, icon('next', 20, 2.8)) : null));
    });
  }

  /** 지금 단계에서 할 일을 바로 연다 */
  function doNow() {
    if (!canEdit) return;
    const key = stepKey();
    if (key === 'letter') openLetter(v.firstLetter.residentId, 'first');
    else if (['run', 'problem', 'recheck', 'waitTeacher'].includes(key)) openRight('first');
    else if (key === 'first' || key === 'final') openWork();
    else if (key === 'visit') visit();
    else if (key === 'waitLetter') toast('연결이 끊겨 선생님이 확인한 편지로 대신해요. 조금만 기다려요.');
    else if (key === 'judgeComplaint') openLetter(null, 'complaint');
    else if (key === 'waitCity') { toast('시청 편지를 쓰고 있어요. 조금만 기다려요.'); requestCity(); }
    else if (key === 'judgeCity') openLetter(null, 'city');
    else if (key === 'done') ctx.openCompare();
  }

  /** 아래 띠의 단계를 눌렀을 때: 지금 단계면 할 일을, 지난 단계면 그때 한 것을 다시 본다 */
  function openStep(n) {
    const s = v.solve;
    const now = phase();
    if (n > now) return toast('앞 단계를 마치면 열려요.');
    if (n === now && canEdit) return doNow();
    if (n === 1) return openLetter(v.firstLetter.residentId, 'first');
    if (n === 2) return openRight('first');
    if (n === 3) {
      if (canEdit && !s.complaint) return openWork();
      return s.versions.first ? ctx.openCompare() : toast('아직 1차 수정본을 저장하지 않았어요.');
    }
    if (n === 4) {
      if (complaintReady()) return openRight('complaint');
      if (s.cityLetter) return openRight('city');
      return toast('아직 편지가 도착하지 않았어요.');
    }
    if (canEdit && s.versions.final) return openWork();
    return s.versions.final ? ctx.openCompare() : toast('아직 최종본을 저장하지 않았어요.');
  }

  function paint() {
    paintTop();
    paintBar();
    paintChips();
    if (ctx.right) renderRight(ctx, rightEl);
    if (ctx.left) renderWork(ctx, leftEl);
  }

  /** 서버가 돌려준 새 마을 상태를 받아들인다 */
  function apply(next, { keepDraft = false } = {}) {
    v = next;
    if (!keepDraft) resetDraft();
    paint();
  }

  /** 적은 내용을 저장한다. 실패하면 알리고 false */
  async function savePatch(patch, action) {
    if (!canEdit) return false;
    try {
      const out = await post(`/api/village/${zone}/solve`, { patch, action });
      v = out.village;
      paintTop(); paintBar(); paintChips();
      return true;
    } catch (e) {
      toast(e.message, 'bad');
      return false;
    }
  }

  // ── 편지 열기
  function openLetter(residentId, kind) {
    let k = kind;
    let page = 0;
    if (!k) {
      const st = letterState(residentId);
      if (!st.kind) { toast('이 주민은 아직 편지를 보내지 않았어요.'); return; }
      k = st.kind;
    }
    if (k === 'complaint') {
      if (!complaintReady()) { toast('주민 편지가 아직 도착하지 않았어요.'); return; }
      page = Math.max(0, v.solve.complaint.parts.findIndex((p) => p.residentId === residentId));
    }
    if (k === 'city' && !v.solve.cityLetter) { toast('시청 편지가 아직 도착하지 않았어요.'); return; }
    openPaper(ctx, k, page);
    if (k === 'first' && canEdit && !v.solve.letterRead) savePatch({ letterRead: true });
  }

  // ── 옆 패널 (한 번에 하나만: 화면이 넓을 때만 둘 다)
  function setShift() {
    const frac = (Math.min(430, window.innerWidth * 0.36) + 28) / Math.max(1, window.innerWidth);
    if (scene.ok) scene.pad = { l: ctx.left ? frac : 0, r: ctx.right ? frac : 0 };
  }

  function openRight(kind) {
    ctx.right = kind;
    if (ctx.left && window.innerWidth < 1500) { ctx.left = false; leftEl.classList.add('hidden'); }
    rightEl.classList.remove('hidden');
    setShift();
    paint();
  }
  function closeRight() {
    ctx.right = null;
    rightEl.classList.add('hidden');
    setShift();
    paint();
  }
  /** 사업을 켜고 실행해 보는 패널. 언제든, 누구든 열 수 있다 (저장은 이 마을을 맡은 모둠만). */
  function openWork() {
    ctx.left = true;
    if (ctx.right && window.innerWidth < 1500) { ctx.right = null; rightEl.classList.add('hidden'); }
    leftEl.classList.remove('hidden');
    if (ctx.view !== 'work') { ctx.view = 'work'; syncProps(); ctx.shownRun = runOf('work'); }
    setShift();
    paint();
  }
  function closeWork() {
    ctx.left = false;
    leftEl.classList.add('hidden');
    setShift();
    paint();
  }

  // ── 시청 편지: 1차 수정본을 저장하면 AI가 바로 써서 보낸다
  let askingCity = false;
  async function requestCity() {
    if (!canEdit || askingCity || !v.solve.versions.first) return;
    askingCity = true;
    try {
      const had = !!v.solve.cityLetter;
      const out = await post(`/api/village/${zone}/city-auto`, {});
      const fresh = !had && !v.solve.cityLetter && !!out.village.solve.cityLetter;
      apply(out.village, { keepDraft: true });
      if (fresh) toast('시청 편지 한 통이 도착했어요!', 'good');
    } catch (e) {
      toast(e.message, 'bad');
    } finally {
      askingCity = false;
    }
  }

  // ── AI 주민의 방문
  async function visit() {
    if (!canEdit) return;
    const steps = ['바뀐 마을을 살펴보는 중', '할 수 있는 행동 가운데 하나를 고르는 중', '겪은 일을 편지로 쓰는 중', '편지를 실행 기록과 맞춰 보는 중'];
    const rows = steps.map((t) => h('div', null, h('span', { class: 'spin dark', style: { visibility: 'hidden' } }), t));
    const m = modal({
      title: 'AI 주민이 마을을 이용하고 있어요', size: 'narrow',
      body: h('div', { class: 'stack' },
        h('p', { class: 'muted' }, '시간과 거리는 시뮬레이터가 계산해요. AI 주민은 자기 목표에 맞는 행동을 고르고, 겪은 일을 편지로 들려줘요.'),
        h('div', { class: 'waitlist' }, rows)),
    });
    let i = 0;
    const tick = () => {
      rows.forEach((row, k) => {
        row.className = k < i ? 'ok' : k === i ? 'now' : '';
        row.firstChild.style.visibility = k === i ? 'visible' : 'hidden';
      });
    };
    tick();
    const timer = setInterval(() => { if (i < steps.length - 1) { i++; tick(); } }, 1600);
    try {
      const out = await post(`/api/village/${zone}/visit`, {});
      apply(out.village, { keepDraft: true });
      clearInterval(timer);
      m.close();
      if (v.solve.aiRun) showRun(v.solve.aiRun, { hop: true });
      if (complaintReady()) { toast('주민 편지 한 통이 도착했어요!', 'good'); openLetter(null, 'complaint'); }
      else toast('AI 연결이 끊겨, 선생님이 확인한 대체 편지를 기다려요.');
    } catch (e) {
      clearInterval(timer);
      m.close();
      toast(e.message, 'bad');
    }
  }

  // ── 교사 쪽 변화(확인, 시청 편지, 대체 편지)를 주기적으로 받아 온다
  const signature = () => {
    const s = v.solve;
    return [s.problem.status, !!s.cityLetter, s.complaint ? (s.complaint.pending ? 'p' : 'r') : '-', !!s.versions.first, !!s.versions.final].join('|');
  };
  const timer = setInterval(async () => {
    try {
      const before = signature();
      const beforeStatus = v.solve.problem.status;
      const next = (await get(`/api/village/${zone}`)).village;
      if (!next) return;
      v = next;
      if (signature() === before) return;
      const st = v.solve.problem.status;
      const typing = document.activeElement && (rightEl.contains(document.activeElement) || leftEl.contains(document.activeElement)) && /INPUT|TEXTAREA/.test(document.activeElement.tagName);
      if (st !== beforeStatus && (st === 'ok' || st === 'rechecked')) {
        toast('선생님이 확인했어요. 이제 마을을 고칠 수 있어요!', 'good');
        if (canEdit && !typing) { openWork(); return; }
      } else if (st !== beforeStatus && st === 'recheck') {
        toast('선생님이 다시 살펴볼 장면을 알려 줬어요.');
        if (canEdit && !typing) { openRight('first'); return; }
      } else if (v.solve.cityLetter && !before.split('|')[1].includes('true')) toast('시청 편지 한 통이 도착했어요!', 'good');
      else if (complaintReady() && before.split('|')[2] === 'p') toast('주민 편지 한 통이 도착했어요!', 'good');
      if (typing) { paintTop(); paintBar(); paintChips(); } else paint();
    } catch { /* 다음 번에 다시 */ }
  }, 5000);

  syncProps();
  paint();

  // 1차 수정본은 있는데 시청 편지가 아직 없으면 지금 받아 온다
  if (canEdit && v.solve.versions.first && !v.solve.cityLetter) requestCity();

  // 들어오자마자 지금 할 일을 펼쳐 둔다 (좁은 화면에서는 마을이 가려지므로 열지 않는다)
  if (canEdit) {
    const key = stepKey();
    if (key === 'letter') setTimeout(() => toast('우체통을 눌러 첫 편지를 읽어 보세요'), 600);
    else if (window.innerWidth > 760) {
      if (['run', 'problem', 'recheck'].includes(key)) openRight('first');
      else if (key === 'first' || key === 'final') openWork();
      else if (key === 'judgeComplaint') openRight('complaint');
      else if (key === 'judgeCity') openRight('city');
    }
  }

  return () => {
    clearInterval(timer);
    scene.dispose();
  };
}
