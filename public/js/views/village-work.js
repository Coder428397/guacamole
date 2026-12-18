// 왼쪽 작업대 '마을 고치기' — 사업 켜기, 도토리, 실행, 저장. 그리고 조건표 · 나란히 보기.
import { get, post } from '../api.js';
import { h, clear, icon, toast, modal, toggle, acorn, busy, confirmBox, DECISION } from '../ui.js';
import { chosenOption, optionFacts } from '../sim.js';

const VIEW_NAME = { work: '고치는 중', initial: '초기 마을', first: '1차 수정본', final: '최종본' };

const costOf = (v, ids) => v.projects.filter((p) => ids.includes(p.id)).reduce((a, p) => a + p.cost, 0);
const confirmed = (v) => ['ok', 'rechecked'].includes(v.solve.problem.status);
const bothJudged = (v) => !!(v.solve.judgments.complaint && v.solve.judgments.city);

/** 지금 사업을 켜고 끌 수 있는가 — 안 되면 까닭을 돌려준다 */
function editBlock(ctx) {
  const v = ctx.v;
  if (!ctx.canEdit) return '이 마을을 맡은 모둠만 고칠 수 있어요.';
  if (!confirmed(v)) return '문제와 근거를 선생님께 확인받은 뒤에 고칠 수 있어요.';
  if (v.solve.complaint && !bothJudged(v)) return '주민 편지와 시청 편지를 판단한 뒤에 다시 고칠 수 있어요.';
  return '';
}

/** 실행 결과 한 사람 분 */
export function runRow(r, { base, showOthers = true } = {}) {
  const o = chosenOption(r);
  const row = h('div', { class: 'runrow' });
  row.append(h('div', { class: 'row' },
    h('span', { class: 'nm' }, r.name),
    r.by === 'ai' ? h('span', { class: 'tag purple' }, 'AI 주민이 고름') : null));
  row.append(h('div', { class: 'act' }, o ? o.label : '지금은 할 수 있는 행동이 없어요'));
  const facts = optionFacts(o, r);
  if (facts.length) row.append(h('div', { class: 'facts' }, facts.map((f) => h('span', { class: `fact ${/늦음/.test(f) ? 'late' : /남음/.test(f) ? 'ok' : ''}` }, f))));
  if (base) {
    const rb = base.residents.find((x) => x.id === r.id);
    const ob = rb ? chosenOption(rb) : null;
    if (ob && o && (ob.id !== o.id || ob.arrive !== o.arrive || ob.deadline !== o.deadline)) {
      row.append(h('div', { class: 'small muted', style: { marginTop: '6px' } }, `처음에는: ${ob.label}${optionFacts(ob, rb).length ? ` (${optionFacts(ob, rb).slice(-1)[0]})` : ''}`));
    } else if (ob && o) {
      row.append(h('div', { class: 'small muted', style: { marginTop: '6px' } }, '처음과 같은 행동이에요'));
    }
  }
  if (showOthers && r.options.length > 1) {
    const list = h('div', { class: 'optlist' });
    for (const opt of r.options) {
      if (o && opt.id === o.id) continue;
      list.append(h('div', { class: `opt ${opt.available ? '' : 'blocked'}` },
        h('i', null, opt.available ? '가능' : '못 함'),
        h('span', null, opt.label, opt.available && optionFacts(opt, r).length ? ` · ${optionFacts(opt, r).slice(-2).join(' · ')}` : '')));
    }
    if (list.children.length) row.append(h('details', { style: { marginTop: '6px' } }, h('summary', { class: 'small muted', style: { cursor: 'pointer', fontWeight: 800 } }, '고르지 않은 행동 보기'), list));
  }
  return row;
}

