// 편지 확인 화면(편지지)과 오른쪽 패널(편지 + 문제 찾기 / 우리 모둠의 판단) — 목업 3·4번
import { get, post } from '../api.js';
import { h, clear, icon, toast, modal, field, input, textarea, busy, DECISION } from '../ui.js';
import { chosenOption, optionFacts } from '../sim.js';
import { runRow } from './village-work.js';

/** 시청 편지를 누가 썼는지 (숨기지 않고 그대로 적는다) */
const CITY_SRC = { ai: 'AI가 1차 수정본의 실행 기록을 보고 쓴 질문이에요', rule: '1차 수정본의 실행 기록으로 자동으로 만든 질문이에요', teacher: '선생님이 화면을 보고 직접 쓴 편지예요' };
const CITY_TAG = { ai: 'AI가 1차 수정본을 보고 쓴 질문', rule: '자동으로 만든 질문', teacher: '선생님이 화면을 보고 쓴 질문' };
const TITLE = { first: '첫 편지', complaint: '주민 편지', city: '시청 편지' };
const confirmed = (v) => ['ok', 'rechecked'].includes(v.solve.problem.status);
const arrived = (v, kind) => (kind === 'complaint' ? !!(v.solve.complaint && !v.solve.complaint.pending) : kind === 'city' ? !!v.solve.cityLetter : true);

function letterPages(ctx, kind) {
  const v = ctx.v;
  const to = `${v.solverGroup}모둠 친구들에게,`;
  if (kind === 'first') {
    const sender = v.residents.find((r) => r.id === v.firstLetter.residentId);
    return [{ hello: to, body: v.firstLetter.text, bye: `${v.name} ${sender ? sender.name : '주민'} 드림`, src: '제작 모둠이 AI 주민과 함께 쓰고, 선생님이 검토한 편지예요' }];
  }
  if (kind === 'complaint') {
    const c = v.solve.complaint;
    const src = c.source === 'ai' ? 'AI 주민이 쓴 편지 · 실행 기록과 대조를 마쳤어요' : '연결이 끊겨 선생님이 확인한 대체 편지예요';
    return c.parts.map((p) => ({ hello: to, body: p.changed, sub: p.still, bye: `${v.name} ${p.name} 드림`, src }));
  }
  return [{ hello: `${v.solverGroup}모둠에게,`, body: v.solve.cityLetter.text, bye: '도토리 시청 드림', src: CITY_SRC[v.solve.cityLetter.source] || CITY_SRC.teacher }];
}

/** 편지 확인 화면 — 편지지 한 장씩 넘겨 읽는다 */
export function openPaper(ctx, kind, page = 0) {
  const pages = letterPages(ctx, kind);
  let i = Math.min(Math.max(0, page), pages.length - 1);
  const layer = document.getElementById('layer');
  const veil = h('div', { class: 'veil' });
  const wrap = h('div', { style: { position: 'relative' } });
  veil.append(wrap);

  const close = () => { document.removeEventListener('keydown', onKey); veil.remove(); };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowRight' && i < pages.length - 1) { i++; draw(); }
    if (e.key === 'ArrowLeft' && i > 0) { i--; draw(); }
  };

  function draw() {
    const p = pages[i];
    clear(wrap);
    const paper = h('div', { class: 'paper' },
      pages.length > 1 ? h('div', { class: 'pageno' }, `${i + 1}/${pages.length}`) : null,
      h('div', { class: 'hello' }, p.hello),
      h('div', { class: 'body' }, p.body, p.sub ? h('span', { class: 'sub' }, p.sub) : null),
      h('div', { class: 'bye' }, p.bye),
      h('div', { class: 'srcline' }, p.src));
    if (pages.length > 1) {
      paper.append(
        h('button', { class: 'paper-nav prev', disabled: i === 0, 'aria-label': '앞 장', onclick: () => { i--; draw(); } }, icon('back', 22, 2.6)),
        h('button', { class: 'paper-nav next', disabled: i === pages.length - 1, 'aria-label': '다음 장', onclick: () => { i++; draw(); } }, icon('next', 22, 2.6)));
    }
    // 다 읽은 뒤에 갈 곳: 첫 편지는 문제 찾기, 나머지는 판단하기
    const judged = kind !== 'first' && ctx.v.solve.judgments[kind];
    const nextText = !ctx.canEdit ? '옆에 펼쳐 두기 →'
      : kind === 'first' ? (confirmed(ctx.v) ? '옆에 펼쳐 두기 →' : '문제 찾으러 가기 →')
        : judged ? '옆에 펼쳐 두기 →' : '판단하러 가기 →';
    wrap.append(paper, h('div', { class: 'paper-actions' },
      h('button', { class: 'btn', onclick: close }, '편지 접기'),
      pages.length > 1 && i < pages.length - 1
        ? h('button', { class: 'btn teal', onclick: () => { i++; draw(); } }, '다음 장 읽기 →')
        : h('button', { class: 'btn coral', onclick: () => { close(); ctx.openRight(kind); } }, nextText)));
  }

  veil.addEventListener('mousedown', (e) => { if (e.target === veil) close(); });
  document.addEventListener('keydown', onKey);
  draw();
  layer.append(veil);
}

