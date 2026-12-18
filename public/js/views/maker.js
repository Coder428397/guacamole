// 2차시 — 우리 모둠이 만드는 마을 (제작 기록지 · 제작 모둠과 교사만 열람)
import { get, post, put, session } from '../api.js';
import { h, clear, icon, toast, field, input, textarea, select, acorn, busy, confirmBox, ZONE_COLOR, villageMark } from '../ui.js';
import { go } from '../nav.js';
import { chosenOption, optionFacts, PROPS } from '../sim.js';

const LOOKS = [['', '기본'], ['wheelchair', '휠체어 이용'], ['elder', '어르신'], ['parent', '아이와 함께'], ['worker', '현장 노동자'], ['shopkeeper', '가게 주인'], ['office', '직장인']];
const uid = (p) => p + Math.random().toString(36).slice(2, 8);

export async function mount(root, zoneArg) {
  const teacher = session.role === 'teacher';
  let zone = String(zoneArg || '').toUpperCase();
  if (!zone) {
    const state = await get('/api/state');
    const mine = state.villages.find((x) => x.rel === 'maker');
    if (!mine) { toast('먼저 모둠을 골라 주세요.'); go('#/island'); return; }
    zone = mine.zone;
  }
  let out = await get(`/api/make/${zone}`);
  let v = out.village;
  const topic = out.topic;
  let m = JSON.parse(JSON.stringify(v)); // 고치는 중인 사본
  let dirty = false;
  let testRun = null;

  const page = h('div', { class: 'page' });
  const inner = h('div', { class: 'page-in' });
  page.append(inner);
  root.append(page);

  const editable = () => teacher || v.status === 'draft' || v.status === 'returned';
  const mark = () => { dirty = true; saveBtn.classList.add('coral'); };

  const saveBtn = h('button', { class: 'card backbtn', onclick: () => save(true) }, icon('save', 20), '저장');
  inner.append(h('div', { class: 'page-top' },
    h('button', { class: 'card backbtn', onclick: () => go('#/island') }, icon('back', 20, 2.6), '섬으로'),
    h('div', { class: 'card titlecard grow' },
      h('div', { class: 'logo z', style: { background: ZONE_COLOR[zone].main } }, villageMark(v)),
      h('div', null, h('h1', null, '우리 모둠이 만드는 마을'), h('p', null, `${v.makerGroup}모둠 제작 기록지 · ${v.solverGroup}모둠이 고칠 마을 · 제작 모둠과 선생님만 볼 수 있어요`))),
    saveBtn));
  const body = h('div');
  inner.append(body);

  async function save(notify) {
    if (!editable()) return true;
    try {
      out = await put(`/api/make/${zone}`, { village: m });
      v = out.village;
      m = JSON.parse(JSON.stringify(v));
      dirty = false;
      saveBtn.classList.remove('coral');
      if (notify) { toast('저장했어요.', 'good'); draw(); }
      return true;
    } catch (e) {
      toast(e.message, 'bad');
      return false;
    }
  }

  /** 글상자를 사본의 한 칸에 묶는다 */
  function bind(obj, key, el, { num = false } = {}) {
    el.disabled = !editable();
    el.addEventListener('input', () => { obj[key] = num ? (el.value === '' ? '' : Number(el.value)) : el.value; mark(); });
    return el;
  }
  const tin = (obj, key, ph, extra = {}) => bind(obj, key, input(obj[key] ?? '', { placeholder: ph || '', ...extra }));
  const tarea = (obj, key, ph, rows = 2) => bind(obj, key, textarea(obj[key] ?? '', { placeholder: ph || '', rows }));
  const nin = (obj, key, ph, extra = {}) => bind(obj, key, input(obj[key] ?? '', { type: 'number', placeholder: ph || '', class: 'inp sm', ...extra }), { num: true });
  const sm = (obj, key, ph, extra = {}) => bind(obj, key, input(obj[key] ?? '', { placeholder: ph || '', class: 'inp sm', ...extra }));
  const del = (fn) => (editable() ? h('button', { class: 'iconbtn', 'aria-label': '지우기', onclick: () => { fn(); mark(); draw(); } }, icon('trash', 16)) : null);
  const addBtn = (label, fn) => (editable() ? h('button', { class: 'btn sm', style: { alignSelf: 'flex-start', marginTop: '8px' }, onclick: () => { fn(); mark(); draw(); } }, icon('plus', 16), label) : null);
  const sect = (num, title, desc, ...kids) => h('div', { class: 'card sect' }, h('h2', null, num ? h('span', { class: 'num' }, num) : null, title), desc ? h('p', { class: 'desc' }, desc) : null, ...kids);

  function banner() {
    const st = v.status;
    if (st === 'approved') {
      return h('div', { class: 'card sect' },
        h('h2', null, icon('check', 22), v.example ? '수업안의 예시 마을이 들어 있어요' : '검토가 끝나 다른 모둠에 전달된 마을이에요'),
        h('p', { class: 'desc' }, v.solverStarted ? `${v.solverGroup}모둠이 이미 이 마을을 고치고 있어서 지금은 바꿀 수 없어요.` : '아래 내용은 보기만 할 수 있어요. 우리 모둠의 마을을 만들려면 하나를 골라 시작해요.'),
        v.solverStarted && !teacher ? null : h('div', { class: 'row wrap' },
          h('button', { class: 'btn teal', onclick: () => restart('copy') }, icon('pen', 18), '이 마을을 고쳐서 우리 마을 만들기'),
          h('button', { class: 'btn', onclick: () => restart('blank') }, '빈 기록지로 새로 만들기')));
    }
    if (st === 'submitted') return h('div', { class: 'note blue', style: { marginBottom: '16px' } }, '선생님께 제출했어요. 선생님이 마을을 직접 실행하고 편지를 검토하는 중이에요.');
    if (st === 'returned') return h('div', { class: 'note coral', style: { marginBottom: '16px' } }, h('b', null, '선생님이 돌려보냈어요 · '), v.review.note || '고칠 점을 확인하고 다시 제출해 주세요.');
    return h('div', { class: 'note', style: { marginBottom: '16px' } }, '실명이나 실제 집 주소, 개인의 가족 사정은 넣지 마세요. AI에는 가상 마을의 조건과 가상 주민의 상황만 전달돼요.');
  }

  async function restart(mode) {
    const msg = mode === 'copy' ? '이 마을을 우리 모둠의 초안으로 바꿀까요? 고친 뒤 선생님 검토를 다시 받아야 해요.' : '빈 제작 기록지로 새로 시작할까요? 지금 있는 마을 내용은 지워져요.';
    if (!(await confirmBox(msg, { ok: '시작하기', danger: mode === 'blank' }))) return;
    try {
      out = await post(`/api/make/${zone}/new`, { mode });
      v = out.village; m = JSON.parse(JSON.stringify(v)); testRun = null; dirty = false;
      draw();
      toast('이제 마을을 만들 수 있어요.', 'good');
    } catch (e) { toast(e.message, 'bad'); }
  }

  function draw() {
    const keep = page.scrollTop;
    clear(body);
    const rec = m.record;
    const t = topic;
    body.append(banner());

    body.append(sect('', `우리 모둠의 주제: ${t.no} ${t.label}`, t.concept,
      h('div', { class: 'note teal' }, h('b', null, '어떤 자료를 찾아볼까? '), t.guide),
      h('p', { class: 'small muted', style: { marginTop: '8px' } }, `자료 예시: ${t.data} · ${t.url.replace('https://', '')} (다른 지역을 고르면 그 지역의 공공데이터나 통계를 찾아도 돼요)`)));

    // 1. 실제 지역의 자료
    body.append(sect('1', '실제 지역의 자료를 확인하세요', '자료가 어느 지역과 시기를 다루는지 먼저 확인해요. 출처와 실제 값을 단위까지 적어요.',
      h('div', { class: 'stack' },
        h('div', { class: 'grid2' }, field('조사할 지역 한 곳', tin(rec, 'region', '시·군·구나 읍·면·동 이름까지만')), field('알아보려는 질문', tin(rec, 'question'))),
        field('자료명과 제공 기관', tin(rec, 'sourceName')),
        h('div', { class: 'grid2' }, field('기준일과 지역 단위', tin(rec, 'sourceBase', '예: 2024년 12월 · 읍면동')), field('출처 주소', tin(rec, 'sourceUrl'))),
        h('div', { class: 'grid2' }, field('비교한 항목', tin(rec, 'compared')), field('실제 값과 단위', tin(rec, 'realValue', '예: 1,250명 → 1,000명'))),
        field('자료의 양, 형식, 갱신 주기를 고려할 때 이 자료를 고른 이유', tin(rec, 'whyData')),
        field('자료만으로 확인하기 어려운 점', tin(rec, 'limits')))));

    // 2. 마을의 조건
    const condOptions = () => m.conditions.map((c) => [c.id, c.name || '(이름 없는 조건)']);
    const valuesOf = (condId) => { const c = m.conditions.find((x) => x.id === condId); return c ? [...new Set([c.value, ...(c.options || [])])].filter(Boolean) : []; };

    const condRows = h('div', { class: 'stack tight' });
    m.conditions.forEach((c, i) => {
      const others = input((c.options || []).filter((o) => o !== c.value).join(', '), { placeholder: '바뀔 수 있는 다른 값 (쉼표로 구분)', class: 'inp sm', disabled: !editable() });
      others.addEventListener('input', () => { c.options = [c.value, ...others.value.split(',').map((x) => x.trim()).filter(Boolean)]; mark(); });
      const kind = select(c.kind, [['assumed', '수업용 가정'], ['real', '실제 자료에서']], { class: 'inp sm', style: { width: '128px' }, disabled: !editable() });
      kind.addEventListener('change', () => { c.kind = kind.value; mark(); });
      const time = h('label', { class: 'check small', title: '값이 09:00 같은 시각이면 표시' }, h('input', { type: 'checkbox', checked: !!c.time, disabled: !editable(), onchange: (e) => { c.time = e.target.checked; mark(); } }), '시각');
      condRows.append(h('div', { class: 'row' },
        sm(c, 'name', '조건 이름 — 예: 정류장 의자', { style: { flex: '1.4' } }),
        sm(c, 'value', '처음 값 — 예: 없음', { style: { flex: '1' } }),
        h('div', { style: { flex: '1.3' } }, others), kind, time, del(() => m.conditions.splice(i, 1))));
    });

    const projRows = h('div', { class: 'stack tight' });
    m.projects.forEach((p, i) => {
      if (!p.sets || !p.sets.length) p.sets = [{ cond: m.conditions[0] ? m.conditions[0].id : '', value: '' }];
      const st = p.sets[0];
      const condSel = select(st.cond, condOptions(), { class: 'inp sm', disabled: !editable() });
      const valSel = select(st.value, [['', '새 값 고르기'], ...valuesOf(st.cond).map((x) => [x, x])], { class: 'inp sm', disabled: !editable() });
      condSel.addEventListener('change', () => { st.cond = condSel.value; st.value = ''; mark(); draw(); });
      valSel.addEventListener('change', () => { st.value = valSel.value; mark(); });
      const prop = select(p.prop || 'box', Object.entries(PROPS), { class: 'inp sm', style: { width: '128px' }, disabled: !editable() });
      prop.addEventListener('change', () => { p.prop = prop.value; mark(); });
      projRows.append(h('div', { class: 'row' },
        sm(p, 'name', '사업 이름 — 예: 정류장에 의자 놓기', { style: { flex: '1.5' } }),
        h('div', { style: { flex: '1.1' } }, condSel), h('span', { class: 'muted' }, '→'), h('div', { style: { flex: '1' } }, valSel),
        nin(p, 'cost', '비용', { min: 1, max: 100, style: { width: '74px' } }), h('span', { class: 'small muted' }, '도토리'), prop, del(() => m.projects.splice(i, 1))));
    });

    const people = h('div', { class: 'stack' });
    m.residents.forEach((r, ri) => {
      const acts = h('div', { class: 'stack tight' });
      (r.actions || []).forEach((a, ai) => {
        if (!a.requires) a.requires = [];
        const reqs = h('div', { class: 'row wrap', style: { gap: '6px' } });
        a.requires.forEach((q, qi) => {
          const cs = select(q.cond, condOptions(), { class: 'inp sm', style: { width: 'auto', maxWidth: '220px' }, disabled: !editable() });
          const cur = Array.isArray(q.value) ? q.value[0] : q.value;
          const vs = select(cur, [['', '값'], ...valuesOf(q.cond).map((x) => [x, x])], { class: 'inp sm', style: { width: 'auto', maxWidth: '200px' }, disabled: !editable() });
          cs.addEventListener('change', () => { q.cond = cs.value; q.value = ''; mark(); draw(); });
          vs.addEventListener('change', () => { q.value = vs.value; mark(); });
          reqs.append(h('span', { class: 'row', style: { gap: '4px' } }, cs, h('span', { class: 'small muted' }, '='), vs, del(() => a.requires.splice(qi, 1))));
        });
        if (editable() && a.requires.length < 3) reqs.append(h('button', { class: 'btn sm ghost', onclick: () => { a.requires.push({ cond: m.conditions[0] ? m.conditions[0].id : '', value: '' }); mark(); draw(); } }, icon('plus', 14), '필요한 조건'));
        const ach = h('label', { class: 'check small nowrap' }, h('input', { type: 'checkbox', checked: !!a.achieves, disabled: !editable(), onchange: (e) => { a.achieves = e.target.checked; mark(); } }), '이 행동이면 바라던 일을 이룸');
        const move = (d) => (editable() ? h('button', { class: 'iconbtn', title: d < 0 ? '위로' : '아래로', onclick: () => { const j = ai + d; if (j < 0 || j >= r.actions.length) return; [r.actions[ai], r.actions[j]] = [r.actions[j], r.actions[ai]]; mark(); draw(); } }, icon(d < 0 ? 'back' : 'next', 14)) : null);
        acts.append(h('div', { class: 'subcard', style: { margin: 0, padding: '10px 12px' } },
          h('div', { class: 'row' }, h('span', { class: 'tag line' }, `${ai + 1}순위`), sm(a, 'label', '행동 — 예: 동쪽 입구로 나가 정류장으로 간다', { style: { flex: 1 } }), move(-1), move(1), del(() => r.actions.splice(ai, 1))),
          h('div', { class: 'row wrap', style: { marginTop: '6px' } }, h('span', { class: 'small muted' }, a.requires.length ? '할 수 있는 조건:' : '언제나 할 수 있음'), reqs),
          h('div', { class: 'row wrap', style: { marginTop: '6px' } },
            nin(a, 'distance', '거리(m)', { style: { width: '92px' }, min: 0 }), nin(a, 'minutes', '걸리는 시간(분)', { style: { width: '128px' }, min: 0 }),
            sm(a, 'arrive', '도착 시각 08:56', { style: { width: '132px' } }), ach),
          h('div', { style: { marginTop: '6px' } }, sm(a, 'say', '(선택) 주민이 이 행동을 했을 때 할 법한 말 — 연결이 끊겼을 때 대체 편지에 쓰여요'))));
      });
      const look = select(r.look || '', LOOKS, { class: 'inp sm', style: { width: '140px' }, disabled: !editable() });
      look.addEventListener('change', () => { r.look = look.value; mark(); });
      const dlCond = select(r.deadlineCond || '', [['', '직접 입력'], ...m.conditions.filter((c) => c.time).map((c) => [c.id, `조건: ${c.name}`])], { class: 'inp sm', style: { width: '170px' }, disabled: !editable() });
      dlCond.addEventListener('change', () => { r.deadlineCond = dlCond.value; mark(); draw(); });
      const tw = select(r.timeWord || '도착', [['도착', '"도착" 시각'], ['마침', '"마침" 시각']], { class: 'inp sm', style: { width: '120px' }, disabled: !editable() });
      tw.addEventListener('change', () => { r.timeWord = tw.value; mark(); });
      people.append(h('div', { class: 'subcard' },
        h('h4', null, icon('user', 18), `주민 ${ri + 1}`, h('span', { class: 'right' }, del(() => m.residents.splice(ri, 1)))),
        h('div', { class: 'row wrap' }, sm(r, 'name', '이름 (가상의 이름)', { style: { width: '150px' } }), look, sm(r, 'goal', '목표 — 예: 버스를 타고 아침 수업에 가기', { style: { flex: 1, minWidth: '240px' } })),
        h('div', { style: { marginTop: '6px' } }, sm(r, 'profile', '생활 조건 — 예: 휠체어를 이용한다. 오전 8시 50분에 출발하고 분당 50m로 이동한다.')),
        h('div', { class: 'row wrap', style: { marginTop: '6px' } },
          h('span', { class: 'small muted' }, '시간 계산(선택):'),
          sm(r, 'depart', '출발 08:50', { style: { width: '110px' } }), nin(r, 'speed', '속도 (m/분)', { style: { width: '110px' }, min: 1 }),
          h('span', { class: 'small muted' }, '기준 시각'), dlCond, r.deadlineCond ? null : sm(r, 'deadline', '09:00', { style: { width: '90px' } }),
          sm(r, 'deadlineLabel', '기준 이름 — 예: 버스 출발', { style: { width: '170px' } }), tw),
        h('div', { class: 'lbl', style: { margin: '10px 0 6px' } }, '할 수 있는 행동 — 하고 싶은 순서대로. 규칙으로 실행할 때는 위에서부터 가능한 첫 행동을 해요.'),
        acts,
        addBtn('행동 추가', () => { r.actions = r.actions || []; r.actions.push({ id: uid('a_'), label: '', requires: [], achieves: false, say: '' }); })));
    });

    body.append(sect('2', '자료를 마을의 조건으로 바꾸세요', '원래 값은 그대로 남기세요. 단위를 바꾸거나 비율을 줄였다면 어떻게 바꾸었는지 적어요. 예: 실제로 인구가 20% 줄었다면 가상 마을은 100명에서 80명으로.',
      h('div', { class: 'stack' },
        h('div', { class: 'grid2' }, field('가상 마을 이름', tin(m, 'name', '예: 나루마을')), field('실제 자료에서 가져온 사실', tin(rec, 'fromReal'))),
        h('div', { class: 'grid2' }, field('수업용으로 바꾼 값과 바꾼 이유', tin(rec, 'converted')), field('별도로 가정한 생활 조건과 그 이유', tin(rec, 'assumed'))),
        h('div', { class: 'subcard' }, h('h4', null, '마을 조건표'), h('p', { class: 'small muted', style: { margin: '-4px 0 8px' } }, '해결 모둠이 보게 될 조건이에요. 실제 자료에서 온 값과 수업용 가정을 구분해요.'), condRows,
          addBtn('조건 추가', () => m.conditions.push({ id: uid('c_'), name: '', value: '', options: [], kind: 'assumed', time: false }))),
        h('div', { class: 'subcard' }, h('h4', null, '해결 모둠이 변경할 수 있는 조건과 예상 비용'), h('p', { class: 'small muted', style: { margin: '-4px 0 8px' } }, '사업 하나가 조건 하나를 새 값으로 바꿔요. 새 값은 조건표의 "바뀔 수 있는 다른 값"에 먼저 적어요. 이 마을의 한도는 ' + v.limit + '도토리예요.'), projRows,
          addBtn('사업 추가', () => m.projects.push({ id: uid('p_'), name: '', cost: 5, prop: 'box', sets: [{ cond: m.conditions[0] ? m.conditions[0].id : '', value: '' }] }))),
        h('div', null, h('div', { class: 'lbl', style: { marginBottom: '6px' } }, '주민 두 사람의 이름과 목표, 할 수 있는 행동'), people,
          m.residents.length < 4 ? addBtn('주민 추가', () => m.residents.push({ id: uid('r_'), name: '', look: '', profile: '', goal: '', depart: '', speed: '', deadline: '', deadlineCond: '', deadlineLabel: '', timeWord: '도착', actions: [{ id: uid('a_'), label: '', requires: [], achieves: false, say: '' }] })) : null),
        field('두 주민이 같은 상황에서 서로 다르게 행동할 수 있는 조건', tin(rec, 'diff')),
        field('모둠이 만든 구체적인 문제 한 가지', tarea(rec, 'problem', '문제는 한 가지만 담아요. 이 칸은 해결 모둠에게 보이지 않아요.')),
        h('div', { class: 'grid2' }, field('초기 상태에서 이 문제를 확인할 수 있는 장면', tin(rec, 'scene')), field('해결 모둠이 변경할 수 있는 조건과 예상 비용 (요약)', tin(rec, 'changeable'))))));

    // 3. 시험과 첫 편지
    const runBox = h('div');
    const drawRun = () => {
      clear(runBox);
      if (!testRun) return;
      if (testRun.issues.length) runBox.append(h('div', { class: 'note coral', style: { marginBottom: '8px' } }, '아직 빠진 것: ', testRun.issues.join(' / ')));
      runBox.append(h('div', { class: 'stack tight' }, testRun.run.residents.map((r) => {
        const o = chosenOption(r);
        return h('div', { class: 'runrow' },
          h('div', { class: 'row' }, h('span', { class: 'nm' }, r.name), o ? h('span', { class: `tag ${o.goalMet ? 'teal' : 'coral'}` }, o.goalMet ? '목표 이룸' : '목표 못 이룸') : null),
          h('div', { class: 'act' }, o ? o.label : '할 수 있는 행동이 없어요'),
          h('div', { class: 'facts' }, optionFacts(o, r).map((f) => h('span', { class: 'fact' }, f))),
          h('div', { class: 'optlist' }, r.options.filter((x) => !o || x.id !== o.id).map((x) => h('div', { class: `opt ${x.available ? '' : 'blocked'}` }, h('i', null, x.available ? '가능' : '못 함'), h('span', null, x.label, x.available ? '' : ` — ${x.blockedBy.map((b) => `${b.name}: ${b.have}`).join(', ')}`)))));
      })));
    };
    drawRun();

    const fl = m.firstLetter;
    const sender = select(fl.residentId, m.residents.map((r) => [r.id, r.name || '(이름 없음)']), { style: { width: '200px' }, disabled: !editable() });
    sender.addEventListener('change', () => { fl.residentId = sender.value; mark(); });
    const letter = tarea(fl, 'text', '주민이 다른 모둠에 보낼 첫 편지 (세 문장 안팎)', 4);
    const draftBox = h('div');
    const drawDraft = () => {
      clear(draftBox);
      if (!v.firstLetter.draft) return;
      const chk = v.firstLetter.check || {};
      draftBox.append(h('div', { class: 'subcard' },
        h('h4', null, icon('spark', 18), 'AI 주민이 쓴 초안', h('span', { class: `tag ${chk.ok ? 'teal' : 'coral'}` }, chk.ok ? `자동 검사 통과${chk.tries > 1 ? ` (${chk.tries}번째에)` : ''}` : '고칠 곳이 있어요')),
        h('p', { style: { fontSize: '16px', lineHeight: 1.7 } }, v.firstLetter.draft),
        chk.violations && chk.violations.length ? h('div', { class: 'note coral', style: { marginTop: '8px' } }, '자동 검사에서 걸린 부분: ', chk.violations.join(' / ')) : null,
        chk.history && chk.history.length > 1 ? h('details', { style: { marginTop: '6px' } }, h('summary', { class: 'small muted', style: { cursor: 'pointer' } }, 'AI가 처음에 쓴 글과 걸러진 까닭 보기'), h('pre', { class: 'log' }, chk.history.map((x) => `[${x.try}번째] ${x.text}\n  → ${x.violations.length ? x.violations.join(' / ') : '통과'}`).join('\n'))) : null,
        editable() ? h('button', { class: 'btn sm', style: { marginTop: '10px' }, onclick: () => { fl.text = v.firstLetter.draft; letter.value = fl.text; mark(); toast('초안을 편지 칸에 옮겼어요. 소리 내어 읽고 고쳐 보세요.'); } }, '이 초안을 편지 칸으로 옮기기') : null));
    };
    drawDraft();

    const warn = out.warnings && out.warnings.length ? h('div', { class: 'note coral' }, '지금 편지에서 자동 검사에 걸린 표현: ', out.warnings.join(' / ')) : null;
    const chkRan = h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!rec.checkRan, disabled: !editable(), onchange: (e) => { rec.checkRan = e.target.checked; mark(); } }), '우리 모둠이 직접 실행해 편지의 상황과 화면이 일치하는지 확인했습니다.');
    const chkNo = h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!rec.checkNoAnswer, disabled: !editable(), onchange: (e) => { rec.checkNoAnswer = e.target.checked; mark(); } }), '편지에 주제명, 문제의 원인, 해결책을 직접 쓰지 않았습니다.');

    body.append(sect('3', '첫 편지를 작성하고 마을을 시험하세요', '초기 마을을 실행해 주민이 겪는 일이 의도대로 나오는지 먼저 확인해요.',
      h('div', { class: 'stack' },
        h('div', { class: 'row wrap' },
          h('button', { class: 'btn teal', onclick: async (e) => { await busy(e.currentTarget, async () => { if (dirty && !(await save(false))) return; testRun = await post(`/api/make/${zone}/test`, { projects: [] }); drawRun(); }); } }, icon('play', 18), '초기 마을 시험 실행'),
          m.projects.length ? h('button', { class: 'btn', onclick: async (e) => { await busy(e.currentTarget, async () => { if (dirty && !(await save(false))) return; testRun = await post(`/api/make/${zone}/test`, { projects: m.projects.map((p) => p.id).slice(0, 1) }); drawRun(); toast(`'${m.projects[0].name}'만 켜고 실행했어요.`); }); } }, '첫 번째 사업만 켜고 실행') : null),
        runBox,
        h('div', { class: 'subcard' }, h('h4', null, 'AI 주민에게 첫 편지를 부탁하는 방법'),
          h('p', { class: 'small', style: { fontStyle: 'italic', lineHeight: 1.7 } }, '“너는 이 마을의 주민이야. 언제 어디에서 무엇을 하려 했고 어떤 일이 있었는지 세 문장 안팎으로 들려줘. 마을을 고쳐 줄 학생에게 편지를 써 줘. 문제 이름, 원인 분석, 해결책은 쓰지 마. 내가 준 조건에 없는 사실이나 숫자도 만들지 마.”'),
          h('p', { class: 'small muted', style: { marginTop: '6px' } }, 'AI에는 위 조건표, 주민의 목표, 초기 실행 결과만 전달돼요. 조사한 실제 지역 이름과 "문제 한 가지" 칸은 전달되지 않아요.'),
          h('div', { class: 'row wrap', style: { marginTop: '10px' } }, h('span', { class: 'lbl' }, '보내는 주민'), sender,
            editable() ? h('button', { class: 'btn coral', onclick: async (e) => { await busy(e.currentTarget, async () => {
              if (!(await save(false))) return;
              const res = await post(`/api/make/${zone}/letter`, { residentId: sender.value });
              v = res.village; m.firstLetter.residentId = v.firstLetter.residentId;
              drawDraft();
              toast(res.check.ok ? 'AI 주민의 초안이 도착했어요.' : '초안이 도착했지만 고칠 곳이 있어요.', res.check.ok ? 'good' : '');
            }); } }, icon('spark', 18), 'AI 주민에게 첫 편지 부탁하기') : null)),
        draftBox,
        field('주민이 다른 모둠에 보낼 첫 편지', letter, '생성된 글을 소리 내어 읽어 보세요. 상황을 짐작할 단서는 남기되 정답이 그대로 보이는 표현은 고치세요.'),
        warn,
        field('AI가 만든 초안에서 고친 표현과 그 이유', tin(rec, 'editNote')),
        h('div', { class: 'stack tight' }, chkRan, chkNo),
        editable() && v.status !== 'approved' ? h('div', { class: 'row wrap' },
          h('button', { class: 'btn', onclick: () => save(true) }, icon('save', 18), '저장'),
          h('button', { class: 'btn teal big', onclick: async (e) => { await busy(e.currentTarget, async () => {
            if (!(await save(false))) return;
            if (!(await confirmBox('마을과 첫 편지를 선생님께 제출할까요? 제출한 뒤에는 돌려받기 전까지 고칠 수 없어요.', { ok: '제출하기' }))) return;
            out = await post(`/api/make/${zone}/submit`, {});
            v = out.village; m = JSON.parse(JSON.stringify(v));
            toast('선생님께 제출했어요.', 'good');
            draw();
          }); } }, icon('send', 18), '선생님께 제출하기'),
          h('span', { class: 'small muted' }, '교사에게는 이 기록지와 마을을 함께 제출합니다. 다른 모둠에는 검토를 마친 첫 편지와 초기 마을만 전달됩니다.')) : null)));
    page.scrollTop = keep;
  }

  draw();
  const onLeave = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', onLeave);
  return () => window.removeEventListener('beforeunload', onLeave);
}
