// 편지 확인 화면(편지지)과 오른쪽 패널(편지 + 우리 모둠의 판단) — 목업 3·4번
import { post } from '../api.js';
import { h, clear, icon, toast, modal, field, input, textarea, busy, DECISION } from '../ui.js';
import { chosenOption, optionFacts } from '../sim.js';

const TITLE = { first: '첫 편지', complaint: '주민 편지 한 통', city: '시청 편지 한 통' };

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
  return [{ hello: `${v.solverGroup}모둠에게,`, body: v.solve.cityLetter.text, bye: '도토리 시청 드림', src: '선생님이 화면을 보고 직접 쓴 편지예요' }];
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
    const next = kind === 'first' ? '문제 찾으러 가기 →' : '판단하러 가기 →';
    wrap.append(paper, h('div', { class: 'paper-actions' },
      h('button', { class: 'btn', onclick: close }, '편지 접기'),
      pages.length > 1 && i < pages.length - 1
        ? h('button', { class: 'btn teal', onclick: () => { i++; draw(); } }, '다음 장 읽기 →')
        : h('button', { class: 'btn coral', onclick: () => { close(); ctx.openRight(kind); } }, ctx.canEdit ? next : '옆에 펼쳐 두기 →')));
  }

  veil.addEventListener('mousedown', (e) => { if (e.target === veil) close(); });
  document.addEventListener('keydown', onKey);
  draw();
  layer.append(veil);
}

// ───────────────────────── 오른쪽 패널 ─────────────────────────

export function renderRight(ctx, el) {
  const kind = ctx.right;
  const v = ctx.v;
  const keepScroll = el.scrollTop;
  clear(el);
  if (kind === 'complaint' && !(v.solve.complaint && !v.solve.complaint.pending)) { ctx.right = null; el.classList.add('hidden'); return; }
  if (kind === 'city' && !v.solve.cityLetter) { ctx.right = null; el.classList.add('hidden'); return; }
  el.append(letterCard(ctx, kind));
  if (kind === 'first') el.append(problemCard(ctx));
  else {
    if (kind === 'complaint') el.append(recordCard(ctx));
    el.append(judgeCard(ctx, kind));
  }
  el.scrollTop = keepScroll;
}

function letterCard(ctx, kind) {
  const v = ctx.v;
  const card = h('div', { class: 'card lettercard' });
  const sender = v.residents.find((r) => r.id === v.firstLetter.residentId);
  const title = kind === 'first' ? `${sender ? sender.name : '주민'}의 첫 편지` : TITLE[kind];
  card.append(
    h('button', { class: 'xbtn', style: { position: 'absolute', right: '8px', top: '14px', zIndex: 2 }, 'aria-label': '닫기', onclick: () => ctx.closeRight() }, icon('x')),
    h('div', { class: 'to' }, `${v.solverGroup}모둠 친구들에게`),
    h('h3', null, title),
    h('div', { class: 'stamp', style: { right: '50px' } }, h('i', null, icon('home', 18, 2.4)), 'SDG 11'));

  const sec = (tagClass, tagText, text, who) => h('div', { class: 'lsec' },
    who ? h('span', { class: 'who' }, who) : null,
    h('span', { class: `tag ${tagClass}` }, tagText),
    h('p', { class: text ? '' : 'empty' }, text || '따로 말하지 않았어요'));

  let from = '';
  if (kind === 'first') {
    card.append(sec('orange', '주민이 겪은 일', v.firstLetter.text));
    from = `${sender ? sender.name : '주민'} 드림`;
  } else if (kind === 'complaint') {
    const c = v.solve.complaint;
    for (const p of c.parts) {
      card.append(sec('teal', '겪은 변화', p.changed, p.name));
      card.append(sec('orange', '여전히 불편한 점', p.still, p.name));
    }
    from = `${v.name} 주민 드림`;
    card.append(h('div', { class: 'lsec' }, h('span', { class: `badge-src ${c.source === 'ai' ? '' : 'sub'}` },
      icon(c.source === 'ai' ? 'spark' : 'pen', 14),
      c.source === 'ai' ? `AI 주민이 씀 · 실행 기록과 대조 ${c.check && c.check.tries > 1 ? `(${c.check.tries}번째에 통과)` : '통과'}` : '교사가 확인한 대체 편지')));
  } else {
    card.append(sec('blue', '선생님이 화면을 보고 쓴 질문', v.solve.cityLetter.text));
    from = '도토리 시청 드림';
  }
  card.append(h('div', { class: 'lfoot' },
    h('b', null, from),
    h('button', { class: 'btn sm ghost', onclick: () => openPaper(ctx, kind, 0) }, '편지지로 보기'),
    ctx.canEdit && kind !== 'city' ? h('button', { class: 'reportbtn', style: { marginLeft: '0' }, onclick: () => report(ctx, kind) }, icon('flag', 14), '이상한 편지 신고') : null));
  return card;
}

