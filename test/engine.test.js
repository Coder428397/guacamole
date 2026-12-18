import test from 'node:test';
import assert from 'node:assert/strict';
import { VILLAGES, getVillage, neighborNames, simVillage } from '../lib/villages.js';
import { simulate, checkPlan, replayChooser, conditions, letterFacts, runText, compareOutcomes } from '../public/core/engine.js';
import { checkLetter } from '../public/core/checks.js';

const run = (id, items = [], choose) => simulate(getVillage(id), items, choose);
const sum = (id, items) => run(id, items).summary;

test('마을 설정은 1~5모둠 순서로 불러온다', () => {
  assert.deepEqual(VILLAGES.map((v) => v.id), ['haru', 'bora', 'jungwoo', 'sunja', 'boksun']);
  for (const v of VILLAGES) assert.equal(v.budget, 20);
  assert.deepEqual(simVillage(getVillage('haru'), { items: false }).items, []);
  assert.equal(simVillage(getVillage('haru')).items.length, 6);
});

test('하루: 서쪽 길로 돌아가 9시 버스를 놓친다', () => {
  const s = sum('haru');
  assert.equal(s.route, 'west');
  assert.equal(s.arrive, 547);
  assert.equal(s.missed, true);
  assert.equal(s.bus, 560);
  assert.equal(s.school, 580);
  assert.equal(s.late, 10);
  assert.deepEqual(s.myeongja, { wait: 4, seated: false, roof: false });
});

test('하루: 의자만 놓으면 하루는 그대로이고 명자는 앉아서 기다린다', () => {
  const r = run('haru', ['bench']);
  assert.equal(r.summary.late, 10);
  assert.equal(r.summary.myeongja.seated, true);
  assert.equal(r.neighbors[0].tone, 'help');
});

test('하루: 동쪽 경사로와 의자(20도토리)로 9시 버스를 탄다', () => {
  const v = getVillage('haru');
  assert.equal(checkPlan(v, ['ramp-east', 'bench']).cost, 20);
  const s = sum('haru', ['ramp-east', 'bench']);
  assert.equal(s.route, 'east');
  assert.equal(s.arrive, 535);
  assert.equal(s.bus, 540);
  assert.equal(s.missed, false);
  assert.equal(s.late, 0);
});

test('하루: 버스를 늦추면 하루는 제시간이지만 명자와 승객의 부담이 생긴다', () => {
  const r = run('haru', ['bus-later']);
  assert.equal(r.summary.bus, 550);
  assert.equal(r.summary.missed, false);
  assert.equal(r.summary.school, 570);
  assert.equal(r.summary.late, 0);
  assert.equal(r.summary.myeongja.wait, 14);
  assert.deepEqual(r.neighbors.map((n) => [n.name, n.tone]), [['명자', 'burden'], ['버스 승객', 'burden']]);
});

test('보라: 조정 전후 바깥에서 논 저녁 수', () => {
  const s = sum('bora');
  assert.equal(s.outdoor, 1);
  assert.equal(s.home, 4);
  const bridge = sum('bora', ['footbridge']);
  assert.equal(bridge.outdoor, 5);
  assert.equal(bridge.park, 4);
  assert.equal(bridge.travel, 64);
  assert.equal(sum('bora', ['buffer']).outdoor, 3);
  assert.equal(sum('bora', ['factory-hours']).outdoor, 4);
  assert.equal(sum('bora', ['dust']).outdoor, 4);
  assert.equal(sum('bora', ['buffer', 'factory-hours']).outdoor, 5);
  const gym = sum('bora', ['gym']);
  assert.equal(gym.outdoor, 1);
  assert.equal(gym.gym, 4);
});