export function renderWork(ctx, el) {
  const v = ctx.v;
  const s = v.solve;
  const keepScroll = el.scrollTop;
  clear(el);
  if (!ctx.canEdit && ctx.view === 'work') ctx.view = s.versions.final ? 'final' : s.versions.first ? 'first' : 'initial';

  const card = h('div', { class: 'card pad' });
  card.append(h('div', { class: 'panel-h' }, h('h3', null, '마을 고치기'), h('small', null, `한도 ${v.limit}도토리`),
    h('button', { class: 'xbtn', 'aria-label': '닫기', onclick: () => ctx.closeWork() }, icon('x'))));

  // 판 고르기
  const vers = h('div', { class: 'vers' });
  const views = ctx.canEdit ? ['work', 'initial', 'first', 'final'] : ['initial', 'first', 'final'];
  for (const key of views) {
    const has = key === 'work' || key === 'initial' || !!s.versions[key];
    vers.append(h('button', {
      class: ctx.view === key ? 'on' : '', disabled: !has,
      onclick: () => { setView(ctx, key); renderWork(ctx, el); },
    }, VIEW_NAME[key]));
  }
  card.append(vers);

  const body = h('div', { class: 'stack', style: { marginTop: '14px' } });
  card.append(body);
  el.append(card);

  if (ctx.view === 'work') workBody(ctx, body, el);
  else savedBody(ctx, body, el);
  el.scrollTop = keepScroll;
}

function setView(ctx, key) {
  const v = ctx.v;
  ctx.view = key;
  if (key === 'work') ctx.showRun(v.solve.lastRun || v.solve.initialRun);
  else if (key === 'initial') ctx.showRun(v.solve.initialRun);
  else ctx.showRun(v.solve.versions[key] ? v.solve.versions[key].run : null);
  ctx.syncProps();
}

function workBody(ctx, body, el) {
  const v = ctx.v;
  const s = v.solve;
  const block = editBlock(ctx);
  const used = costOf(v, ctx.working);
  const over = used > v.limit;

  if (block) body.append(h('div', { class: 'note' }, block));

  // 사업 목록
  const list = h('div', { class: 'stack tight' });
  for (const p of v.projects) {
    const on = ctx.working.includes(p.id);
    list.append(h('div', { class: `proj ${on ? 'on' : ''}` },
      h('div', { class: 'grow' },
        h('b', null, p.name),
        h('small', null, p.sets.map((x) => `${x.name} → ${x.value}`).join(' / '))),
      acorn(p.cost),
      toggle(on, (val) => {
        ctx.working = val ? [...ctx.working, p.id] : ctx.working.filter((id) => id !== p.id);
        ctx.syncProps();
        ctx.paint();
      }, !!block)));
  }
  body.append(h('div', null, h('div', { class: 'lbl', style: { marginBottom: '6px' } }, '바꿀 수 있는 조건 (사업)'), list));

  // 도토리
  body.append(h('div', null,
    h('div', { class: 'row', style: { marginBottom: '5px' } },
      h('span', { class: 'lbl' }, '쓴 도토리'), h('span', { class: 'right' }, acorn(used, ` / ${v.limit}`)),
      h('span', { class: 'small muted' }, over ? `${used - v.limit} 넘음` : `${v.limit - used} 남음`)),
    h('div', { class: `budget ${over ? 'over' : ''}` }, h('i', { style: { width: `${Math.min(100, (used / Math.max(1, v.limit)) * 100)}%` } })),
    h('p', { class: 'small muted', style: { marginTop: '5px' } }, '사업을 끄면 도토리가 돌아와요. 저장한 판에 남은 사업비만 계산돼요.')));

  // 실행
  const runBtn = h('button', { class: 'btn teal block big', disabled: over, onclick: async (e) => {
    await busy(e.currentTarget, async () => {
      const out = await post(`/api/village/${ctx.zone}/run`, { projects: ctx.working });
      if (ctx.canEdit) ctx.apply((await get(`/api/village/${ctx.zone}`)).village, { keepDraft: true });
      ctx.showRun(out.run, { hop: true });
      renderWork(ctx, el);
    });
  } }, icon('play', 18), ctx.working.length ? '이 조건으로 마을 실행' : '초기 마을 실행');
  body.append(runBtn);

  const run = s.lastRun;
  const fresh = run && sameSet(run.projects, ctx.working);
  if (run) {
    body.append(h('div', null,
      h('div', { class: 'row', style: { marginBottom: '6px' } },
        h('span', { class: 'lbl' }, '실행 결과'),
        fresh ? null : h('span', { class: 'small', style: { color: 'var(--coral-d)', fontWeight: 800 } }, '사업을 바꿨어요 · 다시 실행해 보세요')),
      h('div', { class: 'stack tight', style: { opacity: fresh ? 1 : 0.55 } },
        run.residents.map((r) => runRow(r, { base: run.projects.length ? s.initialRun : null })))));
  } else {
    body.append(h('p', { class: 'small muted' }, '실행하면 주민들이 각자 한 행동과 걸린 시간이 여기에 나와요.'));
  }

  // 저장
  if (ctx.canEdit) {
    if (!s.complaint) {
      body.append(h('button', {
        class: 'btn coral block', disabled: !!block || !ctx.working.length || over,
        onclick: (e) => save(ctx, 'first', e.currentTarget, el),
      }, icon('save', 18), s.versions.first ? '1차 수정본 다시 저장' : '1차 수정본으로 저장'));
      if (!block && !ctx.working.length) body.append(h('p', { class: 'small muted center' }, '사업을 하나 이상 켜야 1차 수정본으로 저장할 수 있어요.'));
    } else if (bothJudged(v)) {
      body.append(h('button', {
        class: 'btn coral block', disabled: over,
        onclick: (e) => save(ctx, 'final', e.currentTarget, el),
      }, icon('save', 18), s.versions.final ? '최종본 다시 저장' : '최종본으로 저장'));
    }
  }
  if (s.versions.first) body.append(h('button', { class: 'btn sm block', onclick: () => ctx.openCompare() }, icon('compare', 16), '초기 · 1차 · 최종 나란히 보기'));
}