function report(ctx, kind) {
  const why = textarea('', { placeholder: '예: 기록에 없는 숫자가 있어요 / 주민이 할 수 없는 말을 해요 / 기분 나쁜 표현이 있어요', rows: 3 });
  const m = modal({
    title: '이상한 편지 신고', size: 'narrow',
    body: h('div', { class: 'stack' },
      h('p', { class: 'muted' }, 'AI가 쓴 글에는 틀리거나 어색한 부분이 있을 수 있어요. 어떤 점이 이상했는지 적으면 선생님께 전달돼요. 신고한 편지는 수업 자료로도 쓰여요.'),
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

// ── 첫 편지 옆: 문제 찾기 (3차시 기록지 2번)
function problemCard(ctx) {
  const v = ctx.v;
  const d = ctx.draft.problem;
  const p = v.solve.problem;
  const card = h('div', { class: 'card pad' });
  card.append(h('div', { class: 'panel-h' }, h('h3', null, '문제 찾기'), h('small', null, '한 문장으로 적고 확인받아요')));
  if (!ctx.canEdit) {
    card.append(h('dl', { class: 'kv', style: { gridTemplateColumns: '110px 1fr' } },
      h('dt', null, '문제 한 문장'), h('dd', null, p.statement || '아직 적지 않았어요'),
      h('dt', null, '편지의 단서'), h('dd', null, p.clueLetter || '-'),
      h('dt', null, '화면의 단서'), h('dd', null, p.clueScreen || '-')));
    return card;
  }
  const done = p.status === 'ok' || p.status === 'rechecked';
  const locked = p.status === 'requested' || done;
  const bind = (key, el) => {
    el.disabled = locked;
    el.addEventListener('input', () => { d[key] = el.value; });
    el.addEventListener('change', () => ctx.savePatch({ problem: { [key]: el.value } }));
    return el;
  };
  if (!v.solve.initialRun) card.append(h('div', { class: 'note', style: { marginBottom: '10px' } }, "먼저 아래 '마을 고치기'에서 초기 마을을 실행해, 주민에게 실제로 일어난 일을 살펴보세요."));
  card.append(h('div', { class: 'stack' },
    field('어떤 변화로 누가 어떤 어려움을 겪고 있나요?', bind('statement', textarea(d.statement, { placeholder: '잠정적인 문제를 한 문장으로', rows: 2 }))),
    field('이 설명을 뒷받침하는 편지의 단서', bind('clueLetter', input(d.clueLetter, { placeholder: '편지에서 그렇게 생각한 대목' }))),
    field('화면의 단서', bind('clueScreen', input(d.clueScreen, { placeholder: '마을을 실행해서 본 장면이나 조건표의 값' })))));

  if (p.status === 'recheck') {
    card.append(
      h('div', { class: 'note coral', style: { marginTop: '12px' } }, h('b', null, '선생님이 다시 살펴보라고 한 점 · '), p.teacherNote),
      h('div', { style: { marginTop: '10px' } }, field('다시 확인한 사실과 최종적으로 정한 문제', (() => {
        const el = textarea(d.recheck, { placeholder: '그 장면을 다시 실행해 보고 알게 된 것', rows: 2 });
        el.addEventListener('input', () => { d.recheck = el.value; });
        el.addEventListener('change', () => ctx.savePatch({ problem: { recheck: el.value } }));
        return el;
      })())));
    for (const el of card.querySelectorAll('.inp')) el.disabled = false;
  }

  const foot = h('div', { class: 'stack', style: { marginTop: '14px' } });
  if (done) {
    foot.append(h('div', { class: 'note teal' }, icon('check', 16), ` 교사 확인: ${p.status === 'rechecked' ? '재확인 완료' : '적용 가능'}${p.teacherNote ? ` · ${p.teacherNote}` : ''}`),
      h('button', { class: 'btn teal block', onclick: () => ctx.openSheet('compare') }, '두 대안 비교하러 가기 →'));
  } else if (p.status === 'requested') {
    foot.append(h('div', { class: 'note blue' }, '선생님께 확인을 요청했어요. 기다리는 동안 같은 장면을 다르게 해석할 수 있을지 이야기해 보세요.'));
  } else {
    foot.append(h('button', { class: 'btn coral block big', onclick: async (e) => {
      await busy(e.currentTarget, async () => {
        const ok = await ctx.savePatch({ problem: { statement: d.statement, clueLetter: d.clueLetter, clueScreen: d.clueScreen, recheck: d.recheck } }, 'requestCheck');
        if (ok) { toast('선생님께 확인을 요청했어요.', 'good'); ctx.paint(); }
      });
    } }, icon('send', 18), p.status === 'recheck' ? '다시 확인 요청하기' : '교사에게 확인 요청하기'),
    h('p', { class: 'small muted center' }, '근거를 확인받은 뒤에만 마을을 고칠 수 있어요.'));
  }
  foot.append(h('button', { class: 'btn ghost sm', onclick: () => ctx.openSheet('problem') }, '기록지 전체 열기'));
  card.append(foot);
  return card;
}

// ── 주민 편지 옆: 실행 기록과 맞춰 보기
function recordCard(ctx) {
  const v = ctx.v;
  const run = v.solve.aiRun;
  const card = h('div', { class: 'card pad' });
  card.append(h('div', { class: 'panel-h' }, h('h3', null, '실행 기록'), h('small', null, '주민의 말과 맞는지 확인해요')));
  if (!run) return card;
  const list = h('div', { class: 'stack tight' });
  for (const r of run.residents) {
    const o = chosenOption(r);
    list.append(h('div', { class: 'runrow' },
      h('div', { class: 'row' }, h('span', { class: 'nm' }, r.name), h('span', { class: `tag ${r.by === 'ai' ? 'purple' : 'line'}` }, r.by === 'ai' ? 'AI 주민이 고름' : '규칙으로 고름')),
      h('div', { class: 'act' }, o ? o.label : '할 수 있는 행동이 없었어요'),
      h('div', { class: 'facts' }, optionFacts(o, r).map((f) => h('span', { class: `fact ${/늦음/.test(f) ? 'late' : ''}` }, f)))));
  }
  card.append(list, h('button', { class: 'btn sm block', style: { marginTop: '10px' }, onclick: () => ctx.openSheet('agent') }, icon('robot', 16), 'AI 주민이 어떻게 골랐는지 보기'));
  return card;
}

// ── 우리 모둠의 판단 (4차시 기록지 2번)
function judgeCard(ctx, kind) {
  const v = ctx.v;
  const d = ctx.draft.judg[kind];
  const saved = v.solve.judgments[kind];
  const card = h('div', { class: 'card pad' });
  card.append(h('div', { class: 'panel-h' }, h('h3', null, '우리 모둠의 판단'), h('small', null, TITLE[kind])));

  if (!ctx.canEdit) {
    card.append(saved
      ? h('dl', { class: 'kv', style: { gridTemplateColumns: '110px 1fr' } },
        h('dt', null, '판단'), h('dd', null, h('b', null, DECISION[saved.decision])),
        h('dt', null, '근거 데이터'), h('dd', null, saved.evidence || '-'),
        h('dt', null, '그대로 반영'), h('dd', null, saved.keep || '-'),
        h('dt', null, '조정 · 반영 안 함'), h('dd', null, saved.adjust || '-'),
        h('dt', null, '이유'), h('dd', null, saved.reason))
      : h('p', { class: 'muted' }, '아직 판단하지 않았어요.'));
    return card;
  }

  const seg = h('div', { class: 'seg' });
  const drawSeg = () => {
    clear(seg);
    for (const [key, label] of Object.entries(DECISION)) {
      seg.append(h('button', { class: `${key} ${d.decision === key ? 'on' : ''}`, onclick: () => { d.decision = key; drawSeg(); } }, label));
    }
  };
  drawSeg();
  const mk = (key, el) => { el.addEventListener('input', () => { d[key] = el.value; }); return el; };
  card.append(h('div', { class: 'stack' },
    seg,
    field('근거 데이터', mk('evidence', input(d.evidence, { placeholder: kind === 'complaint' ? '실행 기록이나 조건표에서 찾은 근거를 적어요' : '다시 확인한 장면이나 값을 적어요' }))),
    h('div', { class: 'grid2' },
      field('그대로 반영할 부분', mk('keep', input(d.keep, { placeholder: '받아들일 내용' }))),
      field('조정하거나 반영하지 않을 부분', mk('adjust', input(d.adjust, { placeholder: '바꾸거나 두지 않을 내용' })))),
    field('이유', mk('reason', textarea(d.reason, { placeholder: '왜 이렇게 판단했는지 적어요', rows: 3 }))),
    h('button', { class: 'btn coral block big', onclick: async (e) => {
      if (!d.decision) return toast('수용, 일부 수용(조정), 거부 가운데 하나를 골라 주세요.', 'bad');
      await busy(e.currentTarget, async () => {
        const ok = await ctx.savePatch({ judgments: { [kind]: { decision: d.decision, evidence: d.evidence, keep: d.keep, adjust: d.adjust, reason: d.reason } } });
        if (ok) { toast('판단을 저장했어요.', 'good'); ctx.paint(); }
      });
    } }, saved ? '판단 고쳐서 저장하기' : '판단 저장하기'),
    h('p', { class: 'small muted center' }, '두 의견을 모두 받아들일 필요는 없어요. AI 주민의 말은 경험이고, 결정은 우리 모둠이 해요.')));
  return card;
}
