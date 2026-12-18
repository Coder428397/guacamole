// 판단 기록지 — 수업안의 3차시·4차시 해결 모둠 기록지와 5차시 기여 기록을 화면으로 옮긴 것
import { h, clear, icon, toast, modal, field, input, textarea, acorn, DECISION, villageMark } from '../ui.js';
import { chosenOption, optionFacts } from '../sim.js';
import { runRow } from './village-work.js';

const TABS = [
  ['problem', '3차시 · 문제 찾기'],
  ['compare', '3차시 · 두 대안'],
  ['agent', '4차시 · AI 주민 분석'],
  ['judge', '4차시 · 두 편지 판단'],
  ['second', '4차시 · 두 번째 수정'],
  ['people', '맡은 일'],
];

export function openSheet(ctx, tab) {
  const v = ctx.v;
  let cur = tab || defaultTab(ctx);
  const tabs = h('div', { class: 'tabs' });
  const body = h('div');
  const m = modal({
    title: `판단 기록지 · ${v.name}`, size: 'wide', tabs, body,
    lead: h('span', { class: 'zbadge', style: { background: ctx.color.main } }, villageMark(v)),
    onClose: () => ctx.paint(),
  });

  function draw() {
    clear(tabs);
    for (const [key, label] of TABS) tabs.append(h('button', { class: cur === key ? 'on' : '', onclick: () => { cur = key; draw(); } }, label));
    clear(body);
    const view = { problem: tabProblem, compare: tabCompare, agent: tabAgent, judge: tabJudge, second: tabSecond, people: tabPeople }[cur];
    body.append(view(ctx, { redraw: draw, close: () => m.close() }));
    body.scrollTop = 0;
  }
  draw();
}

function defaultTab(ctx) {
  const key = ctx.stepKey();
  if (['letter', 'run', 'problem', 'waitTeacher', 'recheck'].includes(key)) return 'problem';
  if (key === 'first') return 'compare';
  if (key === 'visit' || key === 'waitLetter') return 'agent';
  if (['judgeComplaint', 'waitCity', 'judgeCity'].includes(key)) return 'judge';
  return 'second';
}

/** 글상자 하나: 적는 대로 초안에 담고, 손을 떼면 서버에 저장 */
function bound(ctx, group, key, el, { disabled = false } = {}) {
  const d = ctx.draft[group];
  el.value = d[key] || '';
  el.disabled = disabled || !ctx.canEdit;
  el.addEventListener('input', () => { d[key] = el.value; });
  el.addEventListener('change', () => ctx.savePatch({ [group]: { [key]: el.value } }));
  return el;
}

const section = (title, desc, ...kids) => h('div', { class: 'subcard' }, h('h4', null, title), desc ? h('p', { class: 'small muted', style: { margin: '-4px 0 10px' } }, desc) : null, ...kids);