test('보라: 공장 가동을 줄이면 민수의 근무가 당겨진다', () => {
  const r = run('bora', ['factory-hours']);
  assert.equal(r.neighbors[0].name, '민수');
  assert.equal(r.neighbors[0].tone, 'burden');
  assert.match(r.neighbors[0].text, /6시부터/);
  const rows = conditions(getVillage('bora'), ['factory-hours']);
  assert.match(rows.find((row) => row.key === 'minsu').value, /6시부터/);
});

test('정우: 처음에는 위층 작업 아래에서 2시간 일한다', () => {
  const s = sum('jungwoo');
  assert.equal(s.exposure, 2);
  assert.equal(s.sortDone, 900);
  assert.equal(s.delivered, 900);
  assert.equal(s.late, 0);
  assert.equal(s.idle, 3);
});

test('정우: 항목마다 다른 대가', () => {
  const net = sum('jungwoo', ['net']);
  assert.equal(net.exposure, 0);
  assert.equal(net.protectedHours, 2);
  assert.equal(net.sortDone, 660);
  assert.equal(net.extraDay, 0);
  const split = sum('jungwoo', ['split-hours']);
  assert.equal(split.exposure, 0);
  assert.equal(split.extraDay, 1);
  const officer = sum('jungwoo', ['safety-officer']);
  assert.equal(officer.paused, 2);
  assert.equal(officer.extraDay, 1);
  const zone = sum('jungwoo', ['zone-control']);
  assert.equal(zone.exposure, 0);
  assert.equal(zone.delivered, 1020);
  assert.equal(zone.late, 2);
});

test('순자: 판 상추 상자 수', () => {
  const s = sum('sunja');
  assert.equal(s.sold, 11);
  assert.deepEqual(s.byHarvest.map((h) => h.sold), [8, 3]);
  assert.equal(sum('sunja', ['store-day']).sold, 18);
  assert.equal(sum('sunja', ['shared-truck']).sold, 18);
  assert.equal(sum('sunja', ['unmanned-stand']).sold, 16);
  assert.equal(sum('sunja', ['cold-storage']).sold, 17);
});

test('순자: 같은 양이면 덜 오가는 방법을 고르고 이유를 남긴다', () => {
  const r = run('sunja', ['store-day']);
  const monday = r.trace[0];
  assert.equal(monday.chosen, 'store');
  assert.match(monday.why, /덜 오가는/);
  assert.equal(r.summary.byHarvest[0].sold, 10);
  assert.equal(r.summary.byHarvest[1].sold, 8);
});

test('복순: 저녁에 이야기를 나눈 날', () => {
  assert.equal(sum('boksun').talk, 0);
  const shelter = sum('boksun', ['shelter']);
  assert.equal(shelter.talk, 2);
  assert.equal(shelter.dinner, 2);
  const cleanup = sum('boksun', ['shelter', 'cleanup']);
  assert.equal(cleanup.talk, 5);
  assert.equal(cleanup.dinner, 5);
  assert.deepEqual(cleanup.duty, { misook: 2, jihoon: 1 });
  const late = sum('boksun', ['shelter', 'cleanup', 'hours-late']);
  assert.equal(late.jihoon, 3);
  assert.equal(sum('boksun', ['visit']).talk, 2);
  const bench = sum('boksun', ['bench']);
  assert.equal(bench.talk, 2);
  assert.equal(bench.places.home, 3);
  const shuttle = sum('boksun', ['shuttle']);
  assert.equal(shuttle.talk, 3);
  assert.equal(shuttle.dinner, 0);
  assert.equal(sum('boksun', ['shelter', 'visit']).talk, 2);
});

test('복순: 이야기할 사람이 없으면 의자 대신 집에 있다', () => {
  const r = run('boksun', ['bench']);
  const tuesday = r.trace[1];
  assert.equal(tuesday.chosen, 'home');
  assert.match(tuesday.why, /집에 있었어요/);
});

