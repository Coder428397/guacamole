// 교사실 — 마을 검토, 문제 확인, 시청 편지, 대체 편지 확인, 신고와 AI 기록, AI 연결
import { get, post, session } from '../api.js';
import { h, clear, icon, toast, field, input, textarea, select, toggle, acorn, busy, confirmBox, ZONE_COLOR, DECISION, when, villageName, villageMark, josa } from '../ui.js';
import { go, askTeacher, leaveTeacher } from '../nav.js';
import { chosenOption, optionFacts, TOPICS } from '../sim.js';

const CHECKS = [
  '자료의 기준일과 지역, 단위가 맞고 원자료와 수업용 가정이 구분되는가?',
  '초기 상태에서 주민이 겪은 일을 재현할 수 있고, 학생이 바꿀 수 있는 조건이 있는가?',
  '편지에 생활 속 단서가 충분한가? 문제 이름이나 원인, 권장 사업이 그대로 드러나지 않는가?',
  '실제 인물의 이름·주소, 비하 표현, 특정 집단이나 지역에 대한 편견을 걸러 냈는가?',
  '제목과 파일명, 지도 범례, 첫 화면의 선택지에서도 정답을 짐작하게 하는 표현을 지웠는가?',
];
const STATUS = { draft: ['', '만드는 중'], submitted: ['wait', '검토 기다림'], returned: ['bad', '돌려보냄'], approved: ['ok', '배부함'] };

