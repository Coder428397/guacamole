// 6차시 — 다섯 마을을 함께 읽기 (열린 과제 · 섬 전체 탐구)
import { get, session } from '../api.js';
import { h, icon, acorn, ZONE_COLOR, villageName, villageMark } from '../ui.js';
import { go } from '../nav.js';
import { chosenOption, optionFacts } from '../sim.js';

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
      h('div', null, h('h1', null, '다섯 마을을 함께 읽기'), h('p', null, '다섯 마을에는 첫 시간에 배운 개념이 어떻게 나타났을까?'))),
    h('div', { class: 'card titlecard' }, h('div', null, h('p', null, '도토리 전체 예산'), h('h1', { style: { fontSize: '20px' } }, acorn(used, ` / ${data.budgetTotal}`))))));

  inner.append(h('div', { class: 'note teal', style: { marginBottom: '16px' } },
    '마을마다 네 가지를 짚어요: ① 처음의 생활 변화 ② 관련 개념 ③ 적용한 해결책 ④ 남아 있는 문제. 도시에서 일자리가 늘었을 때 도시 주택가와 인근 촌락에서 어떤 변화가 함께 나타날지, 서로 영향을 주는 마을을 연결해 보세요.'));

  const facts = (run, id) => {
    if (!run) return null;
    const r = run.residents.find((x) => x.id === id);
    const o = r ? chosenOption(r) : null;
    return o ? h('div', null, h('div', { class: 'small' }, o.label), h('div', { class: 'facts' }, optionFacts(o, r).slice(-2).map((f) => h('span', { class: `fact ${/늦음/.test(f) ? 'late' : ''}` }, f)))) : null;
  };

  const grid = h('div', { class: 'citygrid' });
  for (const v of data.villages) {
    const c = ZONE_COLOR[v.zone];
    const people = v.before ? v.before.residents : [];
    grid.append(h('div', { class: 'card pad', style: { borderTop: `8px solid ${c.main}` } },
      h('div', { class: 'row', style: { marginBottom: '8px' } },
        h('span', { class: 'zbadge', style: { background: c.main } }, villageMark(v)),
        h('div', { class: 'grow' }, h('b', { style: { fontSize: '18px' } }, villageName(v)), h('div', { class: 'small muted' }, `${v.makerGroup}모둠 제작 · ${v.solverGroup}모둠 해결`)),
        h('button', { class: 'btn sm', onclick: () => go(`#/village/${v.zone}`) }, '마을 열기')),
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
        h('div', null, h('span', { class: 'tag coral' }, '④ 남아 있는 문제'), h('p', { class: 'small', style: { marginTop: '4px' } }, v.remaining || h('span', { class: 'muted' }, '해결 모둠이 아직 적지 않았어요.'))),
        v.showScene ? h('div', null, h('span', { class: 'tag blue' }, '다시 보여 줄 장면'), h('p', { class: 'small', style: { marginTop: '4px' } }, v.showScene)) : null)));
  }
  inner.append(grid);
}