test('예산과 필요한 항목을 확인한다', () => {
  const haru = getVillage('haru');
  const over = checkPlan(haru, ['ramp-east', 'bench', 'sign']);
  assert.equal(over.ok, false);
  assert.equal(over.cost, 22);
  assert.match(over.errors.join(), /2개 모자라요/);
  assert.equal(checkPlan(haru, ['ramp-east', 'bench', 'sign'], 25).ok, true);
  const boksun = getVillage('boksun');
  assert.equal(checkPlan(boksun, ['cleanup']).ok, false);
  assert.equal(checkPlan(boksun, ['shelter', 'cleanup']).ok, true);
  assert.equal(checkPlan(haru, ['nothing']).ok, false);
  assert.deepEqual(checkPlan(haru, ['sign', 'bench', 'sign']).items, ['bench', 'sign']);
});

test('할 수 없는 행동을 고르면 목표 규칙으로 대신 고른다', () => {
  const r = run('haru', [], () => ({ id: 'east', why: '가까워서', by: 'ai' }));
  assert.equal(r.trace[0].chosen, 'west');
  assert.equal(r.trace[0].by, 'rule');
});

test('저장한 선택으로 다시 실행하면 같은 결과가 나온다', () => {
  for (const v of VILLAGES) {
    let seed = 7;
    const random = (d) => {
      const ok = d.options.filter((o) => o.feasible);
      seed = (seed * 31 + 11) % 97;
      return { id: ok[seed % ok.length].id, why: '임의 선택', by: 'ai' };
    };
    const items = v.items.slice(0, 2).map((i) => i.id).filter((id) => checkPlan(v, [id]).ok);
    const first = simulate(v, items, random);
    const again = simulate(v, items, replayChooser(first.trace));
    assert.deepEqual(again.summary, first.summary, v.id);
    assert.deepEqual(again.trace.map((t) => t.by), first.trace.map((t) => t.by), v.id);
  }
});

test('결과 비교표는 바뀐 줄을 표시한다', () => {
  const rows = compareOutcomes(run('haru'), run('haru', ['bus-later']));
  assert.equal(rows.find((r) => r.key === 'route').changed, false);
  assert.equal(rows.find((r) => r.key === 'school').changed, true);
});

function keywordsOf(items) {
  return items.flatMap((item) => item.keywords ?? []);
}

test('처음 화면(조건표와 처음 실행 기록)은 해결 항목을 떠올리게 하지 않는다', () => {
  for (const v of VILLAGES) {
    const text = [
      conditions(v, []).map((row) => `${row.label} ${row.value}`).join('\n'),
      runText(simulate(v, [])),
    ].join('\n');
    const hit = keywordsOf(v.items).find((word) => text.includes(word));
    assert.equal(hit, undefined, `${v.id}: '${hit}'`);
    for (const word of v.banned.resident) assert.ok(!text.includes(word), `${v.id}: '${word}'`);
  }
});

function* subsets(list) {
  for (let mask = 0; mask < 1 << list.length; mask += 1) yield list.filter((_, i) => mask & (1 << i));
}

test('대체 편지(실행 기록으로 쓴 주민 편지)는 모든 조합에서 점검을 통과한다', () => {
  for (const v of VILLAGES) {
    const base = simulate(v, []);
    let count = 0;
    for (const items of subsets(v.items.map((i) => i.id))) {
      if (!checkPlan(v, items, 999).ok) continue;
      const r = simulate(v, items);
      const text = letterFacts(v, r, base).join(' ');
      const unused = v.items.filter((i) => !r.items.includes(i.id));
      const source = [runText(r), runText(base), conditions(v, r.items).map((row) => `${row.label} ${row.value}`).join('\n')].join('\n');
      const issues = checkLetter(text, { kind: 'resident', source, banned: v.banned.resident, keywords: keywordsOf(unused), neighbors: neighborNames(v) });
      assert.deepEqual(issues, [], `${v.id} [${items.join(', ')}]: ${text}`);
      count += 1;
    }
    assert.ok(count >= 16, v.id);
  }
});