// ── 3차시 1·2
function tabProblem(ctx, { close }) {
  const v = ctx.v;
  const p = v.solve.problem;
  const done = p.status === 'ok' || p.status === 'rechecked';
  const locked = p.status === 'requested' || done;
  const b = (key, el) => bound(ctx, 'problem', key, el, { disabled: locked });
  const status = {
    draft: ['', '아직 확인을 요청하지 않았어요'], requested: ['wait', '확인 요청함 · 선생님을 기다리는 중'],
    ok: ['ok', '교사 확인: 적용 가능'], recheck: ['bad', '교사 확인: 다시 확인'], rechecked: ['ok', '교사 확인: 재확인 완료'],
  }[p.status || 'draft'];
  return h('div', { class: 'stack' },
    section('1. 주민이 겪은 일을 재현하세요', '첫 편지와 초기 마을을 함께 살펴봐요.',
      h('div', { class: 'stack' },
        h('div', { class: 'grid2' },
          field('편지를 보낸 주민이 하려던 일', b('doing', input(''))),
          field('그렇게 생각한 근거가 되는 편지 속 표현', b('letterClue', input('')))),
        h('div', { class: 'grid2' },
          field('마을을 직접 실행해 본 결과', b('runResult', input(''))),
          field('주민의 예상과 실제 결과가 달라진 지점', b('gap', input('')))),
        field('아직 확인하지 못한 점', b('unknown', input(''))))),
    section('2. 잠정적인 문제를 한 문장으로 적고 교사에게 확인받으세요', null,
      h('div', { class: 'stack' },
        field('어떤 변화로 누가 어떤 어려움을 겪고 있나요?', b('statement', textarea('', { rows: 2 }))),
        h('div', { class: 'grid2' },
          field('이 설명을 뒷받침하는 편지의 단서', b('clueLetter', input(''))),
          field('화면의 단서', b('clueScreen', input('')))),
        p.teacherNote ? h('div', { class: `note ${p.status === 'recheck' ? 'coral' : 'teal'}` }, h('b', null, '교사가 다시 살펴보라고 한 점 · '), p.teacherNote) : null,
        p.status === 'recheck' || p.recheck ? field('다시 확인한 사실과 최종적으로 정한 문제', bound(ctx, 'problem', 'recheck', textarea('', { rows: 2 }), { disabled: done })) : null,
        h('div', { class: 'row wrap' },
          h('span', { class: `statusdot ${status[0]}` }, status[1]),
          ctx.canEdit && !locked ? h('button', { class: 'btn coral right', onclick: async () => {
            const d = ctx.draft.problem;
            const ok = await ctx.savePatch({ problem: { ...d } }, 'requestCheck');
            if (ok) { toast('선생님께 확인을 요청했어요.', 'good'); close(); }
          } }, icon('send', 18), '교사에게 확인 요청하기') : null),
        h('p', { class: 'small muted' }, '근거를 확인받은 뒤에만 마을을 수정합니다. 기다리는 동안 같은 장면을 다르게 해석할 수 있을지 토의하세요.'))));
}

