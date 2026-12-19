// 6차시 — 다섯 마을을 함께 읽기 (열린 과제 · 섬 전체 탐구)
import { get, post, session } from '../api.js';
import { h, add, clear, icon, acorn, busy, toast, when, ZONE_COLOR, villageName, villageMark } from '../ui.js';
import { go } from '../nav.js';
import { chosenOption, optionFacts } from '../sim.js';
import { VillageScene } from '../scene/village.js';
import { runRow } from './village-work.js';

const STAGE_SECONDS = 7;   // 한 판(초기 · 1차 · 최종)을 보여 주는 시간

export async function mount(root) {
  let data;
  try {
    data = await get('/api/city');
  } catch (e) {
    root.append(h('div', { class: 'page' }, h('div', { class: 'page-in' }, h('div', { class: 'card sect' },
      h('h2', null, icon('lock', 22), '섬 전체 탐구는 아직 잠겨 있어요'), h('p', { class: 'desc' }, e.message),
      h('button', { class: 'btn teal', onclick: () => go('#/island') }, '섬으로 돌아가기')))));
    return;
  }
  const teacher = session.role === 'teacher';
  const page = h('div', { class: 'page' });
  const inner = h('div', { class: 'page-in', style: { maxWidth: '1280px' } });
  page.append(inner);
  root.append(page);

  const used = data.villages.reduce((a, v) => a + (v.isFinal ? v.cost : 0), 0);
  inner.append(h('div', { class: 'page-top' },
    h('button', { class: 'card backbtn', onclick: () => go('#/island') }, icon('back', 20, 2.6), '섬으로'),
    h('div', { class: 'card titlecard grow' },
      h('div', { class: 'logo' }, icon('city', 30, 2.2)),
      h('div', null, h('h1', null, '다섯 마을 함께 읽기'), h('p', null, '첫 시간에 배운 개념이 마을마다 어떻게 나타났을까요?'))),
    h('div', { class: 'card titlecard' }, h('div', null, h('p', null, '도토리 전체 예산'), h('h1', { style: { fontSize: '20px' } }, acorn(used, ` / ${data.budgetTotal}`))))));

  inner.append(h('div', { class: 'note teal', style: { marginBottom: '16px' } },
    '마을마다 네 가지를 짚어요: ① 처음의 생활 변화 ② 관련 개념 ③ 적용한 해결책 ④ 남아 있는 문제. 서로 영향을 주는 마을을 연결해 보세요.'));

  const facts = (run, id) => {
    if (!run) return null;
    const r = run.residents.find((x) => x.id === id);
    const o = r ? chosenOption(r) : null;
    return o ? h('div', null, h('div', { class: 'small' }, o.label), h('div', { class: 'facts' }, optionFacts(o, r).slice(-2).map((f) => h('span', { class: `fact ${/늦음/.test(f) ? 'late' : ''}` }, f)))) : null;
  };

  // ───────── 차례로 보기: 마을을 하나씩 돌며 초기 → 1차 → 최종 실행을 보여 준다 ─────────
  const tourList = data.villages.filter((v) => v.ready && v.residents.length);
  const tour = { vi: 0, si: 0, playing: true, elapsed: 0, scene: null, chips: {}, props: new Map() };
  const stageEl = h('div', { class: 'stage sky' });
  const labels = h('div', { class: 'labels' });
  stageEl.append(labels);
  const tourHead = h('div', { class: 'tourhead' });
  const tourSide = h('div', { class: 'tourside' });
  const bar = h('i');
  const tourCard = h('div', { class: 'card tour' }, tourHead,
    h('div', { class: 'tourbody' }, h('div', { class: 'tourstage' }, stageEl), tourSide),
    h('div', { class: 'tourbar' }, bar));

  const cur = () => tourList[tour.vi];
  const optOf = (run, id) => { const r = run ? run.residents.find((x) => x.id === id) : null; return r ? chosenOption(r) : null; };

  function showVillage(i) {
    tour.vi = (i + tourList.length) % tourList.length;
    if (tour.scene) tour.scene.dispose();
    clear(labels);
    tour.chips = {}; tour.props = new Map();
    const v = cur();
    tour.scene = new VillageScene(stageEl, { topic: v.scene, residents: v.residents });
    for (const r of v.residents.slice(0, 4)) {
      const el = h('div', { class: 'mail-chip quiet' });
      tour.chips[r.id] = el;
      labels.append(el);
      if (tour.scene.ok) tour.scene.addLabel(el, tour.scene.anchor(r.id), 'bottom');
    }
    if (!tour.scene.ok) stageEl.parentElement.classList.add('hidden');
    showStage(0);
  }

  function showStage(k) {
    const v = cur();
    tour.si = Math.min(Math.max(0, k), v.stages.length - 1);
    tour.elapsed = 0;
    const st = v.stages[tour.si];
    const base = v.stages[0].run;
    const sc = tour.scene;

    // 마을에 세운 것과 그 이름표
    if (sc.ok) {
      const anchors = sc.setProps(st.projects.map((p) => ({ id: p.id, prop: p.prop, name: p.name, place: p.place })));
      for (const [id, el] of tour.props) if (!st.projects.some((p) => p.id === id)) { sc.removeLabel(el); tour.props.delete(id); }
      for (const a of anchors) {
        if (tour.props.has(a.id)) continue;
        const el = h('div', { class: 'prop-chip' }, st.projects.find((p) => p.id === a.id).name);
        labels.append(el);
        sc.addLabel(el, a.pos, 'bottom');
        tour.props.set(a.id, el);
      }
    }
    // 주민 이름표: 이름과 그 판에서 생긴 일 한마디
    for (const r of v.residents.slice(0, 4)) {
      const o = optOf(st.run, r.id);
      const b = optOf(base, r.id);
      const fact = !o ? null : o.onTime === true ? ['ok', `${o.spare}분 남음`] : o.onTime === false ? ['late', `${o.late}분 늦음`]
        : tour.si > 0 && b && b.id !== o.id ? ['ok', '행동이 달라졌어요'] : null;
      add(clear(tour.chips[r.id]), [h('span', { class: 'ico' }, icon('user', 16, 2.4)), r.name, fact ? h('span', { class: `fact ${fact[0]}` }, fact[1]) : null]);
      if (sc.ok) sc.hop(r.id);
    }
    paintTour();
  }

  function paintTour() {
    const v = cur();
    const st = v.stages[tour.si];
    const c = ZONE_COLOR[v.zone];
    clear(tourHead);
    add(tourHead, [
      h('span', { class: 'zbadge', style: { background: c.main } }, villageMark(v)),
      h('div', { class: 'grow' }, h('b', { class: 'tourname' }, villageName(v)), h('span', { class: 'small muted' }, ` ${tour.vi + 1} / ${tourList.length} · ${v.makerGroup}모둠 제작 · ${v.solverGroup}모둠 해결`)),
      h('div', { class: 'tourstages' }, v.stages.map((s, i) => h('button', { class: i === tour.si ? 'on' : '', onclick: () => showStage(i) }, s.name))),
      h('div', { class: 'row tourctl' },
        h('button', { class: 'btn sm', 'aria-label': '이전 마을', onclick: () => showVillage(tour.vi - 1) }, icon('back', 16, 2.6), '이전 마을'),
        h('button', { class: `btn sm ${tour.playing ? '' : 'teal'}`, onclick: () => { tour.playing = !tour.playing; paintTour(); } }, tour.playing ? '멈춤' : [icon('play', 14), '이어 보기']),
        h('button', { class: 'btn sm', 'aria-label': '다음 마을', onclick: () => showVillage(tour.vi + 1) }, '다음 마을', icon('next', 16, 2.6)))]);
    clear(tourSide);
    add(tourSide, [
      h('div', { class: 'row' }, h('b', { class: 'tourstep' }, st.name), tour.si > 0 ? h('span', { class: 'right' }, acorn(st.cost, ` / ${v.limit}`)) : null),
      st.projects.length ? h('div', { class: 'stack tight' }, st.projects.map((p) => h('div', { class: 'proj on', style: { cursor: 'default' } }, h('div', { class: 'grow' }, h('b', null, p.name)), acorn(p.cost))))
        : h('p', { class: 'muted' }, tour.si === 0 ? '아무것도 바꾸지 않은 처음 그대로의 마을이에요.' : '켠 사업이 없어요.'),
      h('div', { class: 'stack tight' }, st.run.residents.map((r) => runRow(r, { base: tour.si > 0 ? v.stages[0].run : null, showOthers: false }))),
      v.stages.length === 1 ? h('p', { class: 'small muted' }, '이 마을은 아직 저장한 수정본이 없어서 초기 마을만 보여요.') : null]);
  }

  /** 시간이 차면 다음 판으로, 마지막 판이면 다음 마을로 넘어간다 */
  function advance() {
    if (tour.si < cur().stages.length - 1) showStage(tour.si + 1);
    else showVillage(tour.vi + 1);
  }
  let ticker = null;
  if (tourList.length) {
    inner.append(tourCard);
    showVillage(0);
    ticker = setInterval(() => {
      if (!tour.playing || document.hidden) return;
      tour.elapsed += 0.1;
      bar.style.width = `${Math.min(100, (tour.elapsed / STAGE_SECONDS) * 100)}%`;
      if (tour.elapsed >= STAGE_SECONDS) advance();
    }, 100);
  }

  // ───────── 하나의 도시가 된다면: AI가 다섯 마을의 지금 모습을 보고 지어낸 가상의 상황 ─────────
  const MERGE_KIND = { problem: ['coral', '생길 수 있는 문제'], synergy: ['teal', '서로 도움이 되는 점'], social: ['purple', '사회적인 상황'] };
  const mergeBody = h('div');
  const badgeOf = (name) => {
    const v = data.villages.find((x) => x.name === name);
    return h('span', { class: 'mergev' }, v ? h('span', { class: 'zbadge', style: { background: ZONE_COLOR[v.zone].main } }, villageMark(v)) : null, name);
  };
  async function askMerge(button, again) {
    await busy(button, async () => {
      const out = await post('/api/city/merge', { again });
      data.merge = out.merge;
      paintMerge();
      toast('가상의 상황이 도착했어요.', 'good');
    });
  }
  function paintMerge() {
    clear(mergeBody);
    const m = data.merge;
    if (!m) {
      add(mergeBody, [
        h('p', { class: 'desc' }, '다섯 마을이 길로 이어져 하나의 도시가 된다면 어떤 일이 생길까요? AI가 다섯 마을의 조건과 켠 사업, 주민의 행동을 보고 있을 법한 상황을 들려줘요.'),
        data.aiReady ? h('button', { class: 'btn teal big', onclick: (e) => askMerge(e.currentTarget, false) }, icon('spark', 18), 'AI에게 가상의 상황 물어보기')
          : h('div', { class: 'note' }, 'AI가 아직 연결되지 않았어요. 선생님이 교사실에서 AI를 연결하면 볼 수 있어요.')]);
      return;
    }
    add(mergeBody, [
      h('div', { class: 'note blue', style: { marginBottom: '14px' } }, 'AI가 다섯 마을의 지금 모습을 보고 지어낸 가상의 상황이에요. 실제 지역에 대한 예측이 아니에요. 맞는 말인지, 우리라면 어떻게 할지는 함께 이야기해서 정해요.'),
      m.stale ? h('div', { class: 'note', style: { marginBottom: '14px' } }, '이 이야기를 만든 뒤에 마을이 바뀌었어요. 지금 모습으로 다시 만들 수 있어요.') : null,
      h('div', { class: 'mergegrid' }, ['problem', 'synergy', 'social'].map((kind) => {
        const list = m.items.filter((x) => x.type === kind);
        return h('div', { class: 'stack' }, h('span', { class: `tag ${MERGE_KIND[kind][0]} mergekind` }, MERGE_KIND[kind][1]),
          list.length ? list.map((x) => h('div', { class: 'subcard', style: { margin: 0 } },
            h('h4', null, x.title),
            h('div', { class: 'row wrap', style: { gap: '6px', marginBottom: '8px' } }, x.villages.map(badgeOf)),
            h('p', null, x.story),
            h('p', { class: 'mergeq' }, icon('users', 16), x.question)))
            : h('p', { class: 'muted small' }, '이번에는 없었어요.'));
      })),
      h('div', { class: 'row wrap', style: { marginTop: '14px' } },
        h('span', { class: 'small muted' }, `${when(m.at)}에 만듦${m.model ? ` · ${m.model}` : ''}`),
        data.aiReady ? h('button', { class: 'btn sm right', onclick: (e) => askMerge(e.currentTarget, true) }, icon('reset', 16), '다시 만들기') : null)]);
  }
  paintMerge();
  inner.append(h('div', { class: 'card sect' }, h('h2', null, icon('city', 22), '다섯 마을이 하나의 도시가 된다면'), mergeBody));

  const grid = h('div', { class: 'citygrid' });
  for (const v of data.villages) {
    const c = ZONE_COLOR[v.zone];
    const people = v.before ? v.before.residents : [];
    grid.append(h('div', { class: 'card pad', style: { borderTop: `8px solid ${c.main}` } },
      h('div', { class: 'row cityhead', style: { marginBottom: '8px' } },
        h('span', { class: 'zbadge', style: { background: c.main } }, villageMark(v)),
        h('div', { class: 'grow' }, h('b', { style: { fontSize: '18px' } }, villageName(v)), h('div', { class: 'small muted' }, `${v.makerGroup}모둠 제작 · ${v.solverGroup}모둠 해결`)),
        h('div', { class: 'row' },
          tourList.includes(v) ? h('button', { class: 'btn sm', onclick: () => { tour.playing = true; showVillage(tourList.indexOf(v)); page.scrollTo({ top: 0, behavior: 'smooth' }); } }, icon('play', 14), '여기부터 보기') : null,
          h('button', { class: 'btn sm', onclick: () => go(`#/village/${v.zone}`) }, '마을 열기'))),
      h('div', { class: 'stack tight' },
        h('div', null, h('span', { class: 'tag orange' }, '① 처음의 생활 변화'), h('p', { class: 'small', style: { marginTop: '4px', lineHeight: 1.6 } }, `“${v.firstLetter}” — ${v.sender}`)),
        h('div', null, h('span', { class: 'tag purple' }, '② 관련 개념'), h('p', { class: 'small', style: { marginTop: '4px' } }, h('b', null, v.topic), teacher ? ` · ${v.concept}` : ''),
          v.statement ? h('p', { class: 'small muted' }, `해결 모둠이 찾은 문제: ${v.statement}`) : null),
        h('div', null, h('span', { class: 'tag teal' }, '③ 적용한 해결책'), h('span', { class: 'right small', style: { float: 'right' } }, acorn(v.cost, ` / ${v.limit}`)),
          v.applied.length ? h('div', { class: 'small', style: { marginTop: '4px' } }, v.applied.map((p) => h('div', null, '· ', p.name, ' ', acorn(p.cost))), v.isFinal ? null : h('span', { class: 'muted' }, '(1차 수정본 기준 · 최종본은 아직)'))
            : h('p', { class: 'small muted', style: { marginTop: '4px' } }, '아직 저장한 수정본이 없어요.')),
        v.after ? h('table', { class: 't', style: { fontSize: '13px' } },
          h('tr', null, h('th', null, '주민'), h('th', null, '처음'), h('th', null, v.isFinal ? '최종본' : '1차 수정본')),
          people.map((r) => h('tr', null, h('td', null, h('b', null, r.name)), h('td', null, facts(v.before, r.id)), h('td', null, facts(v.after, r.id))))) : null,
        h('div', null, h('span', { class: 'tag coral' }, '④ 남아 있는 문제'), h('p', { class: 'small muted', style: { marginTop: '4px' } }, '아직 어려움이 남은 주민이 있는지 찾아, 기록지에 적은 내용과 함께 이야기해요.')))));
  }
  inner.append(grid);

  return () => {
    if (ticker) clearInterval(ticker);
    if (tour.scene) tour.scene.dispose();
  };
}