export async function mount(root) {
  if (session.role !== 'teacher') {
    const ok = await askTeacher();
    if (!ok) go('#/island');
    return;
  }
  let data;
  try {
    data = await get('/api/teacher/all');
  } catch (e) {
    if (e.status === 401) { leaveTeacher(); return; }
    throw e;
  }
  let tab = sessionStorage.getItem('dotori.ttab') || 'flow';
  let zone = sessionStorage.getItem('dotori.tzone') || 'A';

  const page = h('div', { class: 'page' });
  const inner = h('div', { class: 'page-in' });
  page.append(inner);
  root.append(page);

  const tabsEl = h('div', { class: 'ttabs' });
  const body = h('div');
  inner.append(
    h('div', { class: 'page-top' },
      h('button', { class: 'card backbtn', onclick: () => go('#/island') }, icon('back', 20, 2.6), '섬으로'),
      h('div', { class: 'card titlecard grow' },
        h('div', { class: 'logo' }, icon('gear', 30, 2.2)),
        h('div', null, h('h1', null, '교사실'), h('p', null, '도토리에서 온 편지 · 검토와 확인은 여기서')))),
    tabsEl, body);

  const act = async (path, payload, okMsg) => {
    try {
      const out = await post(path, payload);
      if (out && out.villages) data = out;
      if (okMsg) toast(okMsg, 'good');
      draw();
      return out;
    } catch (e) {
      toast(e.message, 'bad');
      return null;
    }
  };
  const V = () => data.villages;
  const byZone = (z) => V().find((v) => v.zone === z);
  const counts = () => ({
    review: V().filter((v) => v.status === 'submitted').length,
    confirm: V().filter((v) => v.solve.problem.status === 'requested').length,
    letter: V().filter((v) => v.solve.versions.first && (!v.solve.cityLetter || (v.solve.complaint && v.solve.complaint.source === 'fallback' && !v.solve.complaint.verified))).length,
    report: data.reports.filter((r) => !r.resolved).length,
  });

  function draw() {
    const c = counts();
    const tabs = [['flow', '수업 진행'], ['review', '마을 검토', c.review], ['confirm', '문제 확인', c.confirm], ['letter', '편지', c.letter], ['log', '신고 · AI 기록', c.report], ['set', '설정 · AI 연결', data.ai.ready ? 0 : '!']];
    clear(tabsEl);
    for (const [key, label, n] of tabs) {
      tabsEl.append(h('button', { class: tab === key ? 'on' : '', onclick: () => { tab = key; sessionStorage.setItem('dotori.ttab', key); draw(); } }, label, n ? h('span', { class: 'n' }, n) : null));
    }
    const keep = page.scrollTop;
    clear(body).append({ flow: tabFlow, review: tabReview, confirm: tabConfirm, letter: tabLetter, log: tabLog, set: tabSet }[tab]());
    page.scrollTop = keep;
  }

  const zbadge = (z) => h('span', { class: 'zbadge', title: villageName(byZone(z)), style: { background: ZONE_COLOR[z].main } }, villageMark(byZone(z)));
  const statusDot = (v) => h('span', { class: `statusdot ${STATUS[v.status][0]}` }, STATUS[v.status][1]);
  const zonePicker = (filter) => h('div', { class: 'row wrap', style: { marginBottom: '14px' } }, V().map((v) => h('button', {
    class: `btn sm ${zone === v.zone ? 'teal' : ''}`,
    onclick: () => { zone = v.zone; sessionStorage.setItem('dotori.tzone', zone); draw(); },
  }, villageName(v), filter && filter(v) ? h('span', { class: 'tag coral' }, '할 일') : null)));

  function runList(run, { judge = true } = {}) {
    if (!run) return h('p', { class: 'muted small' }, '실행 기록이 없어요.');
    return h('div', { class: 'stack tight' }, run.residents.map((r) => {
      const o = chosenOption(r);
      return h('div', { class: 'runrow' },
        h('div', { class: 'row' }, h('span', { class: 'nm' }, r.name),
          r.by === 'ai' ? h('span', { class: 'tag purple' }, 'AI 주민') : null,
          judge && o ? h('span', { class: `tag ${o.goalMet ? 'teal' : 'coral'}` }, o.goalMet ? '목표 이룸' : '목표 못 이룸') : null),
        h('div', { class: 'small muted' }, `목표: ${r.goal}`),
        h('div', { class: 'act' }, o ? o.label : '-'),
        h('div', { class: 'facts' }, optionFacts(o, r).map((f) => h('span', { class: `fact ${/늦음/.test(f) ? 'late' : ''}` }, f))));
    }));
  }

  // ── 수업 진행
  function tabFlow() {
    const wrap = h('div');
    const c = counts();
    const todo = [];
    if (!data.ai.ready) todo.push(['AI가 아직 연결되지 않았어요. API 키를 넣어 주세요.', 'set']);
    if (c.review) todo.push([`검토를 기다리는 마을이 ${c.review}곳 있어요.`, 'review']);
    if (c.confirm) todo.push([`문제와 근거 확인을 요청한 모둠이 ${c.confirm}곳 있어요.`, 'confirm']);
    if (c.letter) todo.push([`시청 편지를 쓰거나 대체 편지를 확인할 모둠이 ${c.letter}곳 있어요.`, 'letter']);
    if (c.report) todo.push([`학생이 신고한 편지가 ${c.report}건 있어요.`, 'log']);
    if (todo.length) {
      wrap.append(h('div', { class: 'card sect' }, h('h2', null, '지금 할 일'),
        h('div', { class: 'stack tight' }, todo.map(([text, key]) => h('button', { class: 'note', style: { textAlign: 'left', cursor: 'pointer' }, onclick: () => { tab = key; draw(); } }, text, ' →')))));
    }
    const t = h('table', { class: 't' }, h('tr', null, ['', '마을', '제작 → 해결', '주제 (교사만 봄)', '상태', '해결 모둠의 단계', '도토리 (1차 / 최종 / 한도)', ''].map((x) => h('th', null, x))));
    for (const v of V()) {
      const s = v.solve;
      t.append(h('tr', null,
        h('td', null, zbadge(v.zone)),
        h('td', null, h('b', null, villageName(v)), v.example ? h('div', { class: 'small muted' }, '예시 마을') : null),
        h('td', { class: 'nowrap' }, `${v.makerGroup}모둠 → ${v.solverGroup}모둠`),
        h('td', null, `${TOPICS[v.topic].no} ${TOPICS[v.topic].label}`),
        h('td', null, statusDot(v)),
        h('td', null, v.status === 'approved' ? h('div', null, h('div', { class: 'steps', style: { width: '120px', marginBottom: '4px' } }, [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => h('i', { class: n < v.step.n ? 'on' : n === v.step.n ? 'now' : '' }))), h('span', { class: 'small' }, v.step.label)) : h('span', { class: 'muted small' }, '-')),
        h('td', { class: 'num' }, `${s.versions.first ? s.versions.first.cost : '-'} / ${s.versions.final ? s.versions.final.cost : '-'} / ${v.limit}`),
        h('td', null, v.status === 'approved' ? h('button', { class: 'btn sm', onclick: () => go(`#/village/${v.zone}`) }, '마을 보기') : null)));
    }
    const used = V().reduce((a, v) => a + (v.solve.versions.final ? v.solve.versions.final.cost : 0), 0);
    const limits = V().reduce((a, v) => a + v.limit, 0);
    wrap.append(h('div', { class: 'card sect' }, h('h2', null, '다섯 마을'), h('div', { style: { overflowX: 'auto' } }, t),
      h('div', { class: 'row wrap', style: { marginTop: '12px' } },
        h('span', { class: 'lbl' }, '도토리 전체 예산'), acorn(data.settings.budgetTotal),
        h('span', { class: 'lbl' }, '마을별 한도의 합'), acorn(limits),
        h('span', { class: 'lbl' }, '최종본에 남은 사업비'), acorn(used))));

    // 한도 · 배정 · 열기
    const limitInputs = {};
    wrap.append(h('div', { class: 'card sect' }, h('h2', null, '수업 전 설정'),
      h('p', { class: 'desc' }, '다섯 모둠이 동시에 작업할 수 있도록 마을별 사용 한도를 미리 정해 둡니다. 시험한 안을 취소하면 비용은 되돌아가고, 최종본에 남은 사업비만 합산합니다.'),
      h('div', { class: 'row wrap', style: { marginBottom: '14px' } },
        V().map((v) => { limitInputs[v.zone] = input(v.limit, { type: 'number', min: 0, max: 100, class: 'inp sm', style: { width: '74px' } }); return h('label', { class: 'row', style: { gap: '6px' } }, zbadge(v.zone), h('span', { class: 'small' }, villageName(v)), limitInputs[v.zone]); }),
        h('button', { class: 'btn sm teal', onclick: () => act('/api/teacher/settings', { limits: Object.fromEntries(Object.entries(limitInputs).map(([z, el]) => [z, el.value])) }, '한도를 저장했어요.') }, '한도 저장')),
      h('div', { class: 'row wrap', style: { marginBottom: '14px' } },
        h('span', { class: 'lbl' }, '제작 모둠과 해결 모둠 배정'),
        (() => {
          const cur = ((V()[0].solverGroup - V()[0].makerGroup + 5) % 5) || 1;
          const sel = select(cur, [[1, '바로 다음 모둠이 해결 (1→2, …, 5→1)'], [2, '두 칸 옆 모둠이 해결 (1→3)'], [3, '세 칸 옆 모둠이 해결 (1→4)'], [4, '네 칸 옆 모둠이 해결 (1→5)']], { class: 'inp sm', style: { width: 'auto' } });
          return [sel, h('button', { class: 'btn sm', onclick: () => act('/api/teacher/settings', { shift: sel.value }, '배정을 바꿨어요.') }, '배정 적용')];
        })()),
      h('div', { class: 'stack tight' },
        h('label', { class: 'row' }, toggle(data.settings.showOpen, (val) => act('/api/teacher/settings', { showOpen: val }, val ? '다른 모둠의 마을을 볼 수 있게 열었어요.' : '닫았어요.')), h('span', null, h('b', null, '5차시 · 시연 열기'), ' — 다른 모둠이 고친 마을을 구경할 수 있게 합니다 (보기만 가능)')),
        h('label', { class: 'row' }, toggle(data.settings.islandOpen, (val) => act('/api/teacher/settings', { islandOpen: val }, val ? '섬 전체 탐구를 열었어요.' : '닫았어요.')), h('span', null, h('b', null, '6차시 · 섬 전체 탐구 열기'), ' — 다섯 최종본을 한 화면에 모아 함께 읽습니다'),
          data.settings.islandOpen ? h('button', { class: 'btn sm right', onclick: () => go('#/city') }, '다섯 마을 함께 읽기 →') : null))));
    return wrap;
  }

  // ── 마을 검토 (2차시 수업 후)
  function tabReview() {
    const wrap = h('div');
    wrap.append(zonePicker((v) => v.status === 'submitted'));
    const v = byZone(zone);
    const rec = v.record;
    const checks = [...v.review.checks];
    const letter = textarea(v.firstLetter.text, { rows: 4 });
    const note = input(v.review.note, { placeholder: '제작 모둠에게 남길 말 (돌려보낼 때 보여요)' });
    const changes = input(v.review.changes, { placeholder: '교사가 고친 내용 (수정 사항)' });
    const sender = v.residents.find((r) => r.id === v.firstLetter.residentId);
    const payload = (action) => ({ zone: v.zone, checks, note: note.value, changes: changes.value, letterText: letter.value, action });

    wrap.append(h('div', { class: 'card sect' },
      h('h2', null, zbadge(v.zone), villageName(v), h('span', { class: 'right' }, statusDot(v))),
      h('p', { class: 'desc' }, `${v.makerGroup}모둠 제작 → ${v.solverGroup}모둠 해결 · 주제 ${TOPICS[v.topic].no} ${TOPICS[v.topic].label}`),
      v.issues.length ? h('div', { class: 'note coral', style: { marginBottom: '12px' } }, '아직 빠진 것: ', v.issues.join(' / ')) : null,
      h('div', { class: 'grid2' },
        h('div', { class: 'subcard', style: { margin: 0 } }, h('h4', null, '제작 기록지 (제작 모둠과 교사만 열람)'),
          h('dl', { class: 'kv', style: { gridTemplateColumns: '130px 1fr' } },
            h('dt', null, '조사할 지역'), h('dd', null, rec.region || '-'),
            h('dt', null, '알아보려는 질문'), h('dd', null, rec.question || '-'),
            h('dt', null, '자료와 제공 기관'), h('dd', null, rec.sourceName || '-'),
            h('dt', null, '기준일·지역 단위'), h('dd', null, rec.sourceBase || '-'),
            h('dt', null, '출처 주소'), h('dd', null, rec.sourceUrl || '-'),
            h('dt', null, '비교한 항목'), h('dd', null, rec.compared || '-'),
            h('dt', null, '실제 값과 단위'), h('dd', null, rec.realValue || '-'),
            h('dt', null, '자료의 한계'), h('dd', null, rec.limits || '-'),
            h('dt', null, '수업용으로 바꾼 값'), h('dd', null, rec.converted || '-'),
            h('dt', null, '가정한 생활 조건'), h('dd', null, rec.assumed || '-'),
            h('dt', null, '만든 문제 한 가지'), h('dd', null, h('b', null, rec.problem || '-')),
            h('dt', null, '문제가 보이는 장면'), h('dd', null, rec.scene || '-'),
            h('dt', null, '바꿀 수 있는 조건'), h('dd', null, rec.changeable || '-'),
            h('dt', null, 'AI 초안에서 고친 표현'), h('dd', null, rec.editNote || '-'))),
        h('div', { class: 'stack' },
          h('div', { class: 'subcard', style: { margin: 0 } }, h('h4', null, '초기 마을을 직접 실행한 결과'), runList(v.initialPreview)),
          h('div', { class: 'subcard', style: { margin: 0 } }, h('h4', null, '조건과 사업'),
            h('div', { class: 'small' }, v.conditions.map((c) => h('div', null, h('b', null, c.name), ` : ${c.value} `, h('span', { class: `tag ${c.kind === 'real' ? 'real' : 'assumed'}` }, c.kind === 'real' ? '실제 자료' : '가정')))),
            h('div', { class: 'small', style: { marginTop: '8px' } }, v.projects.map((p) => h('div', null, '· ', p.name, ' ', acorn(p.cost)))))))),
    h('div', { class: 'card sect' },
      h('h2', null, '첫 편지', sender ? h('span', { class: 'tag orange' }, `${sender.name}이(가) 보냄`) : null),
      h('p', { class: 'desc' }, '편지를 처음 받는 학생의 입장에서 읽어 보세요. 문제가 여러 개 섞였거나 편지와 화면이 서로 다르면 필요한 부분만 고칩니다.'),
      letter,
      v.warnings.length ? h('div', { class: 'note coral', style: { marginTop: '8px' } }, '자동 검사에서 걸린 표현: ', v.warnings.join(' / ')) : h('div', { class: 'note teal', style: { marginTop: '8px' } }, '자동 검사 통과: 기록에 없는 숫자, 문제 이름, 사업 이름, 개인정보가 보이지 않아요. (최종 판단은 선생님이 해 주세요)'),
      v.firstLetter.draft ? h('details', { style: { marginTop: '8px' } }, h('summary', { class: 'small muted', style: { cursor: 'pointer' } }, 'AI 주민이 쓴 초안 보기'), h('pre', { class: 'log' }, v.firstLetter.draft)) : null),
    h('div', { class: 'card sect' },
      h('h2', null, '교환하기 전 확인'),
      h('div', { class: 'stack tight', style: { marginBottom: '12px' } }, CHECKS.map((text, i) => h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: checks[i], onchange: (e) => { checks[i] = e.target.checked; } }), h('span', null, text)))),
      h('div', { class: 'grid2' }, field('수정 사항', changes), field('제작 모둠에게 남길 말', note)),
      h('div', { class: 'row wrap', style: { marginTop: '14px' } },
        h('button', { class: 'btn teal', onclick: () => act('/api/teacher/review', payload('approve'), `${josa(villageName(v), '을', '를')} 배부 가능으로 승인했어요.`) }, icon('check', 18), v.status === 'approved' ? '고친 내용 저장 (배부 유지)' : '배부 가능으로 승인'),
        h('button', { class: 'btn', onclick: () => act('/api/teacher/review', payload('save'), '저장했어요.') }, '저장만 하기'),
        v.status !== 'approved' || !v.solve.letterRead ? h('button', { class: 'btn', onclick: () => act('/api/teacher/review', payload('return'), '제작 모둠에 돌려보냈어요.') }, '돌려보내기') : null)));
    return wrap;
  }

  // ── 문제 확인 (3차시)
  function tabConfirm() {
    const wrap = h('div');
    wrap.append(h('div', { class: 'note', style: { marginBottom: '14px' } }, '학생이 주민의 목표와 실제 결과의 차이를 설명하고 편지와 화면에서 근거를 찾았다면 확인해 줍니다. 제작 모둠과 표현이 달라도 근거와 바꿀 조건이 맞으면 인정합니다.'));
    const list = V().filter((v) => v.status === 'approved');
    if (!list.length) wrap.append(h('p', { class: 'muted' }, '배부한 마을이 아직 없어요.'));
    for (const v of list.sort((a, b) => (b.solve.problem.status === 'requested') - (a.solve.problem.status === 'requested'))) {
      const p = v.solve.problem;
      const note = input('', { placeholder: '"주민이 하려던 일을 어느 지점에서 멈췄나요?" (비워 두면 이 질문이 전달돼요)' });
      const label = { draft: ['', '아직 요청 전'], requested: ['wait', '확인 요청'], ok: ['ok', '적용 가능'], recheck: ['bad', '다시 확인 중'], rechecked: ['ok', '재확인 완료'] }[p.status || 'draft'];
      wrap.append(h('div', { class: 'card sect' },
        h('h2', null, zbadge(v.zone), `${v.name} · ${v.solverGroup}모둠`, h('span', { class: `statusdot ${label[0]} right` }, label[1])),
        h('div', { class: 'grid2', style: { marginTop: '10px' } },
          h('dl', { class: 'kv', style: { gridTemplateColumns: '120px 1fr' } },
            h('dt', null, '문제 한 문장'), h('dd', null, h('b', null, p.statement || '-')),
            h('dt', null, '편지의 단서'), h('dd', null, p.clueLetter || '-'),
            h('dt', null, '화면의 단서'), h('dd', null, p.clueScreen || '-'),
            p.recheck ? h('dt', null, '다시 확인한 사실') : null, p.recheck ? h('dd', null, p.recheck) : null,
            p.teacherNote ? h('dt', null, '교사가 한 말') : null, p.teacherNote ? h('dd', null, p.teacherNote) : null),
          h('div', { class: 'subcard', style: { margin: 0 } }, h('h4', null, '제작 모둠이 만든 문제 (교사 참고)'), h('p', { class: 'small' }, v.record.problem || '-'),
            h('p', { class: 'small muted', style: { marginTop: '6px' } }, `첫 편지: ${v.firstLetter.text}`))),
        p.status === 'requested' ? h('div', { class: 'stack', style: { marginTop: '12px' } }, note,
          h('div', { class: 'row wrap' },
            h('button', { class: 'btn teal', onclick: () => act('/api/teacher/confirm', { zone: v.zone, status: 'ok', note: note.value }, `${v.solverGroup}모둠에 적용 가능을 알렸어요.`) }, icon('check', 18), '적용 가능'),
            h('button', { class: 'btn', onclick: () => act('/api/teacher/confirm', { zone: v.zone, status: 'recheck', note: note.value }, `${v.solverGroup}모둠에 다시 볼 장면을 알렸어요.`) }, '다시 확인'))) : null));
    }
    return wrap;
  }

  // ── 편지 (4차시): 시청 편지 쓰기, 대체 편지 확인
  function tabLetter() {
    const wrap = h('div');
    const list = V().filter((v) => v.solve.versions.first);
    wrap.append(h('div', { class: 'note', style: { marginBottom: '14px' } }, '주민 편지는 AI 주민이 쓰고, 시청 편지는 선생님이 수정 화면과 주민의 행동을 확인한 뒤 질문 한 가지를 직접 씁니다. 학생 화면에는 두 편지의 보낸 이가 구분되어 보입니다.'));
    if (!list.length) wrap.append(h('p', { class: 'muted' }, '아직 1차 수정본을 저장한 모둠이 없어요.'));
    for (const v of list) {
      const s = v.solve;
      const scene = input(s.cityLetter ? s.cityLetter.scene : '', { placeholder: '관찰한 장면 — 예: 두 사람이 같은 정류장을 이용하는 장면' });
      const target = input(s.cityLetter ? s.cityLetter.target : '', { placeholder: '주민이나 조건 — 예: 두 사람이 지나온 길과 기다린 시간' });
      const free = textarea(s.cityLetter && !s.cityLetter.scene ? s.cityLetter.text : '', { rows: 2, placeholder: '틀 대신 직접 쓰려면 여기에 (질문 한 가지)' });
      const first = s.versions.first;
      const card = h('div', { class: 'card sect' },
        h('h2', null, zbadge(v.zone), `${v.name} · ${v.solverGroup}모둠`),
        h('div', { class: 'grid2', style: { marginTop: '10px' } },
          h('div', { class: 'stack' },
            h('div', { class: 'subcard', style: { margin: 0 } }, h('h4', null, '1차 수정본', h('span', { class: 'right' }, acorn(first.cost, ` / ${v.limit}`))),
              h('div', { class: 'small', style: { marginBottom: '8px' } }, v.projects.filter((p) => first.projects.includes(p.id)).map((p) => h('div', null, '· ', p.name))),
              runList(s.aiRun || first.run))),
          h('div', { class: 'stack' }, complaintBox(v))));
      card.append(h('div', { class: 'subcard', style: { marginTop: '12px' } },
        h('h4', null, icon('pen', 16), '시청 편지 한 통', s.cityLetter ? h('span', { class: 'tag blue' }, `보냄 · ${when(s.cityLetter.at)}`) : h('span', { class: 'tag coral' }, '아직 안 보냄')),
        s.cityLetter ? h('p', { style: { marginBottom: '10px' } }, `“${s.cityLetter.text}”`) : null,
        h('p', { class: 'small muted', style: { marginBottom: '8px' } }, '작성 틀: “화면에서 (관찰한 장면)을 확인했어요. (주민이나 조건)을 함께 살펴보면 어떤 점이 달라질까요?”'),
        h('div', { class: 'grid2' }, scene, target),
        h('div', { style: { marginTop: '8px' } }, free),
        h('button', { class: 'btn blue', style: { marginTop: '10px' }, onclick: () => act('/api/teacher/city-letter', { zone: v.zone, scene: free.value ? '' : scene.value, target: free.value ? '' : target.value, text: free.value }, `${v.solverGroup}모둠에 시청 편지를 보냈어요.`) }, icon('send', 18), s.cityLetter ? '시청 편지 다시 보내기' : '시청 편지 보내기')));
      wrap.append(card);
    }
    return wrap;
  }

  function complaintBox(v) {
    const s = v.solve;
    const c = s.complaint;
    const box = h('div', { class: 'subcard', style: { margin: 0 } });
    box.append(h('h4', null, icon('mail', 16), '주민 편지 한 통'));
    if (!c) {
      box.append(h('p', { class: 'muted small' }, '아직 이 모둠이 AI 주민의 이용 결과를 듣지 않았어요.'));
      return box;
    }
    const pending = c.source === 'fallback' && !c.verified;
    box.append(h('div', { class: 'row wrap', style: { marginBottom: '8px' } },
      h('span', { class: `badge-src ${c.source === 'ai' ? '' : 'sub'}` }, c.source === 'ai' ? `AI 주민이 씀 · 기록 대조 통과 (${c.check.tries}번째)` : pending ? '대체 편지 · 교사 확인 필요' : '교사가 확인한 대체 편지'),
      s.judgments.complaint ? h('span', { class: 'tag teal' }, `학생 판단: ${DECISION[s.judgments.complaint.decision]}`) : null));
    if (c.note) box.append(h('p', { class: 'small muted', style: { marginBottom: '8px' } }, c.note));
    if (pending) {
      const edits = c.parts.map((p) => ({ residentId: p.residentId, changed: textarea(p.changed, { rows: 2 }), still: textarea(p.still, { rows: 2, placeholder: '여전히 불편한 점 (없으면 비워 둠)' }), name: p.name }));
      box.append(h('p', { class: 'small', style: { marginBottom: '8px' } }, '연결이 끊겨 실행 기록을 그대로 옮겨 적은 편지입니다. 읽고 다듬은 뒤 내보내면 학생 화면에 "교사가 확인한 대체 편지"로 표시됩니다.'));
      for (const e of edits) box.append(h('div', { style: { marginBottom: '8px' } }, h('b', null, e.name), e.changed, e.still));
      box.append(h('button', { class: 'btn teal', onclick: async () => {
        const out = await act('/api/teacher/complaint', { zone: v.zone, parts: edits.map((e) => ({ residentId: e.residentId, changed: e.changed.value, still: e.still.value })) });
        if (out && out.complaintIssues) {
          if (await confirmBox(`실행 기록과 맞지 않아 보이는 부분이 있어요.\n\n${out.complaintIssues.join('\n')}\n\n그래도 내보낼까요?`, { ok: '그대로 내보내기', danger: true })) {
            act('/api/teacher/complaint', { zone: v.zone, force: true, parts: edits.map((e) => ({ residentId: e.residentId, changed: e.changed.value, still: e.still.value })) }, '대체 편지를 내보냈어요.');
          }
        } else if (out) toast('대체 편지를 내보냈어요.', 'good');
      } }, icon('check', 18), '확인하고 내보내기'));
    } else {
      for (const p of c.parts) box.append(h('div', { class: 'small', style: { marginBottom: '6px' } }, h('b', null, p.name), ` — ${p.changed} `, p.still ? h('span', { style: { color: 'var(--coral-d)' } }, p.still) : null));
      if (c.check && c.check.rewrites && c.check.rewrites.length) {
        box.append(h('details', null, h('summary', { class: 'small muted', style: { cursor: 'pointer' } }, `검증에서 걸러 다시 쓰게 한 내용 (${c.check.rewrites.length}번)`), h('pre', { class: 'log' }, c.check.rewrites.map((r, i) => `${i + 1}번째 초안: ${r.join(' / ')}`).join('\n'))));
      }
    }
    box.append(h('button', { class: 'btn sm', style: { marginTop: '10px' }, onclick: async (e) => {
      if (!(await confirmBox('AI 주민을 다시 방문시키면 지금 편지와 학생의 판단이 지워져요. 계속할까요?', { ok: '다시 방문', danger: true }))) return;
      await busy(e.currentTarget, async () => { await post(`/api/village/${v.zone}/visit`, { again: true }); data = await get('/api/teacher/all'); draw(); toast('AI 주민이 다시 다녀왔어요.', 'good'); });
    } }, icon('spark', 16), 'AI 주민 다시 방문시키기'));
    return box;
  }

  // ── 신고 · AI 기록
  function tabLog() {
    const wrap = h('div');
    const rep = h('div', { class: 'card sect' }, h('h2', null, '이상한 편지 신고'),
      h('p', { class: 'desc' }, '학생이 신고한 편지입니다. 어떤 점이 이상했는지 함께 읽으면 AI의 한계를 다루는 수업 자료가 됩니다.'));
    if (!data.reports.length) rep.append(h('p', { class: 'muted' }, '아직 신고가 없어요.'));
    for (const r of data.reports) {
      rep.append(h('div', { class: 'subcard' },
        h('h4', null, zbadge(r.zone), `${r.group}모둠 · ${{ first: '첫 편지', complaint: '주민 편지', city: '시청 편지' }[r.target]}`, h('span', { class: 'small muted' }, when(r.at)),
          h('label', { class: 'row right small' }, toggle(r.resolved, (val) => act('/api/teacher/report', { id: r.id, resolved: val })), '확인함')),
        h('p', null, h('b', null, '이상한 점: '), r.reason),
        h('pre', { class: 'log' }, r.text || '(편지 없음)')));
    }
    wrap.append(rep);
    const log = h('div', { class: 'card sect' }, h('h2', null, 'AI 호출 기록'),
      h('p', { class: 'desc' }, 'AI 주민이 쓴 글과 자동 검증 결과입니다. 실행 기록과 맞지 않아 다시 쓰게 한 문장도 여기에 남습니다.'));
    if (!data.aiLog.length) log.append(h('p', { class: 'muted' }, '아직 기록이 없어요.'));
    for (const l of data.aiLog) {
      log.append(h('div', { class: 'subcard' },
        h('h4', null, l.zone ? zbadge(l.zone) : null, l.task, h('span', { class: `tag ${l.ok ? 'teal' : 'coral'}` }, l.ok ? '통과' : '문제 있음'),
          l.tries ? h('span', { class: 'tag line' }, `${l.tries}번 시도`) : null, h('span', { class: 'small muted right' }, `${l.model || ''} · ${when(l.at)}`)),
        l.error ? h('p', { class: 'small', style: { color: 'var(--coral-d)' } }, `${l.error} ${l.detail || ''}`) : null,
        l.output ? h('p', { class: 'small' }, l.output) : null,
        l.notes && l.notes.length ? h('p', { class: 'small muted' }, l.notes.join(' ')) : null,
        l.history && l.history.some((x) => x.violations.length) ? h('pre', { class: 'log' }, l.history.map((x) => `[${x.try}번째] ${x.text}\n  → ${x.violations.length ? x.violations.join(' / ') : '통과'}`).join('\n')) : null));
    }
    wrap.append(log);
    return wrap;
  }

  // ── 설정 · AI 연결
  function tabSet() {
    const wrap = h('div');
    const ai = data.ai;
    const provider = select(ai.saved.provider, [['auto', '자동 (키 모양으로 고름)'], ...Object.entries(ai.providers).map(([k, p]) => [k, p.label])]);
    const hintBox = h('div', { class: 'note blue', style: { marginTop: '10px' } });
    const baseField = h('div');
    const drawHint = () => {
      const p = ai.providers[provider.value];
      clear(hintBox);
      if (!p) hintBox.append('키 모양으로 종류를 알아봐요. 새로 만든 Gemini 키처럼 모양으로 알 수 없는 키는 종류를 직접 골라 주세요.');
      else hintBox.append(h('b', null, p.keyPage ? `키 받는 곳: ${p.keyPage}` : '키와 주소는 그 서비스의 안내를 따르세요'), ` · ${p.note}`);
      baseField.classList.toggle('hidden', provider.value !== 'custom');
      model.placeholder = p && p.model ? `비워 두면 ${p.model}` : provider.value === 'custom' ? '모델 이름을 적어 주세요' : '비워 두면 기본 모델';
    };
    provider.addEventListener('change', drawHint);
    const key = input('', { type: 'password', placeholder: ai.keyMasked ? `저장된 키: ${ai.keyMasked} (바꾸려면 새 키 입력)` : 'API 키를 붙여 넣으세요', autocomplete: 'off' });
    const listId = 'models-list';
    const model = input(ai.saved.model, { placeholder: '비워 두면 기본 모델', list: listId });
    const dl = h('datalist', { id: listId });
    const baseUrl = input(ai.saved.baseUrl, { placeholder: '예: https://api.cloudflare.com/client/v4/accounts/<계정 ID>/ai/v1' });
    const result = h('div');
    const showTest = (t) => {
      clear(result);
      if (!t) return;
      result.append(h('div', { class: `note ${t.ok ? 'teal' : 'coral'}`, style: { marginTop: '10px' } },
        t.ok ? h('b', null, `연결됨 · ${t.provider} · ${t.model}`) : h('b', null, '연결 실패 · '),
        t.ok ? ` · 응답 ${t.ms}ms · ${when(t.at)}에 확인` : `${t.message}${t.detail ? ` (${String(t.detail).slice(0, 180)})` : ''} · ${when(t.at)}`));
    };
    wrap.append(h('div', { class: 'card sect' },
      h('h2', null, 'AI 연결', h('span', { class: `statusdot ${ai.test && ai.test.ok ? 'ok' : ai.ready ? 'wait' : 'bad'} right` },
        ai.test && ai.test.ok ? '연결됨' : ai.ready ? (ai.test ? '연결 실패' : '키 저장됨 · 연결 확인을 눌러 주세요') : '아직 연결 안 됨')),
      h('p', { class: 'desc' }, 'API 키는 이 컴퓨터(서버)에만 저장되고 학생 기기로는 전달되지 않습니다. AI에는 가상 마을의 조건, 가상 주민의 목표, 가능한 행동과 실행 결과만 보냅니다. 비용 없이 쓰려면 Gemini(무료 등급)를 먼저 권합니다. GitHub Models는 2026년 7월 30일에 종료되어 쓸 수 없습니다.'),
      !ai.ready && ai.reason && ai.hasKey ? h('div', { class: 'note coral', style: { marginBottom: '10px' } }, ai.reason) : null,
      h('div', { class: 'grid2' }, field('AI 종류', provider), field('API 키', key, ai.source && ai.keyMasked ? `지금 쓰는 설정의 출처: ${ai.source}` : '')),
      hintBox,
      h('div', { class: 'grid2', style: { marginTop: '10px' } }, field('모델 이름', h('div', { class: 'row' }, model, dl,
        h('button', { class: 'btn sm', onclick: async (e) => { await busy(e.currentTarget, async () => {
          const out = await get('/api/teacher/ai-models');
          if (!out.ok) return toast(out.message, 'bad');
          clear(dl); for (const m of out.models) dl.append(h('option', { value: m }));
          toast(`모델 ${out.models.length}개를 불러왔어요. 모델 이름 칸을 눌러 골라 보세요.`, 'good');
        }); } }, '목록 불러오기'))), (baseField.append(field('API 주소 (OpenAI 호환 API를 골랐을 때)', baseUrl)), baseField)),
      h('div', { class: 'row wrap', style: { marginTop: '14px' } },
        h('button', { class: 'btn teal', onclick: () => act('/api/teacher/ai', { provider: provider.value, apiKey: key.value, model: model.value, baseUrl: baseUrl.value }, 'AI 설정을 저장했어요.') }, '저장'),
        h('button', { class: 'btn', onclick: async (e) => { await busy(e.currentTarget, async () => {
          const out = await post('/api/teacher/ai-test', {});
          data.ai.test = out;
          showTest(out);
          toast(out.ok ? 'AI가 연결됐어요.' : '연결하지 못했어요. 아래 안내를 봐 주세요.', out.ok ? 'good' : 'bad');
        }); } }, '연결 확인'),
        ai.keyMasked ? h('button', { class: 'btn ghost', onclick: async () => { if (await confirmBox('저장된 API 키를 지울까요?', { danger: true, ok: '지우기' })) act('/api/teacher/ai', { clearKey: true }, '키를 지웠어요.'); } }, '저장된 키 지우기') : null),
      result));
    drawHint();
    showTest(ai.test);

    wrap.append(h('div', { class: 'card sect' }, h('h2', null, 'AI 주민 에이전트가 하는 일과 하지 않는 일'),
      h('div', { style: { overflowX: 'auto' } }, h('table', { class: 't' },
        h('tr', null, ['기능', '쓰이는 때', '관련 학습 목표 · 성취기준', '학생이 하는 일'].map((x) => h('th', null, x))),
        [
          ['첫 편지 초안 쓰기', '2차시 · 마을 제작', '[12정02-03] 빅데이터의 개념과 특징에 대한 이해를 바탕으로, 문제 해결에 적합한 데이터를 수집한다', '초안을 소리 내어 읽고, 정답이 보이는 표현을 고쳐 제출한다'],
          ['주민의 행동 고르기 (환경 인식 → 판단 → 행동)', '4차시 · 1차 수정본', '[12정04-01] 지능 에이전트 분석 — 환경과 목표 파악, 행동 분석, AI와 사람의 역할 구분', '목표 · 살펴본 환경 정보 · 선택한 행동을 읽고, AI가 한 일과 사람이 판단할 일을 구분한다'],
          ['주민 편지 한 통 쓰기 (겪은 변화 · 여전히 불편한 점)', '4차시 · 1차 수정본', '[10통사1-05-01] 산업화, 도시화로 인해 나타난 생활공간과 생활양식의 변화 양상을 조사하고, 이에 따른 문제점의 해결 방안을 제안한다', '편지를 실행 기록과 맞춰 보고 수용 · 일부 수용 · 거부를 근거와 함께 정한다'],
          ['기록과 대조해 다시 쓰기, 대체 편지', '첫 편지 · 주민 편지 모두', '부적절한 응답과 개인정보 대응', '이상한 편지를 신고하고, 왜 이상한지 설명한다'],
        ].map((row) => h('tr', null, row.map((x, i) => h('td', null, i === 0 ? h('b', null, x) : x)))))),
      h('div', { class: 'note', style: { marginTop: '12px' } }, 'AI가 하지 않는 것: 문제의 이름이나 원인 알려 주기 ✕ · 해결책 추천 ✕ · 점수·별점·만족도 매기기 ✕ · 시간과 비용 계산 ✕ (시뮬레이터가 계산) · 시청 편지 쓰기 ✕ (교사가 직접)')));

    wrap.append(h('div', { class: 'card sect' }, h('h2', null, '되돌리기'),
      h('div', { class: 'row wrap' },
        h('button', { class: 'btn', onclick: async () => { if (await confirmBox('모든 모둠의 해결 기록(실행, 저장본, 편지, 판단)을 비울까요? 마을 자체는 그대로 둡니다.', { danger: true, ok: '비우기' })) act('/api/teacher/reset', { scope: 'solve' }, '해결 기록을 비웠어요.'); } }, '해결 기록만 비우기'),
        h('button', { class: 'btn', onclick: async () => { if (await confirmBox('다섯 마을을 수업안의 예시 마을로 되돌릴까요? 학생이 만든 마을과 모든 기록이 지워집니다.', { danger: true, ok: '예시로 되돌리기' })) act('/api/teacher/reset', { scope: 'all' }, '예시 마을로 되돌렸어요.'); } }, '예시 마을로 되돌리기'),
        h('button', { class: 'btn coral', onclick: async () => { if (await confirmBox('새 수업을 시작할까요? 다섯 주제를 모둠에 겹치지 않게 무작위로 나누고, 빈 제작 기록지를 줍니다. 지금 있는 마을과 기록은 지워집니다.', { danger: true, ok: '새 수업 시작' })) act('/api/teacher/reset', { scope: 'blank' }, '주제를 무작위로 나눴어요.'); } }, '새 수업 시작 (주제 무작위 배정)')),
      data.defaultPin ? h('div', { class: 'note coral', style: { marginTop: '12px' } }, '교사 확인 번호가 기본값 0000입니다. dotori-city 폴더의 .env 파일에서 TEACHER_PIN을 바꾸고 서버를 다시 켜 주세요.') : null,
      h('button', { class: 'btn ghost', style: { marginTop: '10px' }, onclick: leaveTeacher }, '교사 화면에서 나가기')));
    return wrap;
  }

  draw();
  const timer = setInterval(async () => {
    if (document.activeElement && body.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    try {
      const next = await get('/api/teacher/all');
      const sig = (d) => JSON.stringify([d.villages.map((v) => [v.status, v.step.key, !!v.solve.cityLetter, v.solve.complaint && v.solve.complaint.verified]), d.reports.length, d.aiLog.length, d.ai.ready]);
      if (sig(next) !== sig(data)) { data = next; draw(); }
    } catch { /* 다음 번에 */ }
  }, 5000);
  return () => clearInterval(timer);
}