// ── 3차시 3: 숫자 없는 저울
function tabCompare(ctx) {
  const v = ctx.v;
  const s = v.solve;
  const d = ctx.draft.compare;
  const costOf = (ids) => v.projects.filter((p) => ids.includes(p.id)).reduce((a, p) => a + p.cost, 0);
  const saveSide = (side) => ctx.savePatch({ compare: { [side]: d[side] } });

  const plan = (side, name) => {
    const box = h('div', { class: 'subcard', style: { margin: 0 } });
    const draw = () => {
      clear(box);
      box.append(h('h4', null, name, h('span', { class: 'right' }, acorn(costOf(d[side].projects), ` / ${v.limit}`))));
      box.append(h('div', { class: 'lbl' }, '바꿀 조건'), h('div', { class: 'stack tight', style: { margin: '6px 0 10px' } }, v.projects.map((p) => h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: d[side].projects.includes(p.id), disabled: !ctx.canEdit, onchange: (e) => {
          d[side].projects = e.target.checked ? [...d[side].projects, p.id] : d[side].projects.filter((x) => x !== p.id);
          saveSide(side); draw();
        } }),
        h('span', null, p.name, ' ', acorn(p.cost))))));
      if (costOf(d[side].projects) > v.limit) box.append(h('div', { class: 'note coral', style: { marginBottom: '8px' } }, '이 마을의 한도를 넘어요.'));
      const ta = textarea(d[side].helps, { rows: 3, placeholder: '예: ○○은 ~할 수 있게 되지만, △△은 여전히 ~하다', disabled: !ctx.canEdit });
      ta.addEventListener('input', () => { d[side].helps = ta.value; });
      ta.addEventListener('change', () => saveSide(side));
      box.append(field('누가 도움을 받고 누구에게 어떤 부담이 남나요?', ta));
    };
    draw();
    return box;
  };

  const pick = h('div', { class: 'seg', style: { maxWidth: '320px' } });
  const drawPick = () => {
    clear(pick);
    for (const [key, label] of [['a', '가안'], ['b', '나안']]) {
      pick.append(h('button', { class: `accept ${d.chosen === key ? 'on' : ''}`, disabled: !ctx.canEdit, onclick: () => { d.chosen = key; ctx.savePatch({ compare: { chosen: key } }); drawPick(); } }, label));
    }
  };
  drawPick();
  const bindC = (key, el) => {
    el.disabled = !ctx.canEdit;
    el.addEventListener('input', () => { d[key] = el.value; });
    el.addEventListener('change', () => ctx.savePatch({ compare: { [key]: el.value } }));
    return el;
  };

  const first = s.versions.first;
  return h('div', { class: 'stack' },
    h('div', { class: 'note' }, '숫자 없는 저울 — 비용과 관찰값은 숫자로 적을 수 있어요. 주민의 요구나 가치의 중요도는 점수로 바꾸지 말고 말로 설명해요.'),
    h('div', { class: 'grid2' }, plan('a', '가안'), plan('b', '나안')),
    section('우리 모둠의 선택', null,
      h('div', { class: 'stack' },
        h('div', { class: 'row wrap' }, h('span', { class: 'lbl' }, '선택한 안'), pick,
          ctx.canEdit && d.chosen && !s.complaint ? h('button', { class: 'btn sm right', onclick: () => {
            ctx.working = [...d[d.chosen].projects];
            ctx.view = 'work';
            ctx.syncProps();
            toast("고른 안의 사업을 켜 두었어요. '마을 고치기'에서 실행하고 저장해요.", 'good');
          } }, icon('tool', 16), '고른 안의 사업 켜 두기') : null),
        h('div', { class: 'grid2' },
          field('더 중요하게 생각한 가치', bindC('value', input(d.value, { placeholder: '예: 누구나 같은 길을 쓸 수 있어야 한다' }))),
          field('그 가치를 우선한 이유', bindC('why', input(d.why)))))),
    section('실행 전 → 1차 수정 후', '저장하면 자동으로 채워져요.',
      first ? h('div', { class: 'grid2' },
        h('div', { class: 'stack tight' }, h('span', { class: 'lbl' }, '실행 전 (초기 마을)'), (s.initialRun ? s.initialRun.residents : []).map((r) => runRow(r, { showOthers: false }))),
        h('div', { class: 'stack tight' }, h('span', { class: 'lbl' }, '1차 수정 후'), first.run.residents.map((r) => runRow(r, { showOthers: false }))))
        : h('p', { class: 'muted small' }, '아직 1차 수정본을 저장하지 않았어요.'),
      first ? h('div', { class: 'row wrap', style: { marginTop: '10px' } },
        h('span', { class: 'lbl' }, '처음 예산'), acorn(v.limit), h('span', { class: 'lbl' }, '사용한 도토리'), acorn(first.cost), h('span', { class: 'lbl' }, '남은 도토리'), acorn(v.limit - first.cost)) : null));
}