async function save(ctx, which, button, el) {
  const name = which === 'first' ? '1차 수정본' : '최종본';
  const cost = costOf(ctx.v, ctx.working);
  if (!(await confirmBox(`지금 켜 둔 사업(${cost}도토리)을 ${name}으로 저장할까요?${which === 'first' ? '\n저장한 뒤 AI 주민이 이 마을을 이용해 봐요.' : ''}`, { ok: '저장하기' }))) return;
  await busy(button, async () => {
    const out = await post(`/api/village/${ctx.zone}/save`, { which, projects: ctx.working });
    ctx.apply(out.village, { keepDraft: true });
    ctx.showRun(out.village.solve.versions[which].run, { hop: true });
    toast(`${name}을 저장했어요.`, 'good');
    renderWork(ctx, el);
  });
}

function sameSet(a, b) {
  return a.length === b.length && a.every((x) => b.includes(x));
}

function savedBody(ctx, body, el) {
  const v = ctx.v;
  const s = v.solve;
  const key = ctx.view;
  const ver = key === 'initial' ? { projects: [], cost: 0, run: s.initialRun, savedAt: null } : s.versions[key];
  if (!ver || !ver.run) {
    body.append(h('p', { class: 'muted' }, key === 'initial' ? '아직 초기 마을을 실행하지 않았어요.' : '아직 저장하지 않았어요.'));
    if (key === 'initial' && ctx.canEdit) body.append(h('button', { class: 'btn teal block', onclick: () => { ctx.working = []; ctx.view = 'work'; ctx.syncProps(); renderWork(ctx, el); } }, '초기 마을 실행하러 가기'));
    return;
  }
  const projects = v.projects.filter((p) => ver.projects.includes(p.id));
  body.append(h('div', null,
    h('div', { class: 'lbl', style: { marginBottom: '6px' } }, '이 판에서 켠 사업'),
    projects.length
      ? h('div', { class: 'stack tight' }, projects.map((p) => h('div', { class: 'proj on' }, h('div', { class: 'grow' }, h('b', null, p.name), h('small', null, p.sets.map((x) => `${x.name} → ${x.value}`).join(' / '))), acorn(p.cost))))
      : h('p', { class: 'muted small' }, '아무것도 바꾸지 않은 처음 그대로의 마을이에요.')));
  if (key !== 'initial') body.append(h('div', { class: 'row' }, h('span', { class: 'lbl' }, '쓴 도토리'), h('span', { class: 'right' }, acorn(ver.cost, ` / ${v.limit}`))));
  body.append(h('div', null,
    h('div', { class: 'lbl', style: { marginBottom: '6px' } }, '실행 기록'),
    h('div', { class: 'stack tight' }, ver.run.residents.map((r) => runRow(r, { base: key === 'initial' ? null : s.initialRun })))));
  if (ctx.canEdit && !editBlock(ctx) && key !== 'initial') {
    body.append(h('button', { class: 'btn block', onclick: () => { ctx.working = [...ver.projects]; ctx.view = 'work'; ctx.syncProps(); ctx.paint(); } }, '이 판에서 이어서 고치기'));
  }
  body.append(h('button', { class: 'btn sm block', onclick: () => ctx.openCompare() }, icon('compare', 16), '초기 · 1차 · 최종 나란히 보기'));
}

