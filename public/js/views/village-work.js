// 왼쪽 패널 '마을 고치기' — 사업 켜기, 도토리, 실행, 저장. 그리고 조건표 · 나란히 보기.
import { get, post } from '../api.js';
import { h, clear, icon, toast, modal, toggle, acorn, busy, confirmBox, DECISION, villageName } from '../ui.js';
import { chosenOption, optionFacts } from '../sim.js';

const costOf = (v, ids) => v.projects.filter((p) => ids.includes(p.id)).reduce((a, p) => a + p.cost, 0);
const confirmed = (v) => ['ok', 'rechecked'].includes(v.solve.problem.status);
const bothJudged = (v) => !!(v.solve.judgments.complaint && v.solve.judgments.city);
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
/** 처음(초기 마을)과 행동이 달라진 주민 수 */
function changedCount(run, base) {
  if (!run || !base) return 0;
  return run.residents.filter((r) => { const b = base.residents.find((x) => x.id === r.id); return b && (b.chosenId !== r.chosenId); }).length;
}
const factClass = (f) => (/늦음/.test(f) ? 'late' : /남음/.test(f) ? 'ok' : '');

/** 지금 사업을 켜고 끌 수 있는가 — 안 되면 까닭을 돌려준다 */
function editBlock(ctx) {
  const v = ctx.v;
  if (!ctx.canEdit) return '';   // 구경하는 화면: 저장 없이 자유롭게 켜 보고 실행해 볼 수 있다
  if (!confirmed(v)) return '문제를 선생님께 확인받은 뒤에 고칠 수 있어요.';
  if (v.solve.complaint && !bothJudged(v)) return '주민 편지와 시청 편지를 판단한 뒤에 다시 고칠 수 있어요.';
  return '';
}