// ── 4차시 1: AI 주민이 수정된 마을을 이용한 과정
function tabAgent(ctx) {
  const v = ctx.v;
  const run = v.solve.aiRun;
  const wrap = h('div', { class: 'stack' });
  if (!run) {
    wrap.append(h('div', { class: 'note' }, v.solve.versions.first
      ? "아직 AI 주민이 마을을 이용해 보지 않았어요. 아래 띠의 'AI 주민 이용 결과 듣기'를 눌러요."
      : '1차 수정본을 저장하면 AI 주민이 그 마을을 이용해 봐요.'));
    return wrap;
  }
  wrap.append(h('div', { class: 'note blue' }, 'AI 주민은 지능 에이전트처럼 움직여요: 환경 정보를 살펴보고(인식) → 자기 목표에 맞는 행동을 고르고(판단) → 그 행동을 해요(행동). 걸리는 시간과 도착 시각은 시뮬레이터가 계산했어요.'));
  const grid = h('div', { class: 'grid2' });
  for (const r of run.residents) {
    const o = chosenOption(r);
    grid.append(h('div', { class: 'trace' },
      h('div', { class: 'row' }, h('b', { style: { fontSize: '16px' } }, r.name), h('span', { class: `tag ${r.by === 'ai' ? 'purple' : 'line'}` }, r.by === 'ai' ? 'AI 주민' : '규칙으로 대신 고름')),
      h('dl', null,
        h('dt', null, '목표'), h('dd', null, r.goal || '-'),
        h('dt', null, '살펴본 환경 정보'), h('dd', null, r.lookedAt && r.lookedAt.length ? r.lookedAt.join(' / ') : h('span', { class: 'muted' }, r.by === 'ai' ? '따로 적지 않음' : '규칙은 목록의 순서만 봐요')),
        h('dt', null, '가능했던 행동'), h('dd', null, h('div', { class: 'optlist', style: { marginTop: 0 } }, r.options.map((opt) => h('div', { class: `opt ${opt.available ? '' : 'blocked'} ${o && opt.id === o.id ? 'pick' : ''}` },
          h('i', null, o && opt.id === o.id ? '선택' : opt.available ? '가능' : '못 함'),
          h('span', null, opt.label, opt.available && optionFacts(opt, r).length ? ` · ${optionFacts(opt, r).slice(-2).join(' · ')}` : ''))))),
        h('dt', null, '선택한 행동'), h('dd', null, h('b', null, o ? o.label : '-')),
        r.reason ? h('dt', null, '주민의 말') : null, r.reason ? h('dd', { class: 'say' }, `"${r.reason}"`) : null)));
  }
  wrap.append(grid);
  wrap.append(section('우리 모둠의 분석', null,
    h('div', { class: 'stack' },
      field('같은 마을에서 두 사람이 다르게 행동한 이유', bound(ctx, 'analysis', 'reasonDiff', textarea('', { rows: 2 }))),
      h('div', { class: 'grid2' },
        field('AI 주민이 한 일', bound(ctx, 'analysis', 'aiDid', textarea('', { rows: 2, placeholder: '예: 조건을 살펴보고 행동을 골랐다, 겪은 일을 말했다' }))),
        field('사람이 판단해야 하는 일', bound(ctx, 'analysis', 'humanDoes', textarea('', { rows: 2, placeholder: '예: 누구의 불편을 먼저 줄일지, 편지를 받아들일지' })))))));
  return wrap;
}

// ── 4차시 2: 두 편지에 대한 판단 (적는 곳은 편지 옆 패널)
function tabJudge(ctx, { close }) {
  const v = ctx.v;
  const s = v.solve;
  const one = (which, title, sub, ready) => {
    const j = s.judgments[which];
    return section(title, sub,
      !ready ? h('p', { class: 'muted small' }, '아직 편지가 도착하지 않았어요.')
        : j ? h('dl', { class: 'kv' },
          h('dt', null, '판단'), h('dd', null, h('span', { class: 'tag teal' }, DECISION[j.decision])),
          h('dt', null, '근거 데이터'), h('dd', null, j.evidence || '-'),
          h('dt', null, '그대로 반영할 부분'), h('dd', null, j.keep || '-'),
          h('dt', null, '조정하거나 반영하지 않을 부분'), h('dd', null, j.adjust || '-'),
          h('dt', null, '이렇게 판단한 이유'), h('dd', null, j.reason))
          : h('p', { class: 'muted small' }, '아직 판단하지 않았어요.'),
      ready ? h('button', { class: 'btn sm', style: { marginTop: '10px' }, onclick: () => { close(); ctx.openRight(which); } }, icon('mail', 16), j ? '편지 다시 보고 고치기' : '편지 읽고 판단하기') : null);
  };
  return h('div', { class: 'stack' },
    h('div', { class: 'note' }, '주민 편지는 AI 주민의 경험이고, 시청 편지는 선생님이 직접 쓴 질문이에요. 두 의견을 모두 수용할 필요는 없어요. 각각 어떻게 답할지 근거를 들어 정해요.'),
    one('complaint', '주민 편지 한 통 | AI 주민의 경험', '주민이 말한 변화와 여전히 불편한 점을 실제 실행 기록과 비교해요.', !!(s.complaint && !s.complaint.pending)),
    one('city', '시청 편지 한 통 | 교사가 직접 쓴 피드백', '교사가 확인한 장면과 질문을 보고, 모둠에서 다시 확인한 사실을 적어요.', !!s.cityLetter));
}