// ───────────────────────── 조건표 ─────────────────────────

export function openConditions(ctx) {
  const v = ctx.v;
  const now = ctx.shownRun ? Object.fromEntries(ctx.shownRun.conditions.map((c) => [c.id, c])) : {};
  const t = h('table', { class: 't' }, h('tr', null, h('th', null, '마을 조건'), h('th', null, '처음'), h('th', null, '지금 화면'), h('th', null, '')));
  for (const c of v.conditions) {
    const cur = now[c.id];
    t.append(h('tr', null,
      h('td', null, h('b', null, c.name)),
      h('td', null, c.shown),
      h('td', null, cur && cur.changed ? h('span', { class: 'changed' }, cur.shown) : h('span', { class: 'muted' }, '그대로')),
      h('td', null, h('span', { class: `tag ${c.kind === 'real' ? 'real' : 'assumed'}` }, c.kind === 'real' ? '실제 자료에서' : '수업용 가정'))));
  }
  const pt = h('table', { class: 't' }, h('tr', null, h('th', null, '바꿀 수 있는 조건 (사업)'), h('th', null, '무엇이 바뀌나'), h('th', null, '비용')));
  for (const p of v.projects) {
    pt.append(h('tr', null, h('td', null, h('b', null, p.name)), h('td', null, p.sets.map((x) => `${x.name} → ${x.value}`).join(' / ')), h('td', { class: 'num' }, acorn(p.cost))));
  }
  const people = h('div', { class: 'stack tight' }, v.residents.map((r) => h('div', { class: 'runrow' }, h('span', { class: 'nm' }, r.name), h('div', { class: 'small', style: { marginTop: '3px' } }, r.profile))));
  modal({
    title: `${v.name} 조건표`, size: '',
    body: h('div', { class: 'stack', style: { gap: '18px' } },
      h('div', { class: 'note' }, '거리, 시각, 비용은 수업을 위해 정한 값이에요. 실제 지역을 예측하는 모형이 아니에요. 근거를 적을 때는 이 표의 값과 실행 기록을 써요.'),
      t,
      h('div', null, h('div', { class: 'lbl', style: { marginBottom: '6px' } }, '이 마을의 주민'), people),
      pt,
      h('div', { class: 'row' }, h('span', { class: 'lbl' }, '이 마을의 도토리 한도'), acorn(v.limit), h('span', { class: 'small muted' }, '도토리시 전체 예산은 100도토리예요.'))),
  });
}