// ───────────────────────── 오른쪽 패널 ─────────────────────────

export function renderRight(ctx, el) {
  const v = ctx.v;
  // 열려던 편지가 아직 없으면 있는 편지로 바꾸거나 닫는다
  if (ctx.right !== 'first' && !arrived(v, ctx.right)) {
    const other = ctx.right === 'complaint' ? 'city' : 'complaint';
    if (arrived(v, other)) ctx.right = other;
    else { ctx.right = null; el.classList.add('hidden'); return; }
  }
  const kind = ctx.right;
  // 같은 편지를 다시 그릴 때만 보던 자리를 지킨다
  const old = el.querySelector('.side-scroll');
  const keepScroll = old && el.dataset.kind === kind ? old.scrollTop : 0;
  el.dataset.kind = kind;
  clear(el);
  const scroll = h('div', { class: 'side-scroll' });
  const foot = h('div', { class: 'card side-foot' });
  el.append(scroll, foot);

  if (kind !== 'first') scroll.append(letterTabs(ctx, kind));
  scroll.append(letterCard(ctx, kind));
  if (kind === 'first') problemPart(ctx, scroll, foot);
  else judgePart(ctx, kind, scroll, foot);
  if (!foot.childNodes.length) foot.remove();
  scroll.scrollTop = keepScroll;
}

/** 주민 편지 ↔ 시청 편지 바꿔 보기 */
function letterTabs(ctx, kind) {
  const s = ctx.v.solve;
  return h('div', { class: 'lettertabs' }, ['complaint', 'city'].map((k) => {
    const ok = arrived(ctx.v, k);
    return h('button', { class: `${k === kind ? 'on' : ''}`, disabled: !ok, onclick: () => ctx.openRight(k) },
      TITLE[k],
      h('small', { class: !ok ? '' : s.judgments[k] ? 'ok' : 'new' }, !ok ? '아직 안 왔어요' : s.judgments[k] ? '판단 완료' : '판단 전'));
  }));
}

