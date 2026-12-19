// 교사실 — 다섯 마을과 지금 할 일(검토 · 문제 확인 · 편지), AI 연결과 설정, 기록, 내용 초기화
import { get, post, session } from '../api.js';
import { h, add, clear, icon, toast, modal, field, input, textarea, select, toggle, acorn, busy, confirmBox, ZONE_COLOR, DECISION, TODO_TEXT, when, villageName, villageMark, josa } from '../ui.js';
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
const TODO_BTN = { review: '검토하기', confirm: '문제 확인하기', letter: '시청 편지 쓰기', fallback: '대체 편지 확인하기' };
const TODO_TASK = { review: 'review', confirm: 'confirm', letter: 'letter', fallback: 'letter' };
const TASKS = [['review', '마을 검토'], ['confirm', '문제 확인'], ['letter', '편지']];
const PROBLEM_STATE = { draft: ['', '아직 요청 전'], requested: ['wait', '확인 요청'], ok: ['ok', '적용 가능'], recheck: ['bad', '다시 확인 중'], rechecked: ['ok', '재확인 완료'] };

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
  let tab = sessionStorage.getItem('dotori.ttab');
  if (!['class', 'ai', 'log'].includes(tab)) tab = 'class';
  let detail = null;      // 열려 있는 마을 창 { zone, redraw }
  const drafts = {};      // 마을 창에 적고 있던 글 (화면을 다시 그려도 지워지지 않게)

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
        h('div', null, h('h1', null, '교사실'), h('p', null, '검토와 확인은 여기서 해요'))),
      h('button', { class: 'card backbtn', onclick: () => openReset() }, icon('reset', 20), '내용 초기화')),
    tabsEl, body);

  const V = () => data.villages;
  const byZone = (z) => V().find((v) => v.zone === z);

  /** 서버에 보내고, 돌아온 새 상태로 화면을 다시 그린다 */
  const act = async (path, payload, okMsg) => {
    try {
      const out = await post(path, payload);
      if (out && out.villages) data = out;
      if (payload && payload.zone) delete drafts[payload.zone];
      if (okMsg) toast(okMsg, 'good');
      draw();
      return out;
    } catch (e) {
      toast(e.message, 'bad');
      return null;
    }
  };

  function draw() {
    const todo = V().filter((v) => v.todo).length;
    const open = data.reports.filter((r) => !r.resolved).length;
    const tabs = [['class', '수업 진행', todo], ['ai', 'AI 연결 · 설정', data.ai.ready ? 0 : '!'], ['log', '기록', open]];
    clear(tabsEl);
    for (const [key, label, n] of tabs) {
      tabsEl.append(h('button', { class: tab === key ? 'on' : '', onclick: () => { tab = key; sessionStorage.setItem('dotori.ttab', key); draw(); } }, label, n ? h('span', { class: 'n' }, n) : null));
    }
    const keep = page.scrollTop;
    clear(body).append({ class: tabClass, ai: tabAi, log: tabLog }[tab]());
    page.scrollTop = keep;
    if (detail) detail.redraw();
  }

  const zbadge = (z) => h('span', { class: 'zbadge', style: { background: ZONE_COLOR[z].main } }, villageMark(byZone(z)));
  const statusDot = (v) => h('span', { class: `statusdot ${STATUS[v.status][0]}` }, STATUS[v.status][1]);

  function runList(run, { judge = true } = {}) {
    if (!run) return h('p', { class: 'muted' }, '실행 기록이 없어요.');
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

  // ───────────────────────── 수업 진행: 다섯 마을과 지금 할 일 ─────────────────────────
  function tabClass() {
    const wrap = h('div');
    if (data.sync && data.sync.on) {
      wrap.append(data.sync.ok === false
        ? h('div', { class: 'note coral', style: { marginBottom: '14px' } }, h('b', null, 'Supabase와 맞추지 못했어요 · '), data.sync.error, ' 지금은 이 서버에만 저장되고 있어요.')
        : h('div', { class: 'note teal', style: { marginBottom: '14px' } }, icon('check', 16), ' Supabase에 저장하고 있어요. 다른 기기에서 열어도 같은 내용이 보여요.'));
    } else if (data.hosted) {
      wrap.append(h('div', { class: 'note', style: { marginBottom: '14px' } }, '이 주소는 체험용이에요. 한동안 아무도 쓰지 않으면 진행한 내용이 처음으로 돌아가요. 수업이나 발표에서는 선생님 컴퓨터에서 켠 주소(npm start)를 쓰는 편이 안전해요.'));
    }
    if (!data.ai.ready) {
      wrap.append(h('div', { class: 'note coral row', style: { marginBottom: '14px' } }, 'AI가 아직 연결되지 않았어요. API 키를 넣어야 AI 주민이 편지를 써요.',
        h('button', { class: 'btn sm right', onclick: () => { tab = 'ai'; draw(); } }, 'AI 연결하러 가기')));
    }
    const rows = h('div', { class: 'vrows' });
    for (const v of V()) {
      const ph = v.step.phase;
      rows.append(h('div', { class: `vrow ${v.todo ? 'todo' : ''}`, onclick: () => openVillage(v.zone) },
        zbadge(v.zone),
        h('div', { class: 'who' }, h('b', null, villageName(v)), h('small', null, `${v.makerGroup}모둠 제작 → ${v.solverGroup}모둠 해결`)),
        h('div', { class: 'where' },
          v.status === 'approved'
            ? [h('div', { class: 'txt' }, v.todo ? h('span', { class: 'overtext' }, TODO_TEXT[v.todo]) : v.step.label),
              h('div', { class: 'phase5' }, [1, 2, 3, 4, 5].map((n) => h('i', { class: n < ph ? 'on' : n === ph ? 'now' : '' })))]
            : h('div', { class: 'txt' }, v.todo ? h('span', { class: 'overtext' }, TODO_TEXT[v.todo]) : statusDot(v))),
        h('div', { class: 'acts' },
          v.todo ? h('button', { class: 'btn coral', onclick: (e) => { e.stopPropagation(); openVillage(v.zone, TODO_TASK[v.todo]); } }, TODO_BTN[v.todo]) : null,
          v.status === 'approved' ? h('button', { class: 'btn', onclick: (e) => { e.stopPropagation(); go(`#/village/${v.zone}`); } }, '마을 보기') : null)));
    }
    const used = V().reduce((a, v) => a + (v.solve.versions.final ? v.solve.versions.final.cost : 0), 0);
    wrap.append(h('div', { class: 'card sect' },
      h('h2', null, '다섯 마을'),
      h('p', { class: 'desc' }, '마을을 누르면 검토, 문제 확인, 편지를 한곳에서 볼 수 있어요. 선생님이 할 일이 생기면 빨간 단추가 떠요.'),
      rows,
      h('div', { class: 'row wrap small muted', style: { marginTop: '12px' } }, '최종본에 쓴 도토리 ', acorn(used, ` / ${data.settings.budgetTotal}`))));

    wrap.append(h('div', { class: 'card sect' }, h('h2', null, '수업 열기'),
      h('div', { class: 'stack' },
        h('p', { class: 'muted' }, '검토를 마친 마을은 어느 모둠이든 들어가 구경할 수 있어요. 고치거나 저장하는 것은 그 마을을 맡은 모둠만 할 수 있어요.'),
        h('label', { class: 'row' }, toggle(data.settings.islandOpen, (val) => act('/api/teacher/settings', { islandOpen: val }, val ? '섬 전체 탐구를 열었어요.' : '닫았어요.')),
          h('span', null, h('b', null, '섬 전체 탐구 열기'), ' — 다섯 마을을 한 화면에 모아 함께 읽어요 (6차시)'),
          data.settings.islandOpen ? h('button', { class: 'btn sm right', onclick: () => go('#/city') }, '함께 읽기 →') : null))));
    return wrap;
  }

  // ───────────────────────── 마을 창: 검토 · 문제 확인 · 편지 ─────────────────────────
  function draftOf(v) {
    const s = v.solve;
    const sig = JSON.stringify([v.status, v.firstLetter.text, s.problem.status, s.cityLetter && s.cityLetter.at, s.complaint && s.complaint.at]);
    if (!drafts[v.zone] || drafts[v.zone].sig !== sig) {
      drafts[v.zone] = {
        sig, letter: v.firstLetter.text, checks: [...v.review.checks], note: v.review.note || '', confirmNote: '',
        scene: s.cityLetter ? s.cityLetter.scene : '', target: s.cityLetter ? s.cityLetter.target : '',
        free: s.cityLetter && !s.cityLetter.scene ? s.cityLetter.text : '',
        parts: s.complaint ? Object.fromEntries(s.complaint.parts.map((p) => [p.residentId, { changed: p.changed, still: p.still }])) : {},
      };
    }
    return drafts[v.zone];
  }
  const bound = (obj, key, el) => { el.value = obj[key] ?? ''; el.addEventListener('input', () => { obj[key] = el.value; }); return el; };

  function openVillage(zone, task) {
    const first = byZone(zone);
    let cur = task || TODO_TASK[first.todo] || (first.solve.versions.first ? 'letter' : first.status === 'approved' ? 'confirm' : 'review');
    const tabs = h('div', { class: 'tabs' });
    const mbody = h('div');
    const foot = h('div', { class: 'modalfoot' });
    const m = modal({ title: villageName(first), size: 'wide', tabs, body: mbody, footer: foot, lead: zbadge(zone), onClose: () => { detail = null; } });
    const can = (v, key) => key === 'review' || (key === 'confirm' ? v.status === 'approved' : !!v.solve.versions.first);
    const redraw = () => {
      const v = byZone(zone);
      if (!can(v, cur)) cur = 'review';
      const keep = m.body.scrollTop;
      clear(tabs);
      for (const [key, label] of TASKS) {
        tabs.append(h('button', { class: cur === key ? 'on' : '', disabled: !can(v, key), onclick: () => { cur = key; redraw(); m.body.scrollTop = 0; } },
          label, TODO_TASK[v.todo] === key ? h('span', { class: 'n' }, '할 일') : null));
      }
      clear(foot);
      clear(mbody).append({ review: viewReview, confirm: viewConfirm, letter: viewLetter }[cur](v, foot));
      foot.parentElement.classList.toggle('hidden', !foot.childNodes.length);
      m.body.scrollTop = keep;
    };
    detail = { zone, redraw };
    redraw();
  }

  // ── 마을 검토 (2차시 수업 뒤)
  function viewReview(v, foot) {
    const d = draftOf(v);
    const rec = v.record;
    const sender = v.residents.find((r) => r.id === v.firstLetter.residentId);
    const payload = (action) => ({ zone: v.zone, checks: d.checks, note: d.note, letterText: d.letter, action });
    const name = villageName(v);

    add(foot, [
      v.status !== 'approved' || !v.solve.letterRead ? h('button', { class: 'btn', onclick: () => act('/api/teacher/review', payload('return'), '제작 모둠에 돌려보냈어요.') }, '돌려보내기') : null,
      h('button', { class: 'btn', onclick: () => act('/api/teacher/review', payload('save'), '저장했어요.') }, '저장만 하기'),
      h('button', { class: 'btn teal', onclick: () => act('/api/teacher/review', payload('approve'), `${josa(name, '을', '를')} 배부 가능으로 승인했어요.`) }, icon('check', 18), v.status === 'approved' ? '고친 내용 저장 (배부 유지)' : '배부 가능으로 승인')]);

    return h('div', { class: 'stack', style: { gap: '14px' } },
      h('div', { class: 'row wrap' }, statusDot(v), h('span', { class: 'muted' }, `${v.makerGroup}모둠 제작 → ${v.solverGroup}모둠 해결 · 주제 ${TOPICS[v.topic].no} ${TOPICS[v.topic].label}`)),
      v.issues.length ? h('div', { class: 'note coral' }, '아직 빠진 것: ', v.issues.join(' / ')) : null,
      h('div', { class: 'grid2' },
        h('div', { class: 'subcard', style: { margin: 0 } }, h('h4', null, '초기 마을을 실행하면'), runList(v.initialPreview)),
        h('div', { class: 'stack' },
          h('div', { class: 'subcard', style: { margin: 0 } }, h('h4', null, '만든 모둠이 정한 문제'), h('p', null, rec.problem || '아직 적지 않았어요')),
          h('div', { class: 'subcard', style: { margin: 0 } }, h('h4', null, '조건과 사업'),
            h('div', null, v.conditions.map((c) => h('div', null, h('b', null, c.name), ` : ${c.value} `, h('span', { class: `tag ${c.kind === 'real' ? 'real' : 'assumed'}` }, c.kind === 'real' ? '실제 자료' : '가정')))),
            h('div', { style: { marginTop: '8px' } }, v.projects.map((p) => h('div', null, '· ', p.name, ' ', acorn(p.cost))))))),
      h('div', { class: 'subcard', style: { margin: 0 } },
        h('h4', null, '첫 편지', sender ? h('span', { class: 'tag orange' }, `${sender.name}의 편지`) : null),
        h('p', { class: 'small muted', style: { marginBottom: '8px' } }, '편지를 처음 받는 학생의 입장에서 읽어 보세요. 고칠 곳이 있으면 여기서 바로 고칩니다.'),
        bound(d, 'letter', textarea('', { rows: 4 })),
        v.warnings.length ? h('div', { class: 'note coral', style: { marginTop: '8px' } }, '자동 검사에서 걸린 표현: ', v.warnings.join(' / '))
          : h('div', { class: 'note teal', style: { marginTop: '8px' } }, '자동 검사 통과: 기록에 없는 숫자, 문제 이름, 사업 이름, 개인정보가 보이지 않아요.'),
        v.firstLetter.draft ? h('details', { style: { marginTop: '8px' } }, h('summary', { class: 'small muted', style: { cursor: 'pointer' } }, 'AI 주민이 쓴 초안 보기'), h('pre', { class: 'log' }, v.firstLetter.draft)) : null),
      h('div', { class: 'subcard', style: { margin: 0 } },
        h('h4', null, '배부하기 전 확인'),
        h('div', { class: 'stack tight' }, CHECKS.map((text, i) => h('label', { class: 'check' },
          h('input', { type: 'checkbox', checked: d.checks[i], onchange: (e) => { d.checks[i] = e.target.checked; } }), h('span', null, text)))),
        h('div', { style: { marginTop: '12px' } }, field('제작 모둠에게 남길 말 (돌려보낼 때 보여요)', bound(d, 'note', input(''))))));
  }

  // ── 문제 확인 (3차시)
  function viewConfirm(v, foot) {
    const d = draftOf(v);
    const p = v.solve.problem;
    const label = PROBLEM_STATE[p.status || 'draft'];
    if (p.status === 'requested') {
      add(foot, [
        h('button', { class: 'btn', onclick: () => act('/api/teacher/confirm', { zone: v.zone, status: 'recheck', note: d.confirmNote }, `${v.solverGroup}모둠에 다시 볼 장면을 알렸어요.`) }, '다시 확인'),
        h('button', { class: 'btn teal', onclick: () => act('/api/teacher/confirm', { zone: v.zone, status: 'ok', note: d.confirmNote }, `${v.solverGroup}모둠에 적용 가능을 알렸어요.`) }, icon('check', 18), '적용 가능')]);
    }
    return h('div', { class: 'stack', style: { gap: '14px' } },
      h('div', { class: 'row wrap' }, h('span', { class: `statusdot ${label[0]}` }, label[1]), h('span', { class: 'muted' }, `${v.solverGroup}모둠이 찾은 문제`)),
      h('div', { class: 'grid2' },
        h('div', { class: 'subcard', style: { margin: 0 } },
          h('h4', null, `${v.solverGroup}모둠이 적은 내용`),
          h('dl', { class: 'kv narrow' },
            h('dt', null, '문제 한 문장'), h('dd', null, h('b', null, p.statement || '-')),
            h('dt', null, '편지의 단서'), h('dd', null, p.clueLetter || '-'),
            h('dt', null, '화면의 단서'), h('dd', null, p.clueScreen || '-'),
            p.recheck ? h('dt', null, '다시 본 것') : null, p.recheck ? h('dd', null, p.recheck) : null,
            p.teacherNote ? h('dt', null, '선생님의 말') : null, p.teacherNote ? h('dd', null, p.teacherNote) : null)),
        h('div', { class: 'subcard', style: { margin: 0 } },
          h('h4', null, '만든 모둠이 정한 문제 (참고)'), h('p', null, v.record.problem || '-'),
          h('p', { class: 'small muted', style: { marginTop: '8px' } }, `첫 편지: ${v.firstLetter.text}`))),
      p.status === 'requested'
        ? field('학생에게 건넬 말 (비워 두어도 돼요)', bound(d, 'confirmNote', input('', { placeholder: '예: 주민이 하려던 일을 어느 지점에서 멈췄나요?' })),
          '표현이 만든 모둠과 달라도, 근거와 바꿀 조건이 맞으면 인정합니다.')
        : h('p', { class: 'muted' }, p.status === 'draft' || !p.status ? '아직 이 모둠이 확인을 요청하지 않았어요.' : p.status === 'recheck' ? '모둠이 다시 살펴보는 중이에요.' : '이미 확인을 마쳤어요.'));
  }

  // ── 편지 (4차시): 주민 편지와 AI가 보낸 시청 편지 살펴보기, 필요하면 시청 편지를 직접 써서 바꾸기
  function viewLetter(v, foot) {
    const d = draftOf(v);
    const s = v.solve;
    const first = s.versions.first;
    add(foot, [h('button', { class: 'btn blue', onclick: () => act('/api/teacher/city-letter', { zone: v.zone, scene: d.free ? '' : d.scene, target: d.free ? '' : d.target, text: d.free }, `${v.solverGroup}모둠에 시청 편지를 보냈어요.`) },
      icon('send', 18), s.cityLetter ? '시청 편지 다시 보내기' : '시청 편지 보내기')]);
    return h('div', { class: 'stack', style: { gap: '14px' } },
      h('div', { class: 'grid2' },
        h('div', { class: 'subcard', style: { margin: 0 } }, h('h4', null, '1차 수정본', h('span', { class: 'right' }, acorn(first.cost, ` / ${v.limit}`))),
          h('div', { style: { marginBottom: '8px' } }, v.projects.filter((p) => first.projects.includes(p.id)).map((p) => h('div', null, '· ', p.name))),
          runList(s.aiRun || first.run)),
        complaintBox(v, d)),
      h('div', { class: 'subcard', style: { margin: 0 } },
        h('h4', null, icon('pen', 16), '시청 편지', s.cityLetter ? h('span', { class: 'tag blue' }, `${{ ai: 'AI가 보냄', rule: '자동으로 보냄' }[s.cityLetter.source] || '선생님이 보냄'} · ${when(s.cityLetter.at)}`) : h('span', { class: 'tag coral' }, '아직 안 보냄')),
        s.cityLetter ? h('p', { style: { marginBottom: '10px' } }, `“${s.cityLetter.text}”`) : null,
        h('p', { class: 'small muted', style: { marginBottom: '8px' } }, '1차 수정본을 저장하면 AI가 실행 기록을 보고 질문 한 가지를 써서 바로 보냅니다. 아래에 직접 써서 다시 보내면 선생님의 편지로 바뀝니다. 틀: “화면에서 (관찰한 장면)을 확인했어요. (주민이나 조건)을 함께 살펴보면 어떤 점이 달라질까요?”'),
        h('div', { class: 'grid2' },
          field('관찰한 장면', bound(d, 'scene', input('', { placeholder: '예: 두 사람이 같은 정류장을 이용하는 장면' }))),
          field('함께 살펴볼 주민이나 조건', bound(d, 'target', input('', { placeholder: '예: 두 사람이 지나온 길과 기다린 시간' })))),
        h('div', { style: { marginTop: '10px' } }, field('틀 대신 직접 쓰기 (선택)', bound(d, 'free', textarea('', { rows: 2 }))))));
  }

  function complaintBox(v, d) {
    const s = v.solve;
    const c = s.complaint;
    const box = h('div', { class: 'subcard', style: { margin: 0 } });
    box.append(h('h4', null, icon('mail', 16), '주민 편지'));
    if (!c) {
      box.append(h('p', { class: 'muted' }, '아직 이 모둠이 AI 주민의 이용 결과를 듣지 않았어요.'));
      return box;
    }
    const pending = c.source === 'fallback' && !c.verified;
    box.append(h('div', { class: 'row wrap', style: { marginBottom: '8px' } },
      h('span', { class: `badge-src ${c.source === 'ai' ? '' : 'sub'}` }, c.source === 'ai' ? `AI 주민이 씀 · 기록 대조 통과 (${c.check.tries}번째)` : pending ? '대체 편지 · 교사 확인 필요' : '교사가 확인한 대체 편지'),
      s.judgments.complaint ? h('span', { class: 'tag teal' }, `학생 판단: ${DECISION[s.judgments.complaint.decision]}`) : null));
    if (c.note) box.append(h('p', { class: 'small muted', style: { marginBottom: '8px' } }, c.note));
    if (pending) {
      const partsPayload = () => c.parts.map((p) => ({ residentId: p.residentId, changed: (d.parts[p.residentId] || p).changed, still: (d.parts[p.residentId] || p).still }));
      box.append(h('p', { class: 'small', style: { marginBottom: '8px' } }, 'AI 연결이 끊겨 실행 기록을 그대로 옮겨 적은 편지입니다. 읽고 다듬은 뒤 내보내면 학생에게 전달됩니다.'));
      for (const p of c.parts) {
        const e = (d.parts[p.residentId] ||= { changed: p.changed, still: p.still });
        box.append(h('div', { class: 'stack tight', style: { marginBottom: '8px' } }, h('b', null, p.name),
          bound(e, 'changed', textarea('', { rows: 2 })), bound(e, 'still', textarea('', { rows: 2, placeholder: '여전히 불편한 점 (없으면 비워 둠)' }))));
      }
      box.append(h('button', { class: 'btn teal', onclick: async () => {
        const out = await act('/api/teacher/complaint', { zone: v.zone, parts: partsPayload() });
        if (out && out.complaintIssues) {
          if (await confirmBox(`실행 기록과 맞지 않아 보이는 부분이 있어요.\n\n${out.complaintIssues.join('\n')}\n\n그래도 내보낼까요?`, { ok: '그대로 내보내기', danger: true })) {
            act('/api/teacher/complaint', { zone: v.zone, force: true, parts: partsPayload() }, '대체 편지를 내보냈어요.');
          }
        } else if (out) toast('대체 편지를 내보냈어요.', 'good');
      } }, icon('check', 18), '확인하고 내보내기'));
    } else {
      for (const p of c.parts) box.append(h('div', { style: { marginBottom: '6px' } }, h('b', null, p.name), ` — ${p.changed} `, p.still ? h('span', { class: 'overtext', style: { fontWeight: 700 } }, p.still) : null));
      if (c.check && c.check.rewrites && c.check.rewrites.length) {
        box.append(h('details', null, h('summary', { class: 'small muted', style: { cursor: 'pointer' } }, `검증에서 걸러 다시 쓰게 한 내용 (${c.check.rewrites.length}번)`), h('pre', { class: 'log' }, c.check.rewrites.map((r, i) => `${i + 1}번째 초안: ${r.join(' / ')}`).join('\n'))));
      }
    }
    box.append(h('button', { class: 'btn sm', style: { marginTop: '10px' }, onclick: async (e) => {
      if (!(await confirmBox('AI 주민을 다시 방문시키면 지금 편지와 학생의 판단이 지워져요. 계속할까요?', { ok: '다시 방문', danger: true }))) return;
      await busy(e.currentTarget, async () => {
        await post(`/api/village/${v.zone}/visit`, { again: true });
        data = await get('/api/teacher/all');
        delete drafts[v.zone];
        draw();
        toast('AI 주민이 다시 다녀왔어요.', 'good');
      });
    } }, icon('spark', 16), 'AI 주민 다시 방문시키기'));
    return box;
  }

  // ───────────────────────── 내용 초기화 ─────────────────────────
  function openReset() {
    const which = select('', [['', '다섯 마을 모두'], ...V().map((v) => [v.zone, `${villageName(v)}만`])], { style: { width: 'auto' } });
    let m = null;
    const run = async (ask, okLabel, payload, done) => {
      if (!(await confirmBox(ask, { danger: true, ok: okLabel }))) return;
      const out = await act('/api/teacher/reset', payload, done);
      if (out) m.close();
    };
    const choice = (title, desc, extra, button) => h('div', { class: 'choice' },
      h('div', { class: 'grow' }, h('b', null, title), h('p', null, desc), extra || null), button);
    m = modal({
      title: '내용 초기화', size: '',
      body: h('div', { class: 'stack' },
        h('p', { class: 'muted' }, '무엇을 처음으로 되돌릴지 골라 주세요. 어느 것을 골라도 AI 연결(API 키)은 지워지지 않아요.'),
        choice('학생이 한 내용만 지우기', '마을은 그대로 두고, 모둠이 한 실행 · 저장 · 편지 · 판단을 지워요. 첫 편지부터 다시 시작할 수 있어요.',
          h('div', { class: 'row', style: { marginTop: '8px' } }, h('span', { class: 'lbl' }, '지울 마을'), which),
          h('button', { class: 'btn coral', onclick: () => {
            const v = which.value ? byZone(which.value) : null;
            run(`${v ? villageName(v) : '다섯 마을 모두'}에서 학생이 한 내용을 지울까요?\n되돌릴 수 없어요.`, '지우기',
              { scope: 'solve', ...(v ? { zone: v.zone } : {}) }, '학생이 한 내용을 지웠어요.');
          } }, '지우기')),
        choice('예시 마을로 되돌리기', '다섯 마을을 처음 들어 있던 예시 마을로 되돌려요. 학생이 만든 마을과 모든 기록이 지워져요.', null,
          h('button', { class: 'btn', onclick: () => run('다섯 마을을 예시 마을로 되돌릴까요?\n학생이 만든 마을과 모든 기록이 지워지고, 되돌릴 수 없어요.', '예시로 되돌리기', { scope: 'all' }, '예시 마을로 되돌렸어요.') }, '되돌리기')),
        choice('새 수업 시작하기', '다섯 주제를 모둠에 무작위로 나누고 빈 마을을 줘요. 지금 있는 마을과 기록이 모두 지워져요.', null,
          h('button', { class: 'btn', onclick: () => run('새 수업을 시작할까요?\n지금 있는 마을과 기록이 모두 지워지고, 되돌릴 수 없어요.', '새 수업 시작', { scope: 'blank' }, '주제를 무작위로 나눠 새 수업을 시작했어요.') }, '시작하기'))),
    });
  }

  // ───────────────────────── AI 연결 · 설정 ─────────────────────────
  function tabAi() {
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
      data.hosted ? h('div', { class: 'note', style: { marginBottom: '10px' } }, '이 주소(Vercel)에서는 여기서 저장한 키가 오래 남지 않아요. Vercel 프로젝트의 환경 변수에 AI_PROVIDER와 AI_API_KEY를 넣어 두면 계속 연결돼요.') : null,
      h('p', { class: 'desc' }, 'API 키는 이 컴퓨터(서버)에만 저장되고 학생 기기로는 전달되지 않습니다. AI에는 가상 마을의 조건과 가상 주민의 목표, 실행 결과만 보냅니다. 비용 없이 쓰려면 Gemini(무료 등급)를 권합니다.'),
      !ai.ready && ai.reason && ai.hasKey ? h('div', { class: 'note coral', style: { marginBottom: '10px' } }, ai.reason) : null,
      h('div', { class: 'grid2' }, field('AI 종류', provider), field('API 키', key, ai.source && ai.keyMasked ? `지금 쓰는 설정의 출처: ${ai.source}` : '')),
      hintBox,
      h('div', { class: 'grid2', style: { marginTop: '10px' } }, field('모델 이름', h('div', { class: 'row' }, model, dl,
        h('button', { class: 'btn sm', onclick: async (e) => { await busy(e.currentTarget, async () => {
          const out = await get('/api/teacher/ai-models');
          if (!out.ok) return toast(out.message, 'bad');
          clear(dl); for (const name of out.models) dl.append(h('option', { value: name }));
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
      result,
      h('details', { class: 'more' }, h('summary', null, 'AI 주민이 하는 일과 하지 않는 일'),
        h('div', { class: 'tablewrap' }, h('table', { class: 't' },
          h('tr', null, ['기능', '쓰이는 때', '관련 성취기준', '학생이 하는 일'].map((x) => h('th', null, x))),
          [
            ['첫 편지 초안 쓰기', '2차시 · 마을 제작', '[12정02-03] 문제 해결에 적합한 데이터를 수집한다', '초안을 소리 내어 읽고, 정답이 보이는 표현을 고쳐 제출한다'],
            ['주민의 행동 고르기 (인식 → 판단 → 행동)', '4차시 · 1차 수정본', '[12정04-01] 지능 에이전트 분석', '목표 · 살펴본 것 · 고른 행동을 읽고, AI가 한 일과 사람이 판단할 일을 구분한다'],
            ['주민 편지 쓰기 (겪은 변화 · 여전히 불편한 점)', '4차시 · 1차 수정본', '[10통사1-05-01] 산업화·도시화에 따른 문제의 해결 방안 제안', '편지를 실행 기록과 맞춰 보고 수용 · 일부 수용 · 거부를 근거와 함께 정한다'],
            ['시청 편지 쓰기 (1차 수정본을 본 질문 한 가지)', '4차시 · 1차 수정본 저장 직후', '[10통사1-05-01] 해결 방안을 근거를 들어 조정', '질문을 읽고 다시 확인한 사실을 근거로 수용 · 일부 수용 · 거부를 정한다'],
            ['다섯 마을이 하나의 도시가 된다면 (가상의 상황)', '6차시 · 섬 전체 탐구', '[10통사1-05-01] 생활공간의 변화와 문제를 연결해 이해', '문제 · 시너지 · 사회적인 상황을 읽고, 맞는 말인지와 우리의 선택을 토의한다'],
            ['기록과 대조해 다시 쓰기, 대체 편지', 'AI가 쓰는 모든 글', '부적절한 응답과 개인정보 대응', '이상한 편지를 신고하고, 왜 이상한지 설명한다'],
          ].map((row) => h('tr', null, row.map((x, i) => h('td', null, i === 0 ? h('b', null, x) : x)))))),
        h('div', { class: 'note', style: { marginTop: '12px' } }, 'AI가 하지 않는 것: 문제의 이름이나 원인 알려 주기 ✕ · 해결책 추천 ✕ · 점수·별점·만족도 매기기 ✕ · 시간과 비용 계산 ✕ (시뮬레이터가 계산) · 학생 대신 판단하기 ✕ (수용할지, 무엇을 고칠지는 모둠이 정함)'))));
    drawHint();
    showTest(ai.test);

    // 수업 전 설정: 마을별 한도, 모둠 배정
    const limitInputs = {};
    const limits = V().reduce((a, v) => a + v.limit, 0);
    const cur = ((V()[0].solverGroup - V()[0].makerGroup + 5) % 5) || 1;
    const shift = select(cur, [[1, '바로 다음 모둠이 고침 (1→2, …, 5→1)'], [2, '두 칸 옆 모둠이 고침 (1→3)'], [3, '세 칸 옆 모둠이 고침 (1→4)'], [4, '네 칸 옆 모둠이 고침 (1→5)']], { style: { width: 'auto' } });
    wrap.append(h('div', { class: 'card sect' }, h('h2', null, '수업 전 설정'),
      h('div', { class: 'stack', style: { gap: '16px' } },
        h('div', null,
          h('div', { class: 'lbl', style: { marginBottom: '6px' } }, `마을별 도토리 한도 (지금 합계 ${limits} / 전체 예산 ${data.settings.budgetTotal})`),
          h('div', { class: 'row wrap' },
            V().map((v) => { limitInputs[v.zone] = input(v.limit, { type: 'number', min: 0, max: 100, class: 'inp sm', style: { width: '74px' } }); return h('label', { class: 'row', style: { gap: '6px' } }, zbadge(v.zone), limitInputs[v.zone]); }),
            h('button', { class: 'btn sm teal', onclick: () => act('/api/teacher/settings', { limits: Object.fromEntries(Object.entries(limitInputs).map(([z, el]) => [z, el.value])) }, '한도를 저장했어요.') }, '한도 저장'))),
        h('div', null,
          h('div', { class: 'lbl', style: { marginBottom: '6px' } }, '만든 모둠과 고칠 모둠'),
          h('div', { class: 'row wrap' }, shift, h('button', { class: 'btn sm', onclick: () => act('/api/teacher/settings', { shift: shift.value }, '배정을 바꿨어요.') }, '배정 적용'))))));

    wrap.append(h('div', { class: 'card sect' }, h('h2', null, '교사 화면'),
      data.defaultPin ? h('div', { class: 'note coral', style: { marginBottom: '12px' } }, '교사 확인 번호가 기본값 0000입니다. dotori-city 폴더의 .env 파일에서 TEACHER_PIN을 바꾸고 서버를 다시 켜 주세요.') : null,
      h('button', { class: 'btn', onclick: leaveTeacher }, '교사 화면에서 나가기')));
    return wrap;
  }

  // ───────────────────────── 기록: 신고와 AI 호출 ─────────────────────────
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
        l.error ? h('p', { class: 'small overtext' }, `${l.error} ${l.detail || ''}`) : null,
        l.output ? h('p', { class: 'small' }, l.output) : null,
        l.notes && l.notes.length ? h('p', { class: 'small muted' }, l.notes.join(' ')) : null,
        l.history && l.history.some((x) => x.violations.length) ? h('pre', { class: 'log' }, l.history.map((x) => `[${x.try}번째] ${x.text}\n  → ${x.violations.length ? x.violations.join(' / ') : '통과'}`).join('\n')) : null));
    }
    wrap.append(log);
    return wrap;
  }

  draw();
  // 학생 쪽 변화를 주기적으로 받아 온다 (글을 적는 중에는 건드리지 않는다)
  const timer = setInterval(async () => {
    const el = document.activeElement;
    if (el && /INPUT|TEXTAREA|SELECT/.test(el.tagName)) return;
    try {
      const next = await get('/api/teacher/all');
      const sig = (d) => JSON.stringify([d.villages.map((v) => [v.status, v.step.key, v.todo, !!v.solve.cityLetter, v.solve.complaint && v.solve.complaint.verified]), d.reports.length, d.aiLog.length, d.ai.ready]);
      if (sig(next) !== sig(data)) { data = next; draw(); }
    } catch { /* 다음 번에 */ }
  }, 5000);
  return () => clearInterval(timer);
}