/** 실행 결과 한 사람 분: 이름, 한 행동, 걸린 시간 같은 사실 */
export function runRow(r, { base, showOthers = true } = {}) {
  const o = chosenOption(r);
  const row = h('div', { class: 'runrow' });
  row.append(h('div', { class: 'row' },
    h('span', { class: 'nm' }, r.name),
    r.by === 'ai' ? h('span', { class: 'tag purple' }, 'AI 주민이 고름') : null));
  row.append(h('div', { class: 'act' }, o ? o.label : '지금은 할 수 있는 행동이 없어요'));
  const facts = optionFacts(o, r);
  if (facts.length) row.append(h('div', { class: 'facts' }, facts.map((f) => h('span', { class: `fact ${factClass(f)}` }, f))));
  if (base) {
    const rb = base.residents.find((x) => x.id === r.id);
    const ob = rb ? chosenOption(rb) : null;
    if (ob && o && (ob.id !== o.id || ob.arrive !== o.arrive || ob.deadline !== o.deadline)) {
      const last = optionFacts(ob, rb).slice(-1)[0];
      row.append(h('div', { class: 'was' }, `처음에는: ${ob.label}${last ? ` (${last})` : ''}`));
    } else if (ob && o) {
      row.append(h('div', { class: 'was' }, '처음과 같아요'));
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
    if (list.children.length) row.append(h('details', null, h('summary', null, '고르지 않은 행동 보기'), list));
  }
  return row;
}

export function renderWork(ctx, el) {
  const v = ctx.v;
  const s = v.solve;
  const old = el.querySelector('.side-scroll');
  const keepScroll = old ? old.scrollTop : 0;
  clear(el);
  const scroll = h('div', { class: 'side-scroll' });
  const foot = h('div', { class: 'card side-foot' });
  el.append(scroll, foot);

  const block = editBlock(ctx);
  const used = costOf(v, ctx.working);
  const over = used > v.limit;
  const which = s.complaint ? 'final' : 'first';   // 주민이 다녀간 뒤에는 두 번째 수정(최종본) 차례
  const name = which === 'first' ? '1차 수정본' : '최종본';
  const rerender = () => renderWork(ctx, el);

  // ── 사업 고르기
  const card = h('div', { class: 'card pad' });
  card.append(h('div', { class: 'panel-h' }, h('h3', null, ctx.canEdit ? '마을 고치기' : '마을 실행해 보기'),
    h('button', { class: 'xbtn', 'aria-label': '닫기', onclick: () => ctx.closeWork() }, icon('x'))));
  if (block) card.append(h('div', { class: 'note', style: { marginBottom: '12px' } }, block));
  card.append(
    h('div', { class: 'row', style: { marginBottom: '6px' } },
      h('span', { class: 'lbl' }, '쓴 도토리'), acorn(used, ` / ${v.limit}`),
      h('span', { class: `small right ${over ? 'overtext' : 'muted'}` }, over ? `${used - v.limit} 넘었어요` : `${v.limit - used} 남음`)),
    h('div', { class: `budget ${over ? 'over' : ''}` }, h('i', { style: { width: `${Math.min(100, (used / Math.max(1, v.limit)) * 100)}%` } })));

  const list = h('div', { class: 'stack tight', style: { marginTop: '14px' } });
  for (const p of v.projects) {
    const on = ctx.working.includes(p.id);
    const flip = (val) => {
      ctx.working = val ? [...ctx.working, p.id] : ctx.working.filter((id) => id !== p.id);
      ctx.syncProps();
      ctx.paint();
    };
    // 줄 어디를 눌러도 켜고 끌 수 있다
    list.append(h('div', { class: `proj ${on ? 'on' : ''} ${block ? 'off' : ''}`, onclick: (e) => { if (!block && !e.target.closest('.switch')) flip(!on); } },
      h('div', { class: 'grow' },
        h('b', null, p.name),
        h('small', null, p.sets.map((x) => `${x.name} → ${x.value}`).join(' / '))),
      acorn(p.cost),
      toggle(on, flip, !!block)));
  }
  card.append(list);
  scroll.append(card);

  // ── 실행 결과
  const run = ctx.canEdit ? s.lastRun : ctx.tryRun;
  const fresh = run && sameSet(run.projects, ctx.working);
  const res = h('div', { class: 'card pad' });
  res.append(h('div', { class: 'panel-h' }, h('h3', null, '실행 결과'),
    run && !fresh ? h('small', { class: 'overtext' }, '사업을 바꿨어요 · 다시 실행해 보세요') : null));
  const base = s.initialRun || ctx.tryBase;
  if (run && fresh && run.projects.length && base) {
    const n = changedCount(run, base);
    res.append(h('div', { class: `note ${n ? 'teal' : ''}`, style: { marginBottom: '10px' } }, n ? `주민 ${n}명의 행동이 처음과 달라졌어요.` : '주민들의 행동이 처음과 같아요.'));
  }
  if (run) res.append(h('div', { class: 'stack tight', style: { opacity: fresh ? 1 : 0.5 } }, run.residents.map((r) => runRow(r, { base: run.projects.length ? base : null }))));
  else res.append(h('p', { class: 'muted' }, '실행하면 주민들이 한 행동과 걸린 시간이 여기에 나와요.'));
  scroll.append(res);

  // ── 아래에 늘 보이는 단추: 실행 · 저장
  const canSave = ctx.canEdit && !block && !over && (which === 'final' || ctx.working.length > 0);
  const why = !ctx.canEdit ? (over ? '도토리가 한도를 넘었어요. 사업을 하나 꺼 주세요.' : '구경하는 화면이에요. 켜 보고 실행해도 저장되지 않아요.') : block ? '' : over ? '도토리가 한도를 넘었어요. 사업을 하나 꺼 주세요.'
    : which === 'first' && !ctx.working.length ? '사업을 하나 이상 켜면 저장할 수 있어요.' : '';
  if (why) foot.append(h('p', { class: 'foot-hint' }, why));
  foot.append(h('div', { class: 'row' },
    h('button', { class: `btn big grow ${ctx.canEdit ? '' : 'teal'}`, disabled: over, onclick: async (e) => {
      await busy(e.currentTarget, async () => {
        if (!ctx.canEdit && !ctx.tryBase) ctx.tryBase = (await post(`/api/village/${ctx.zone}/run`, { projects: [] })).run;
        const out = await post(`/api/village/${ctx.zone}/run`, { projects: ctx.working });
        if (ctx.canEdit) ctx.apply((await get(`/api/village/${ctx.zone}`)).village, { keepDraft: true });
        else ctx.tryRun = out.run;
        ctx.showRun(out.run, { hop: true });
        const n = changedCount(out.run, ctx.v.solve.initialRun || ctx.tryBase);
        toast(!ctx.working.length ? '초기 마을을 실행했어요. 실행 결과를 봐요.' : n ? `실행했어요. 주민 ${n}명의 행동이 달라졌어요.` : '실행했어요. 주민들의 행동은 처음과 같아요.', n ? 'good' : '');
        ctx.justRan = true;
        rerender();
      });
    } }, icon('play', 18), '실행해 보기'),
    ctx.canEdit ? h('button', { class: 'btn coral big grow', disabled: !canSave, onclick: (e) => save(ctx, which, e.currentTarget) },
      icon('save', 18), `${name}${s.versions[which] ? ' 다시' : ''} 저장`) : null));
  if (ctx.justRan) {
    // 방금 실행했으면 결과가 보이도록 패널을 내리고 잠깐 강조한다
    ctx.justRan = false;
    res.classList.add('flash');
    scroll.scrollTop = keepScroll;
    requestAnimationFrame(() => scroll.scrollTo({ top: res.offsetTop - scroll.offsetTop - 4, behavior: 'smooth' }));
  } else scroll.scrollTop = keepScroll;
}

async function save(ctx, which, button) {
  const name = which === 'first' ? '1차 수정본' : '최종본';
  const cost = costOf(ctx.v, ctx.working);
  const ask = which === 'first'
    ? `지금 켜 둔 사업(${cost}도토리)을 1차 수정본으로 저장할까요?\n저장하면 시청 편지가 바로 오고, AI 주민이 이 마을을 이용해 볼 수 있어요.`
    : `지금 켜 둔 사업(${cost}도토리)을 최종본으로 저장할까요?`;
  if (!(await confirmBox(ask, { ok: '저장하기' }))) return;
  await busy(button, async () => {
    const out = await post(`/api/village/${ctx.zone}/save`, { which, projects: ctx.working });
    ctx.apply(out.village, { keepDraft: true });
    ctx.closeWork();
    ctx.showRun(out.village.solve.versions[which].run, { hop: true });
    toast(which === 'first' ? '1차 수정본을 저장했어요. 이제 AI 주민이 이용해 볼 차례예요.' : '최종본을 저장했어요!', 'good');
    if (which === 'final') ctx.openCompare();
    else ctx.requestCity();   // 시청 편지는 기다리지 않고 바로 받는다
  });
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
  const pt = h('table', { class: 't' }, h('tr', null, h('th', null, '바꿀 수 있는 것 (사업)'), h('th', null, '무엇이 바뀌나'), h('th', null, '비용')));
  for (const p of v.projects) {
    pt.append(h('tr', null, h('td', null, h('b', null, p.name)), h('td', null, p.sets.map((x) => `${x.name} → ${x.value}`).join(' / ')), h('td', { class: 'num' }, acorn(p.cost))));
  }
  const people = h('div', { class: 'stack tight' }, v.residents.map((r) => h('div', { class: 'runrow' }, h('span', { class: 'nm' }, r.name), h('div', { class: 'act' }, r.profile))));
  modal({
    title: `${villageName(v)} 조건표`, size: '',
    body: h('div', { class: 'stack', style: { gap: '20px' } },
      h('div', null, h('h4', { class: 'h4' }, '이 마을의 주민'), people),
      h('div', null, h('h4', { class: 'h4' }, '마을 조건'), h('div', { class: 'tablewrap' }, t)),
      h('div', null, h('h4', { class: 'h4' }, '사업', h('span', { class: 'right small muted' }, '이 마을의 한도 ', acorn(v.limit))), h('div', { class: 'tablewrap' }, pt)),
      h('p', { class: 'small muted' }, '거리, 시각, 비용은 수업을 위해 정한 값이에요. 실제 지역을 예측하는 모형이 아니에요.')),
  });
}

// ───────────────────────── 나란히 보기 (시연) ─────────────────────────

export function openCompare(ctx) {
  const v = ctx.v;
  const s = v.solve;
  const cols = [
    { key: 'initial', name: '초기 마을', ver: s.initialRun ? { projects: [], cost: 0, run: s.initialRun } : null },
    { key: 'first', name: '1차 수정본', ver: s.versions.first },
    { key: 'final', name: '최종본', ver: s.versions.final },
  ];
  const t = h('table', { class: 't compare' });
  let m = null;
  t.append(h('tr', null, h('th', null, ''), cols.map((c) => h('th', { class: 'colname' }, c.name))));
  t.append(h('tr', null, h('td', { class: 'muted' }, '켠 사업'), cols.map((c) => h('td', null, !c.ver ? h('span', { class: 'muted' }, '아직 없음')
    : c.ver.projects.length ? h('div', { class: 'stack tight' }, v.projects.filter((p) => c.ver.projects.includes(p.id)).map((p) => h('div', null, p.name, ' ', acorn(p.cost))))
      : h('span', { class: 'muted' }, '없음')))));
  t.append(h('tr', null, h('td', { class: 'muted' }, '쓴 도토리'), cols.map((c) => h('td', { class: 'num' }, c.ver ? acorn(c.ver.cost, ` / ${v.limit}`) : ''))));
  for (const r of v.residents) {
    t.append(h('tr', null, h('td', null, h('b', null, r.name)), cols.map((c) => {
      if (!c.ver || !c.ver.run) return h('td', null, '');
      const rr = c.ver.run.residents.find((x) => x.id === r.id);
      const o = rr ? chosenOption(rr) : null;
      return h('td', null, h('div', null, o ? o.label : '-'),
        h('div', { class: 'facts' }, optionFacts(o, rr || {}).map((f) => h('span', { class: `fact ${factClass(f)}` }, f))));
    })));
  }
  t.append(h('tr', null, h('td', null, ''), cols.map((c) => h('td', null, c.ver && c.ver.run
    ? h('button', { class: 'btn sm', onclick: () => { m.close(); ctx.showVersion(c.key); } }, icon('eye', 16), '마을에서 보기')
    : ''))));

  const j = (which, name) => {
    const x = s.judgments[which];
    return h('div', { class: 'runrow' }, h('div', { class: 'row' }, h('span', { class: 'nm' }, name), x ? h('span', { class: 'tag teal' }, DECISION[x.decision]) : h('span', { class: 'tag line' }, '아직 판단 전')),
      x ? h('div', { class: 'act' }, x.reason) : null);
  };
  m = modal({
    title: '초기 마을 · 1차 수정본 · 최종본', size: 'wide',
    body: h('div', { class: 'stack', style: { gap: '18px' } },
      h('div', { class: 'tablewrap' }, t),
      s.complaint || s.cityLetter ? h('div', { class: 'grid2' }, j('complaint', '주민 편지에 대한 판단'), j('city', '시청 편지에 대한 판단')) : null),
  });
}