function letterCard(ctx, kind) {
  const v = ctx.v;
  const card = h('div', { class: 'card lettercard' });
  const sender = v.residents.find((r) => r.id === v.firstLetter.residentId);
  const title = kind === 'first' ? `${sender ? sender.name : '주민'}의 첫 편지` : `${TITLE[kind]} 한 통`;
  card.append(
    h('button', { class: 'xbtn', style: { position: 'absolute', right: '8px', top: '14px', zIndex: 2 }, 'aria-label': '닫기', onclick: () => ctx.closeRight() }, icon('x')),
    h('div', { class: 'to' }, `${v.solverGroup}모둠 친구들에게`),
    h('h3', null, title),
    h('div', { class: 'stamp', style: { right: '50px' } }, h('i', null, icon('home', 18, 2.4)), 'SDG 11'));

  const sec = (tagClass, tagText, text, who) => h('div', { class: 'lsec' },
    who ? h('span', { class: 'who' }, who) : null,
    h('span', { class: `tag ${tagClass}` }, tagText),
    h('p', null, text));

  let from = '';
  if (kind === 'first') {
    card.append(sec('orange', '주민이 겪은 일', v.firstLetter.text));
    from = `${sender ? sender.name : '주민'} 드림`;
  } else if (kind === 'complaint') {
    const c = v.solve.complaint;
    for (const p of c.parts) {
      card.append(sec('teal', '겪은 변화', p.changed, p.name));
      if (p.still) card.append(sec('orange', '여전히 불편한 점', p.still, p.name));
    }
    from = `${v.name} 주민 드림`;
    card.append(h('div', { class: 'lsec' },
      h('span', { class: `badge-src ${c.source === 'ai' ? '' : 'sub'}` },
        icon(c.source === 'ai' ? 'spark' : 'pen', 14),
        c.source === 'ai' ? `AI 주민이 씀 · 실행 기록과 대조 ${c.check && c.check.tries > 1 ? `(${c.check.tries}번째에 통과)` : '통과'}` : '선생님이 확인한 대체 편지'),
      v.solve.aiRun ? h('button', { class: 'btn sm block', style: { marginTop: '10px' }, onclick: () => openTrace(ctx) }, icon('robot', 16), 'AI 주민이 어떻게 골랐는지 보기') : null));
  } else {
    card.append(sec('blue', CITY_TAG[v.solve.cityLetter.source] || CITY_TAG.teacher, v.solve.cityLetter.text));
    from = '도토리 시청 드림';
  }
  card.append(h('div', { class: 'lfoot' },
    h('b', null, from),
    h('button', { class: 'btn sm ghost', onclick: () => openPaper(ctx, kind, 0) }, '편지지로 보기'),
    ctx.canEdit && (kind !== 'city' || v.solve.cityLetter.source === 'ai') ? h('button', { class: 'reportbtn', onclick: () => report(ctx, kind) }, icon('flag', 14), '이상한 편지 신고') : null));
  return card;
}

function report(ctx, kind) {
  const why = textarea('', { placeholder: '예: 기록에 없는 숫자가 있어요 / 주민이 할 수 없는 말을 해요 / 기분 나쁜 표현이 있어요', rows: 3 });
  const m = modal({
    title: '이상한 편지 신고', size: 'narrow',
    body: h('div', { class: 'stack' },
      h('p', { class: 'muted' }, 'AI가 쓴 글에는 틀리거나 어색한 부분이 있을 수 있어요. 어떤 점이 이상했는지 적으면 선생님께 전달돼요.'),
      why),
    footer: [
      h('button', { class: 'btn', onclick: () => m.close() }, '취소'),
      h('button', { class: 'btn coral', onclick: async (e) => {
        await busy(e.currentTarget, async () => {
          await post(`/api/village/${ctx.zone}/report`, { target: kind, reason: why.value });
          m.close();
          toast('선생님께 전달했어요.', 'good');
        });
      } }, '신고 보내기')],
  });
}