// ── 4차시 3: 다시 수정하고 실행
function tabSecond(ctx) {
  const v = ctx.v;
  const s = v.solve;
  const first = s.versions.first;
  const fin = s.versions.final;
  const showEl = textarea(ctx.draft.showScene, { rows: 2, placeholder: '예: 최종본에서 하루가 동쪽 길로 5분 만에 도착하는 장면', disabled: !ctx.canEdit });
  showEl.addEventListener('input', () => { ctx.draft.showScene = showEl.value; });
  showEl.addEventListener('change', () => ctx.savePatch({ showScene: showEl.value }));
  return h('div', { class: 'stack' },
    section('3. 수업이 끝나기 전에 다시 수정하고 실행하세요', null,
      h('div', { class: 'stack' },
        h('div', { class: 'grid2' },
          field('두 번째로 바꾼 조건', bound(ctx, 'second', 'changed', input(''))),
          field('바꾸지 않고 유지한 조건', bound(ctx, 'second', 'kept', input('')))),
        h('div', null, h('div', { class: 'lbl', style: { marginBottom: '6px' } }, '같은 주민이 같은 일을 시도했을 때'),
          first ? h('div', { class: 'grid2' },
            h('div', { class: 'stack tight' }, h('span', { class: 'small muted' }, '1차 수정 후'), first.run.residents.map((r) => runRow(r, { showOthers: false }))),
            h('div', { class: 'stack tight' }, h('span', { class: 'small muted' }, '2차 수정 후 (최종본)'), fin ? fin.run.residents.map((r) => runRow(r, { showOthers: false })) : h('p', { class: 'muted small' }, '아직 최종본을 저장하지 않았어요.')))
            : h('p', { class: 'muted small' }, '아직 1차 수정본을 저장하지 않았어요.')),
        field('결과가 달라진 이유 또는 예상과 달랐던 점', bound(ctx, 'second', 'why', textarea('', { rows: 2 }))),
        field('아직 남은 불편과 그 영향을 받는 사람', bound(ctx, 'second', 'remaining', textarea('', { rows: 2 }))),
        fin ? h('div', { class: 'row wrap' }, h('span', { class: 'lbl' }, '최종 사용액'), acorn(fin.cost), h('span', { class: 'lbl' }, '잔액'), acorn(v.limit - fin.cost)) : null,
        h('p', { class: 'small muted' }, '두 의견을 모두 수용할 필요는 없습니다. 두 번째 수정으로 무엇을 확인하려 했는지 설명할 수 있어야 합니다.'))),
    section('다음 시간에 보여 줄 장면', 'AI가 전달한 경험과 모둠이 내린 결정을 구분해서 정해요.', showEl));
}

// ── 맡은 일 (개인 기여 기록)
function tabPeople(ctx) {
  const list = ctx.draft.contributions;
  const wrap = h('div', { class: 'stack' });
  const rows = h('div', { class: 'stack tight' });
  const save = () => ctx.savePatch({ contributions: list });
  const draw = () => {
    clear(rows);
    list.forEach((c, i) => {
      const mk = (key, ph, flex) => {
        const el = input(c[key], { placeholder: ph, class: 'inp sm', disabled: !ctx.canEdit, style: { flex } });
        el.addEventListener('input', () => { c[key] = el.value; });
        el.addEventListener('change', save);
        return el;
      };
      rows.append(h('div', { class: 'row' }, mk('name', '모둠 안 이름', '0 0 110px'), mk('work', '맡은 일', '1'), mk('where', '결과를 확인할 수 있는 화면이나 자료의 위치', '1.3'), mk('effect', '내 선택이 문제 해결에 준 영향', '1.3'),
        ctx.canEdit ? h('button', { class: 'iconbtn', 'aria-label': '지우기', onclick: () => { list.splice(i, 1); save(); draw(); } }, icon('trash', 16)) : null));
    });
    if (!list.length) rows.append(h('p', { class: 'muted small' }, '아직 적은 사람이 없어요.'));
  };
  draw();
  wrap.append(
    h('div', { class: 'note' }, '매시간 자신이 맡은 일을 적어 두세요. 이 칸은 선생님만 보고, AI에는 보내지 않아요.'),
    rows,
    ctx.canEdit ? h('button', { class: 'btn sm', style: { alignSelf: 'flex-start' }, onclick: () => { if (list.length < 8) { list.push({ name: '', work: '', where: '', effect: '' }); draw(); } } }, icon('plus', 16), '사람 추가') : null);
  return wrap;
}