// ───────────────────────── 나란히 보기 (5차시 시연) ─────────────────────────

export function openCompare(ctx) {
  const v = ctx.v;
  const s = v.solve;
  const cols = [
    { key: 'initial', name: '초기 마을', ver: s.initialRun ? { projects: [], cost: 0, run: s.initialRun } : null },
    { key: 'first', name: '1차 수정본', ver: s.versions.first },
    { key: 'final', name: '최종본', ver: s.versions.final },
  ];
  const t = h('table', { class: 't' });
  let m = null;
  t.append(h('tr', null, h('th', null, ''), cols.map((c) => h('th', { style: { fontSize: '15px', color: 'var(--ink)' } }, c.name))));
  t.append(h('tr', null, h('td', { class: 'muted small' }, '켠 사업'), cols.map((c) => h('td', null, !c.ver ? h('span', { class: 'muted' }, '아직 없음')
    : c.ver.projects.length ? h('div', { class: 'stack tight' }, v.projects.filter((p) => c.ver.projects.includes(p.id)).map((p) => h('div', null, p.name, ' ', acorn(p.cost))))
      : h('span', { class: 'muted' }, '없음')))));
  t.append(h('tr', null, h('td', { class: 'muted small' }, '쓴 도토리'), cols.map((c) => h('td', { class: 'num' }, c.ver ? acorn(c.ver.cost, ` / ${v.limit}`) : ''))));
  for (const r of v.residents) {
    t.append(h('tr', null, h('td', null, h('b', null, r.name)), cols.map((c) => {
      if (!c.ver || !c.ver.run) return h('td', null, '');
      const rr = c.ver.run.residents.find((x) => x.id === r.id);
      const o = rr ? chosenOption(rr) : null;
      return h('td', null, h('div', null, o ? o.label : '-'),
        h('div', { class: 'facts', style: { marginTop: '4px' } }, optionFacts(o, rr || {}).map((f) => h('span', { class: `fact ${/늦음/.test(f) ? 'late' : /남음/.test(f) ? 'ok' : ''}` }, f))));
    })));
  }
  t.append(h('tr', null, h('td', null, ''), cols.map((c) => h('td', null, c.ver && c.ver.run
    ? h('button', { class: 'btn sm', onclick: () => { ctx.view = c.key; ctx.showRun(c.ver.run, { hop: true }); ctx.syncProps(); if (ctx.left) ctx.paint(); m.close(); } }, icon('eye', 16), '마을 화면에 보이기')
    : ''))));

  const j = (which, name) => {
    const x = s.judgments[which];
    return h('div', { class: 'runrow' }, h('div', { class: 'row' }, h('span', { class: 'nm' }, name), x ? h('span', { class: 'tag teal' }, DECISION[x.decision]) : h('span', { class: 'tag line' }, '아직 판단 전')),
      x ? h('div', { class: 'small', style: { marginTop: '4px' } }, x.reason) : null);
  };
  m = modal({
    title: '초기 마을 · 1차 수정본 · 최종본', size: 'wide',
    body: h('div', { class: 'stack', style: { gap: '16px' } },
      h('div', { class: 'note teal' }, '시연 순서: ① 편지와 화면에서 문제를 찾은 근거 → ② 처음 바꾼 부분과 주민이 이용한 결과 → ③ 두 편지 가운데 반영한 것과 조정한 것 → ④ 한 주민의 문제가 줄어든 장면과, 다른 입장에서 아직 남은 부담'),
      h('div', { style: { overflowX: 'auto' } }, t),
      h('div', { class: 'grid2' }, j('complaint', '주민 편지에 대한 판단'), j('city', '시청 편지에 대한 판단')),
      s.second.remaining ? h('div', { class: 'runrow' }, h('span', { class: 'nm' }, '아직 남은 불편과 그 영향을 받는 사람'), h('div', { style: { marginTop: '4px' } }, s.second.remaining)) : null),
  });
}