/** AI 주민이 환경을 살펴보고 → 행동을 고르고 → 실행한 과정 */
function openTrace(ctx) {
  const run = ctx.v.solve.aiRun;
  if (!run) return;
  const grid = h('div', { class: 'grid2' });
  for (const r of run.residents) {
    const o = chosenOption(r);
    grid.append(h('div', { class: 'trace' },
      h('div', { class: 'row' }, h('b', { class: 'nm' }, r.name), h('span', { class: `tag ${r.by === 'ai' ? 'purple' : 'line'}` }, r.by === 'ai' ? 'AI 주민이 고름' : '규칙으로 대신 고름')),
      h('dl', null,
        h('dt', null, '목표'), h('dd', null, r.goal || '-'),
        h('dt', null, '살펴본 것'), h('dd', null, r.lookedAt && r.lookedAt.length ? r.lookedAt.join(' / ') : h('span', { class: 'muted' }, r.by === 'ai' ? '따로 적지 않았어요' : '규칙은 목록의 순서만 봐요')),
        h('dt', null, '할 수 있던 행동'), h('dd', null, h('div', { class: 'optlist', style: { marginTop: 0 } }, r.options.map((opt) => h('div', { class: `opt ${opt.available ? '' : 'blocked'} ${o && opt.id === o.id ? 'pick' : ''}` },
          h('i', null, o && opt.id === o.id ? '선택' : opt.available ? '가능' : '못 함'),
          h('span', null, opt.label, opt.available && optionFacts(opt, r).length ? ` · ${optionFacts(opt, r).slice(-2).join(' · ')}` : ''))))),
        r.reason ? h('dt', null, '주민의 말') : null, r.reason ? h('dd', { class: 'say' }, `"${r.reason}"`) : null)));
  }
  modal({
    title: 'AI 주민이 고른 행동', size: 'wide',
    body: h('div', { class: 'stack', style: { gap: '14px' } },
      h('div', { class: 'note blue' }, 'AI 주민은 마을의 조건을 살펴보고(인식) → 자기 목표에 맞는 행동을 고르고(판단) → 그 행동을 해요(행동). 걸린 시간과 도착 시각은 AI가 아니라 시뮬레이터가 계산했어요.'),
      grid),
  });
}

// ── 첫 편지 옆: 문제 찾기 (초기 마을 실행 → 한 문장과 단서 → 선생님 확인)
function problemPart(ctx, scroll, foot) {
  const v = ctx.v;
  const d = ctx.draft.problem;
  const p = v.solve.problem;
  const run = v.solve.initialRun;
  const card = h('div', { class: 'card pad' });
  card.append(h('div', { class: 'panel-h' }, h('h3', null, '문제 찾기')));
  scroll.append(card);

  if (!ctx.canEdit) {
    card.append(h('dl', { class: 'kv narrow' },
      h('dt', null, '문제 한 문장'), h('dd', null, p.statement || '아직 적지 않았어요'),
      h('dt', null, '편지의 단서'), h('dd', null, p.clueLetter || '-'),
      h('dt', null, '화면의 단서'), h('dd', null, p.clueScreen || '-')));
    return;
  }

  const done = confirmed(v);
  const locked = p.status === 'requested' || done;
  const runInitial = async (button) => {
    await busy(button, async () => {
      const out = await post(`/api/village/${ctx.zone}/run`, { projects: [] });
      ctx.apply((await get(`/api/village/${ctx.zone}`)).village, { keepDraft: true });
      ctx.showRun(out.run, { hop: true });
    });
  };

  // ① 초기 마을에서 일어난 일
  card.append(h('div', { class: 'ministep' }, h('span', { class: 'n' }, '1'), '초기 마을에서 무슨 일이 일어나나요?'));
  if (run) card.append(h('div', { class: 'stack tight' }, run.residents.map((r) => runRow(r))));
  else card.append(h('p', { class: 'muted' }, '아무것도 바꾸지 않은 마을을 실행해, 주민이 실제로 어떻게 움직이는지 봐요.'));

  // ② 문제 한 문장과 단서
  const bind = (key, control) => {
    control.disabled = locked;
    control.addEventListener('input', () => { d[key] = control.value; });
    control.addEventListener('change', () => ctx.savePatch({ problem: { [key]: control.value } }));
    return control;
  };
  card.append(h('div', { class: 'ministep' }, h('span', { class: 'n' }, '2'), '문제를 한 문장으로 적어요'));
  card.append(h('div', { class: 'stack' },
    field('어떤 변화로 누가 어떤 어려움을 겪고 있나요?', bind('statement', textarea(d.statement, { rows: 2 }))),
    field('그렇게 생각한 편지 속 표현', bind('clueLetter', input(d.clueLetter))),
    field('그렇게 생각한 화면 속 장면이나 값', bind('clueScreen', input(d.clueScreen)))));

  if (p.status === 'recheck') {
    card.append(
      h('div', { class: 'note coral', style: { marginTop: '14px' } }, h('b', null, '선생님의 말 · '), p.teacherNote),
      h('div', { style: { marginTop: '10px' } }, field('다시 살펴보고 알게 된 것', bind('recheck', textarea(d.recheck, { rows: 2 })))));
  }

  // 아래에 늘 보이는 단추: 지금 할 한 가지
  if (done) {
    foot.append(h('div', { class: 'note teal' }, icon('check', 16), ` 선생님 확인 완료${p.teacherNote ? ` · ${p.teacherNote}` : ''}`));
    if (ctx.stepKey() === 'first') foot.append(h('button', { class: 'btn teal big block', onclick: () => ctx.openWork() }, icon('tool', 18), '마을 고치러 가기'));
  } else if (p.status === 'requested') {
    foot.append(h('div', { class: 'note blue' }, '선생님께 확인을 요청했어요. 기다리는 동안 같은 장면을 다르게 볼 수 있을지 이야기해 봐요.'));
  } else if (!run) {
    foot.append(h('button', { class: 'btn teal big block', onclick: (e) => runInitial(e.currentTarget) }, icon('play', 18), '초기 마을 실행해 보기'));
  } else {
    foot.append(h('button', { class: 'btn coral big block', onclick: async (e) => {
      await busy(e.currentTarget, async () => {
        const ok = await ctx.savePatch({ problem: { ...d } }, 'requestCheck');
        if (ok) { toast('선생님께 확인을 요청했어요.', 'good'); ctx.paint(); }
      });
    } }, icon('send', 18), p.status === 'recheck' ? '다시 확인 요청하기' : '선생님께 확인 요청하기'));
  }
}

