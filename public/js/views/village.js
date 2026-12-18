// 마을 화면 (목업 2·3번) — 우체통, 아래 띠, 지금 할 일
import { get, post, session } from '../api.js';
import { h, clear, icon, toast, modal, ZONE_COLOR, villageName, villageMark } from '../ui.js';
import { go } from '../nav.js';
import { VillageScene } from '../scene/village.js';
import { chosenOption, optionFacts } from '../sim.js';
import { openPaper, renderRight } from './village-letter.js';
import { renderWork, openConditions, openCompare } from './village-work.js';
import { openSheet } from './village-sheet.js';

const HINTS = {
  wait: '마을을 준비하는 중이에요',
  letter: '우체통을 누르면 그 주민의 편지가 열려요',
  run: "아래 '마을 고치기'를 열고 초기 마을을 실행해 봐요",
  problem: '편지와 화면에서 단서를 찾아 문제를 한 문장으로 적어요',
  waitTeacher: '선생님 확인을 기다리는 동안, 같은 장면을 다르게 볼 수 있을지 이야기해요',
  recheck: '선생님이 다시 살펴볼 장면을 알려 줬어요',
  first: '두 대안을 비교하고, 고른 사업을 켜서 1차 수정본으로 저장해요',
  visit: 'AI 주민에게 바뀐 마을을 이용해 보게 해요',
  waitLetter: '주민 편지를 선생님이 확인하고 있어요. 조금만 기다려요',
  judgeComplaint: '주민 편지를 실행 기록과 맞춰 보고, 받아들일지 판단해요',
  waitCity: '시청 편지를 기다리는 중이에요',
  judgeCity: '시청 편지를 읽고, 받아들일지 판단해요',
  final: '한 번 더 고치고 같은 상황에서 다시 실행한 뒤 최종본으로 저장해요',
  done: '시연 준비 끝! 초기 마을 · 1차 수정본 · 최종본을 차례로 보여 줄 수 있어요',
};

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

  const ctx = {
    zone, canEdit, color,
    get v() { return v; },
    working: [...(v.solve.working || [])],
    view: 'work',            // 'work' | 'initial' | 'first' | 'final'
    shownRun: v.solve.lastRun || v.solve.initialRun || null,
    right: null,             // 'first' | 'complaint' | 'city'
    left: false,
    draft: null,
    scene: null,
    apply, paint, savePatch, openLetter, openRight, closeRight, openWork, closeWork, visit, showRun, syncProps, stepKey,
    openSheet: (tab) => openSheet(ctx, tab),
    openConditions: () => openConditions(ctx),
    openCompare: () => openCompare(ctx),
  };
  resetDraft();

  function resetDraft() {
    const s = v.solve;
    ctx.draft = {
      problem: { ...s.problem },
      compare: JSON.parse(JSON.stringify(s.compare)),
      analysis: { ...s.analysis },
      second: { ...s.second },
      judg: {
        complaint: { decision: '', evidence: '', keep: '', adjust: '', reason: '', ...(s.judgments.complaint || {}) },
        city: { decision: '', evidence: '', keep: '', adjust: '', reason: '', ...(s.judgments.city || {}) },
      },
      contributions: JSON.parse(JSON.stringify(s.contributions || [])),
      showScene: s.showScene || '',
    };
  }

  function stepKey() { return v.step ? v.step.key : 'wait'; }

  const scene = new VillageScene(stageEl, {
    topic: v.scene,
    residents: v.residents,
    onMailbox: (id) => openLetter(id),
  });
  ctx.scene = scene;

  // ── 위쪽 띠
  const hint = h('button', { class: 'pill', onclick: () => followHint() });
  const sheetBtn = h('button', { class: 'pill coral', onclick: () => ctx.openSheet() });
  root.append(
    h('div', { class: 'hud tl' },
      h('button', { class: 'card backbtn', onclick: () => go('#/island') }, icon('back', 20, 2.6), '섬으로'),
      h('div', { class: 'card titlecard' },
        h('div', { class: 'logo z', style: { background: color.main } }, villageMark(v)),
        h('div', null,
          h('h1', null, villageName(v)),
          h('p', null, v.rel === 'solver' ? `${v.solverGroup}모둠 · 우리가 고치는 마을`
            : v.rel === 'teacher' ? `교사 화면 · ${v.makerGroup}모둠 제작 → ${v.solverGroup}모둠 해결`
              : `${v.solverGroup}모둠이 고친 마을 · 구경하는 중`)))),
    h('div', { class: 'hud tc' }, hint),
    h('div', { class: 'hud tr' },
      h('button', { class: 'pill', onclick: () => ctx.openConditions() }, icon('list', 18), '조건표'),
      sheetBtn));

  const bar = h('div', { class: 'card bottombar' });
  const bottom = h('div', { class: 'hud bottom' }, bar);
  root.append(bottom);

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
  const judged = () => (v.solve.judgments.complaint ? 1 : 0) + (v.solve.judgments.city ? 1 : 0);

  function letterState(residentId) {
    const s = v.solve;
    if (complaintReady() && s.complaint.parts.some((p) => p.residentId === residentId)) {
      return s.judgments.complaint ? { cls: 'done', text: '판단 완료', kind: 'complaint' } : { cls: 'new', text: '새 편지', kind: 'complaint' };
    }
    if (v.firstLetter.residentId === residentId) return s.letterRead ? { cls: 'read', text: '첫 편지 읽음', kind: 'first' } : { cls: 'new', text: '새 편지', kind: 'first' };
    return { cls: 'quiet', text: '', kind: null };
  }

  function paintChips() {
    const run = ctx.shownRun;
    for (const r of v.residents.slice(0, 4)) {
      const el = chips[r.id];
      const st = letterState(r.id);
      const reading = ctx.right && st.kind === ctx.right;
      clear(el);
      const rr = run ? run.residents.find((x) => x.id === r.id) : null;
      const opt = rr ? chosenOption(rr) : null;
      const facts = opt ? optionFacts(opt, rr) : [];
      el.className = `mail-chip ${st.cls} ${reading ? 'reading' : ''} ${opt ? 'withfact' : ''}`;
      const ico = h('span', { class: 'ico' }, icon(st.cls === 'done' ? 'check' : st.kind ? 'mail' : 'user', 16, 2.4));
      if (opt) {
        el.append(ico, h('span', { class: 'col' },
          h('span', null, r.name, ' ', h('small', null, reading ? '읽는 중' : st.text)),
          h('span', { class: 'fact' }, facts.length ? facts[facts.length - 1] : opt.label)));
      } else {
        el.append(ico, r.name, h('small', null, reading ? '읽는 중' : st.text));
      }
      scene.setMail(r.id, st.cls === 'new');
    }
  }

  function syncProps() {
    const ids = ctx.view === 'work' ? ctx.working : ctx.view === 'initial' ? [] : ((v.solve.versions[ctx.view] || {}).projects || []);
    const list = v.projects.filter((p) => ids.includes(p.id)).map((p) => ({ id: p.id, prop: p.prop, name: p.name }));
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

  // ── 아래 띠
  function bitem({ cls, ico, title, sub, onclick, active, locked }) {
    return h('button', { class: `bitem ${cls || ''} ${active ? 'active' : ''} ${locked ? 'locked' : ''}`, onclick: locked ? () => toast(sub) : onclick },
      h('span', { class: 'sq' }, icon(ico, 20, 2.3)),
      h('span', { class: 'grow', style: { minWidth: 0 } }, h('b', null, title), h('span', null, sub)));
  }

  function paintBar() {
    clear(bar);
    const s = v.solve;
    const sender = v.residents.find((r) => r.id === v.firstLetter.residentId);
    bar.append(bitem({
      cls: s.letterRead ? 'read' : '', ico: 'mail', title: `${sender ? sender.name : '주민'}의 첫 편지`, sub: s.letterRead ? '읽음 · 다시 보기' : '새 편지',
      active: ctx.right === 'first', onclick: () => openLetter(v.firstLetter.residentId, 'first'),
    }));

    // 주민 편지 한 통 (4차시)
    if (!s.versions.first) {
      bar.append(bitem({ ico: 'lock', title: '주민 편지', sub: '1차 수정본을 저장하면 주민이 이용해 봐요', locked: true }));
    } else if (!s.complaint) {
      bar.append(bitem({
        cls: canEdit ? 'go' : 'idle', ico: 'spark', title: 'AI 주민 이용 결과 듣기', sub: canEdit ? '1차 수정본을 주민이 이용해 봐요' : '아직 듣지 않았어요',
        onclick: () => (canEdit ? visit() : toast('이 마을을 맡은 모둠이 눌러요.')),
      }));
    } else if (s.complaint.pending) {
      bar.append(bitem({ cls: 'idle', ico: 'mail', title: '주민 편지', sub: '선생님이 대체 편지를 확인하는 중', onclick: () => toast('연결이 끊겨 선생님이 확인한 편지로 대신해요. 조금만 기다려요.') }));
    } else {
      bar.append(bitem({
        cls: s.judgments.complaint ? 'done' : '', ico: s.judgments.complaint ? 'check' : 'mail', title: '주민 편지 한 통',
        sub: s.judgments.complaint ? '판단 완료' : '새 편지', active: ctx.right === 'complaint', onclick: () => openLetter(null, 'complaint'),
      }));
    }

    // 시청 편지 한 통 (교사가 직접 씀)
    if (!s.cityLetter) {
      bar.append(bitem({ cls: 'city idle', ico: 'mail', title: '시청 편지', sub: s.versions.first ? '선생님이 쓰는 중' : '1차 수정 뒤에 와요', onclick: () => toast('시청 편지는 선생님이 화면을 보고 직접 써 줘요.') }));
    } else {
      bar.append(bitem({
        cls: `city ${s.judgments.city ? 'done' : ''}`, ico: s.judgments.city ? 'check' : 'mail', title: '시청 편지 한 통',
        sub: s.judgments.city ? '판단 완료' : '새 편지', active: ctx.right === 'city', onclick: () => openLetter(null, 'city'),
      }));
    }

    const usedNow = v.projects.filter((p) => ctx.working.includes(p.id)).reduce((a, p) => a + p.cost, 0);
    bar.append(bitem({ cls: 'work', ico: 'tool', title: '마을 고치기', sub: `도토리 ${usedNow} / ${v.limit} · 실행해 보기`, active: ctx.left, onclick: () => (ctx.left ? closeWork() : openWork()) }));

    if (s.versions.final) {
      bar.append(bitem({ cls: 'done', ico: 'compare', title: '최종본 저장 완료', sub: '초기 · 1차 · 최종 나란히 보기', onclick: () => ctx.openCompare() }));
    } else if (s.judgments.complaint && s.judgments.city) {
      bar.append(bitem({ cls: canEdit ? 'go' : 'idle', ico: 'save', title: '최종본 저장하기', sub: '다시 고치고 실행한 뒤 저장해요', onclick: () => openWork() }));
    } else {
      bar.append(bitem({ ico: 'lock', title: '최종본 저장', sub: '두 편지를 판단하면 열려요', locked: true }));
    }
  }

  function paintTop() {
    const key = stepKey();
    clear(hint).append(canEdit ? HINTS[key] || '' : '구경하는 화면이에요 · 편지와 실행 기록을 볼 수 있어요');
    clear(sheetBtn).append('판단 기록지', h('span', { class: 'count' }, `${judged()} / 2`));
  }

  function followHint() {
    const key = stepKey();
    if (!canEdit) return;
    if (key === 'letter') openLetter(v.firstLetter.residentId, 'first');
    else if (key === 'run' || key === 'first' || key === 'final') openWork();
    else if (key === 'problem' || key === 'recheck' || key === 'waitTeacher') openRight('first');
    else if (key === 'visit') visit();
    else if (key === 'judgeComplaint') openLetter(null, 'complaint');
    else if (key === 'judgeCity') openLetter(null, 'city');
    else if (key === 'done') ctx.openCompare();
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

  /** 기록지 내용을 저장한다. 실패하면 알리고 false */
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

  function setShift() {
    const frac = (Math.min(430, window.innerWidth * 0.36) + 28) / Math.max(1, window.innerWidth);
    if (scene.ok) scene.pad = { l: ctx.left ? frac : 0, r: ctx.right ? frac : 0 };
    hint.parentElement.classList.toggle('hidden', ctx.left && window.innerWidth < 1180);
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
  function openWork() {
    ctx.left = true;
    if (ctx.right && window.innerWidth < 1500) { ctx.right = null; rightEl.classList.add('hidden'); }
    leftEl.classList.remove('hidden');
    setShift();
    paint();
  }
  function closeWork() {
    ctx.left = false;
    leftEl.classList.add('hidden');
    setShift();
    paint();
  }

  // ── AI 주민의 방문 (4차시)
  async function visit() {
    if (!canEdit) return;
    const steps = ['바뀐 마을을 살펴보는 중', '할 수 있는 행동 가운데 하나를 고르는 중', '겪은 일을 편지로 쓰는 중', '편지를 실행 기록과 맞춰 보는 중'];
    const rows = steps.map((t) => h('div', null, h('span', { class: 'spin dark', style: { visibility: 'hidden' } }), t));
    const m = modal({
      title: 'AI 주민이 1차 수정본을 이용하고 있어요', size: 'narrow',
      body: h('div', { class: 'stack' },
        h('p', { class: 'muted' }, '시간과 거리는 시뮬레이터가 계산해요. AI 주민은 자기 목표에 맞는 행동을 고르고, 겪은 일을 들려줘요.'),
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
      if (st !== beforeStatus && (st === 'ok' || st === 'rechecked')) toast('선생님이 문제와 근거를 확인했어요. 이제 마을을 고칠 수 있어요!', 'good');
      else if (st !== beforeStatus && st === 'recheck') toast('선생님이 다시 살펴볼 장면을 알려 줬어요.');
      else if (v.solve.cityLetter && !before.split('|')[1].includes('true')) toast('시청 편지 한 통이 도착했어요!', 'good');
      else if (complaintReady() && before.split('|')[2] === 'p') toast('주민 편지 한 통이 도착했어요!', 'good');
      const typing = document.activeElement && (rightEl.contains(document.activeElement) || leftEl.contains(document.activeElement));
      if (typing) { paintTop(); paintBar(); paintChips(); } else paint();
    } catch { /* 다음 번에 다시 */ }
  }, 5000);

  syncProps();
  paint();
  if (canEdit && stepKey() === 'letter') setTimeout(() => toast('우체통을 눌러 첫 편지를 읽어 보세요'), 600);

  return () => {
    clearInterval(timer);
    scene.dispose();
  };
}