// ── 주민 편지 · 시청 편지 옆: 우리 모둠의 판단
function judgePart(ctx, kind, scroll, foot) {
  const v = ctx.v;
  const d = ctx.draft.judg[kind];
  const saved = v.solve.judgments[kind];
  const card = h('div', { class: 'card pad' });
  card.append(h('div', { class: 'panel-h' }, h('h3', null, '우리 모둠의 판단'), h('small', null, TITLE[kind])));
  scroll.append(card);

  if (!ctx.canEdit) {
    card.append(saved
      ? h('dl', { class: 'kv narrow' },
        h('dt', null, '판단'), h('dd', null, h('b', null, DECISION[saved.decision])),
        h('dt', null, '이유'), h('dd', null, saved.reason))
      : h('p', { class: 'muted' }, '아직 판단하지 않았어요.'));
    return;
  }

  const seg = h('div', { class: 'seg three' });
  const drawSeg = () => {
    clear(seg);
    for (const [key, label] of Object.entries(DECISION)) {
      seg.append(h('button', { class: `${key} ${d.decision === key ? 'on' : ''}`, onclick: () => { d.decision = key; drawSeg(); } }, label));
    }
  };
  drawSeg();
  const reason = textarea(d.reason, { placeholder: '왜 그렇게 판단했는지, 근거가 된 장면이나 값과 함께 적어요', rows: 3 });
  reason.addEventListener('input', () => { d.reason = reason.value; });
  card.append(h('div', { class: 'stack' }, seg, field('이유', reason),
    h('p', { class: 'small muted' }, '두 편지를 모두 받아들일 필요는 없어요. 편지는 의견이고, 결정은 우리 모둠이 해요.')));

  foot.append(h('button', { class: 'btn coral big block', onclick: async (e) => {
    if (!d.decision) return toast('수용, 일부 수용, 거부 가운데 하나를 골라 주세요.', 'bad');
    await busy(e.currentTarget, async () => {
      const ok = await ctx.savePatch({ judgments: { [kind]: { decision: d.decision, reason: d.reason } } });
      if (!ok) return;
      toast('판단을 저장했어요.', 'good');
      // 다음에 할 일로 넘어간다
      const s = ctx.v.solve;
      const other = kind === 'complaint' ? 'city' : 'complaint';
      if (s.judgments.complaint && s.judgments.city && !s.versions.final) ctx.openWork();
      else if (!s.judgments[other] && arrived(ctx.v, other)) ctx.openRight(other);
      else ctx.paint();
    });
  } }, icon('check', 18), saved ? '판단 고쳐서 저장' : '판단 저장하기'));
}
