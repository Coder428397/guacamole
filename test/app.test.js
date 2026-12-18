import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createApp, SECURITY_HEADERS } from '../lib/app.js';
import { createMemoryStore, createStore } from '../lib/store.js';
import { getVillage } from '../lib/villages.js';
import { MAYOR_SIGN } from '../public/core/sheets.js';

const KEY = 'teacher-key-for-tests';
const ENV = { TEACHER_KEY: KEY };
const ASSIGN = { A: 'haru', B: 'bora', C: 'jungwoo', D: 'sunja', E: 'boksun' };
const haru = getVillage('haru');

const OFF = {
  enabled: false,
  reason: 'off',
  model: null,
  timeoutMs: 15000,
  budgetMs: 40000,
  async chat() {
    throw new Error('꺼져 있을 때는 부르지 않아야 해요');
  },
};

function fakeLlm(reply) {
  const calls = [];
  return {
    enabled: true,
    reason: null,
    model: 'fake',
    timeoutMs: 15000,
    budgetMs: 60000,
    calls,
    async chat(messages) {
      calls.push(messages);
      return reply(messages, calls.length);
    },
  };
}

const isAction = (messages) => messages[0].content.includes('답은 JSON');
const firstFeasible = (messages) => messages.find((m) => m.role === 'user').content.split('[고를 수 있는 행동]')[1]?.match(/"([^"]+)"/)?.[1];
const actionReply = (messages) => `{"action":"${firstFeasible(messages)}","why":"목표를 생각해서 이 행동을 골랐어요."}`;
const PLAIN_LETTER = '오늘도 평소처럼 하루를 보냈어요. 바뀐 마을을 직접 다녀 보았어요. 아직 마음이 조금 급할 때가 있어요.';

const INPUT = { conditions: ['depart', 'west'], scenes: ['0.0', '0.2'], situation: '친구가 정류장에서 기다려 줘요', problem: '휠체어로 다니는 주민이 아침 버스를 놓친다' };
const FIRST = '아침마다 집에서 나와 서쪽 길로 정류장에 가요. 오늘도 정류장에 도착해 보니 버스가 이미 떠나 있었어요. 친구는 먼저 와서 저를 기다려 주었어요. 제가 아침마다 버스를 탈 수 있게 도와주실 수 있을까요?';
const FIRST_EDITED = FIRST.replace('친구는 먼저 와서', '같은 단지 친구는 먼저 와서');
const REASON = '문제 이름이 드러나는 낱말을 생활 속 장면으로 바꿨어요.';
const MEMO = '편지 속 장면이 자연스러워요.';
const FINDING = {
  goal: '아침 수업 전에 학교에 가려고 했어요.',
  quote: '정류장에 도착해 보니 버스가 이미 떠나 있었어요.',
  result: '서쪽 길로 가면 첫 버스를 놓쳐요.',
  gap: '정류장이 보이는데도 늦게 도착해요.',
  unknown: '',
  problem: '이사 온 주민이 가까운 길을 쓰지 못해 아침 버스를 놓친다.',
  letterClue: '늘 같은 길로 돌아간다는 말',
  screenClue: '동쪽 길 입구의 계단',
};
const JUDGE = { data: '실행 기록의 도착 시각', keep: '서쪽 길 안내', adjust: '버스 시간은 그대로 둬요', reason: '예산 안에서 먼저 길을 고쳐요' };

async function start(t, { env = ENV, llm = OFF, store = createMemoryStore() } = {}) {
  const app = createApp({ env, store, llm });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, store, client: () => client(base) };
}

// 쿠키를 기억하는 작은 브라우저
function client(base) {
  const jar = new Map();
  async function call(method, path, body, headers = {}) {
    const h = { origin: base, ...headers };
    if (jar.size) h.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    if (body !== undefined && !h['content-type']) h['content-type'] = 'application/json';
    const res = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(';');
      const i = pair.indexOf('=');
      const name = pair.slice(0, i).trim();
      const value = pair.slice(i + 1).trim();
      if (!value || attrs.some((a) => /^\s*max-age=0$/i.test(a))) jar.delete(name);
      else jar.set(name, value);
    }
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, json, text, headers: res.headers };
  }
  const c = {
    jar,
    get: (path, headers) => call('GET', path, undefined, headers),
    post: (path, body = {}, headers) => call('POST', path, body, headers),
    del: (path) => call('DELETE', path, {}),
  };
  c.act = async (body, status = 200) => {
    const r = await c.post('/api/actions', body);
    assert.equal(r.status, status, JSON.stringify(r.json));
    return r.json;
  };
  c.state = async () => {
    const r = await c.get('/api/state');
    assert.equal(r.status, 200, JSON.stringify(r.json));
    return r.json;
  };
  return c;
}

async function setup(t, opts) {
  const ctx = await start(t, opts);
  const teacher = ctx.client();
  assert.equal((await teacher.post('/api/teacher/login', { key: KEY })).status, 200);
  const made = await teacher.post('/api/classes', { name: '1학년 3반' });
  assert.equal(made.status, 201);
  const id = made.json.id;
  const act = async (body, status = 200) => {
    const r = await teacher.post(`/api/classes/${id}/actions`, body);
    assert.equal(r.status, status, JSON.stringify(r.json));
    return r.json;
  };
  const { view } = await act({ type: 'class.assign', villages: ASSIGN });
  const join = async (group, code = view.class.codes[group]) => {
    const c = ctx.client();
    const r = await c.post('/api/join', { code });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.group, group);
    return c;
  };
  return { ...ctx, teacher, id, act, join, codes: view.class.codes };
}

// 구역 A(나루마을): 1모둠이 해결하고 5모둠이 첫 편지를 쓴다.
async function toRev1({ act, join }, items = ['bench']) {
  const solver = await join(1);
  const maker = await join(5);
  await act({ type: 'class.lesson', lesson: 2 });
  await maker.act({ type: 'studio.submit', rev: 0, input: INPUT, letter: FIRST, reason: REASON, selfCheck: [true, true] });
  await act({ type: 'studio.review', zone: 'A', decision: 'approve', checks: [true, true, true, true, true] });
  await act({ type: 'class.lesson', lesson: 3 });
  await solver.act({ type: 'finding.request', rev: 0, fields: FINDING });
  await act({ type: 'finding.review', zone: 'A', decision: 'ok' });
  await solver.act({ type: 'version.save', which: 'rev1', items });
  return { solver, maker };
}

function hidden(text, words) {
  for (const word of words) assert.ok(!text.includes(word), `보이면 안 되는 내용: ${word}`);
}

test('첫 편지부터 열린 과제까지 한 구역의 수업 흐름', async (t) => {
  const { act, join, teacher, id, codes, client: newClient } = await setup(t);
  const solver = await join(1);
  const maker = await join(5);

  // 1차시: 아직 아무 마을도 열리지 않는다.
  let s = await solver.state();
  assert.equal(s.mine.locked, true);
  assert.equal(s.making, null);
  assert.equal(s.island.length, 5);
  assert.deepEqual(s.island.find((z) => z.mine).zone, 'A');
  hidden(JSON.stringify(s), [haru.name, haru.theme, ...Object.values(codes)]);

  // 2차시: 5모둠은 구역 A의 첫 편지를 쓴다.
  await act({ type: 'class.lesson', lesson: 2 });
  let m = (await maker.state()).making;
  assert.equal(m.zone, 'A');
  assert.equal(m.solver, 1);
  assert.equal(m.village.name, haru.name);
  assert.equal(m.village.setting, haru.teacher.setting);
  assert.equal(m.ai.enabled, false);
  assert.equal(m.scenes.length, 5);
  assert.equal('review' in m.studio, false);
  assert.equal('edits' in m.studio, false);
  assert.equal((await solver.state()).mine.locked, true);

  let r = await maker.act({ type: 'studio.save', rev: 0, input: INPUT });
  assert.deepEqual(r.view.making.studio.input.scenes, ['0.0', '0.2']);
  await maker.act({ type: 'studio.save', rev: 0, input: INPUT }, 409);
  r = await maker.act({ type: 'studio.draft', rev: 1 });
  assert.equal(r.result.draft.source, 'example');
  assert.ok(r.view.making.studio.letter.length > 0);
  await maker.act({ type: 'studio.submit', rev: 3, letter: FIRST, reason: REASON, selfCheck: [true, false] }, 400);
  r = await maker.act({ type: 'studio.submit', rev: 3, letter: `3모둠 친구들에게\n${FIRST}\n부지런한 하루 드림`, reason: REASON, selfCheck: [true, true] });
  assert.equal(r.view.making.studio.status, 'submitted');
  assert.equal(r.view.making.studio.letter, FIRST);
  await maker.act({ type: 'studio.save', rev: 4, letter: '고쳐요' }, 409);

  // 교사가 고쳐서 승인한다.
  r = await act({ type: 'studio.review', zone: 'A', decision: 'approve', body: FIRST_EDITED, memo: MEMO, checks: [true, true, true, true, true] });
  const studio = r.view.zones.A.doc.studio;
  assert.equal(studio.status, 'approved');
  assert.equal(studio.approved.by, 5);
  assert.equal(studio.edits.length, 1);
  assert.equal((await maker.state()).making.studio.memo, MEMO);

  // 3차시: 첫 편지가 도착하고 마을이 열린다. 마을 이름, 주제, 만든 모둠의 기록은 보이지 않는다.
  await act({ type: 'class.lesson', lesson: 3 });
  s = await solver.state();
  const mine = s.mine;
  assert.equal(mine.locked, false);
  assert.equal(mine.zone, 'A');
  assert.deepEqual(mine.resident, { name: haru.resident.name, modifier: haru.resident.modifier });
  assert.equal(mine.letters.first.from, '첫 편지 · 5모둠 작성 · 교사 승인');
  assert.equal(mine.letters.first.greeting, '1모둠 친구들에게');
  assert.equal(mine.letters.first.signature, '부지런한 하루 드림');
  assert.equal(mine.letters.first.body, FIRST_EDITED);
  assert.equal(mine.letters.resident, null);
  assert.equal(mine.unread.letters, 1);
  assert.equal(mine.open, false);
  assert.deepEqual(mine.sim.items, []);
  assert.equal(mine.plans, null);
  assert.equal(mine.agent, null);
  const text = JSON.stringify(s);
  hidden(text, [haru.name, haru.theme, haru.teacher.setting, haru.teacher.exampleLetter, haru.teacher.checkPoint, haru.resident.goal]);
  hidden(text, [INPUT.problem, INPUT.situation, REASON, MEMO, '"keywords"', '"banned"', ...Object.values(codes)]);

  r = await solver.act({ type: 'read', letter: 'first' });
  assert.equal(r.view.mine.unread.letters, 0);
  assert.equal(r.view.mine.letters.first.unread, false);

  // 문제를 확인받기 전에는 바꿀 수 있는 항목이 열리지 않는다.
  r = await solver.act({ type: 'version.save', which: 'rev1', items: ['bench'] }, 409);
  assert.equal(r.code, 'locked');
  await solver.act({ type: 'finding.request', rev: 0, fields: { ...FINDING, gap: '' } }, 400);
  await solver.act({ type: 'finding.request', rev: 0, fields: FINDING });
  await solver.act({ type: 'finding.save', rev: 1, fields: FINDING }, 409);
  await act({ type: 'finding.review', zone: 'A', decision: 'recheck' });
  r = await solver.act({ type: 'finding.request', rev: 2, fields: FINDING }, 400);
  s = await solver.state();
  assert.equal(s.mine.finding.status, 'recheck');
  assert.equal(s.mine.finding.memo, '주민이 하려던 일을 어느 지점에서 멈췄나요?');
  await solver.act({ type: 'finding.request', rev: 2, fields: FINDING, finalProblem: '동쪽 길 입구가 계단이라 아침 버스를 놓친다.' });
  await act({ type: 'finding.review', zone: 'A', decision: 'reconfirmed' });

  s = await solver.state();
  assert.equal(s.mine.open, true);
  assert.deepEqual(
    s.mine.sim.items.map((item) => item.id),
    haru.items.map((item) => item.id),
  );
  hidden(JSON.stringify(s), ['"keywords"', haru.resident.goal]);

  await solver.act({ type: 'plans.save', rev: 0, ga: { items: ['bench', 'ramp-east', 'sign'], effect: '많이 써요' }, na: { items: [] }, chosen: 'ga' }, 400);
  r = await solver.act({
    type: 'plans.save',
    rev: 0,
    ga: { items: ['ramp-east'], effect: '하루는 가까운 길로 가요' },
    na: { items: ['bus-later', 'shelter'], effect: '버스를 기다리기 편해요' },
    chosen: 'ga',
    fields: { value: '가안 · 이동할 권리', why: '매일 겪는 일이라서요' },
  });
  assert.deepEqual(r.view.mine.plans.ga.items, ['ramp-east']);
  r = await solver.act({ type: 'version.save', which: 'rev1', items: ['ramp-east'] });
  assert.equal(r.view.mine.versions.rev1.cost, 14);

  // 예산은 도토리시 전체 100 안에서, 이미 쓴 만큼보다 적게 줄 수 없다.
  await act({ type: 'class.budget', budgets: { A: 10, B: 20, C: 20, D: 20, E: 20 } }, 400);
  await act({ type: 'class.budget', budgets: { A: 30, B: 20, C: 20, D: 20, E: 20 } }, 400);
  r = await act({ type: 'class.budget', budgets: { A: 24, B: 19, C: 19, D: 19, E: 19 } });
  assert.equal(r.view.class.budgets.A, 24);
  // 모둠이 작업을 시작한 구역은 마을을 바꿀 수 없다.
  await act({ type: 'class.assign', villages: { ...ASSIGN, A: 'bora', B: 'haru' } }, 409);
  r = await act({ type: 'class.assign', shuffle: true });
  assert.equal(r.view.class.zones.A.village, 'haru');

  // 4차시 전에는 주민에게 보낼 수 없다.
  await solver.act({ type: 'agent.start' }, 409);
  await act({ type: 'mayor.send', zone: 'A', scene: '서쪽 길로 돌아가는 장면', focus: '정류장 입구' }, 409);

  // 4차시: AI 연결이 없으면 목표 규칙으로 움직이고, 대체 편지는 교사가 확인한 뒤에 도착한다.
  await act({ type: 'class.lesson', lesson: 4 });
  r = await solver.act({ type: 'agent.start' });
  assert.deepEqual(r.result, { done: true, busy: false });
  const agent = r.view.mine.agent;
  assert.equal(agent.status, 'done');
  assert.equal(agent.goal, haru.resident.goal);
  assert.ok(agent.picks.length > 0 && agent.picks.every((p) => p.by === 'rule'));
  assert.ok(agent.run.outcomes.length > 0);
  assert.equal('letter' in agent, false);
  assert.deepEqual(r.view.mine.letters.resident, { kind: 'resident', pending: true, message: '주민 편지를 선생님이 확인하고 있어요.' });
  assert.deepEqual(r.view.mine.locks, { rev1: true, replied: false });
  await solver.act({ type: 'agent.start' }, 409);
  r = await solver.act({ type: 'agent.step' });
  assert.deepEqual(r.result, { done: true, busy: false });
  await solver.act({ type: 'version.save', which: 'rev1', items: [] }, 409);
  await solver.act({ type: 'judgment.save', which: 'resident', rev: 0, decision: 'accept', fields: JUDGE }, 409);

  let tv = (await teacher.get(`/api/classes/${id}/state?only=A`)).json;
  assert.deepEqual(Object.keys(tv.zones), ['A']);
  assert.equal(tv.zones.A.doc.letters.resident.status, 'pending');
  assert.equal(tv.zones.A.residentFrom, '교사가 확인한 대체 편지');
  r = await act({ type: 'resident.confirm', zone: 'A' });
  assert.ok(Array.isArray(r.result.warnings));

  s = await solver.state();
  assert.equal(s.mine.letters.resident.from, '교사가 확인한 대체 편지');
  assert.equal(s.mine.letters.resident.signature, '부지런한 하루 드림');
  assert.equal(s.mine.letters.resident.unread, true);
  assert.equal(s.mine.unread.letters, 1);

  r = await act({ type: 'mayor.send', zone: 'A', scene: '서쪽 길로 돌아가는 장면', focus: '정류장 입구' });
  s = await solver.state();
  assert.equal(s.mine.letters.mayor.from, '이장님 편지 · 선생님이 썼어요');
  assert.equal(s.mine.letters.mayor.signature, MAYOR_SIGN);
  assert.match(s.mine.letters.mayor.body, /서쪽 길로 돌아가는 장면을 확인했어요/);
  assert.equal(s.mine.unread.mayor, 1);

  // 두 편지를 판단하기 전에는 답장을 보낼 수 없다.
  await solver.act({ type: 'reply.send', message: '고마워요' }, 400);
  await solver.act({ type: 'judgment.save', which: 'resident', rev: 0, decision: 'maybe', fields: JUDGE }, 400);
  await solver.act({ type: 'judgment.save', which: 'resident', rev: 0, decision: 'partial', fields: { ...JUDGE, said: '아직 길이 멀어요' } });
  await solver.act({ type: 'judgment.save', which: 'resident', rev: 0, decision: 'accept', fields: JUDGE }, 409);
  await solver.act({ type: 'judgment.save', which: 'mayor', rev: 0, decision: 'accept', fields: JUDGE });
  r = await solver.act({ type: 'analysis.save', rev: 0, fields: { goal: '학교에 제때 가기', aiDid: '행동을 골랐어요', humanJudge: '어떤 길을 고칠지' } });
  assert.equal(r.view.mine.analysis.fields.goal, '학교에 제때 가기');
  await solver.act({ type: 'version.save', which: 'rev2', items: ['ramp-east', 'sign'] }, 409);
  r = await solver.act({ type: 'reply.send', message: '주민 편지는 일부 받아들이고, 정류장 입구를 다시 살펴볼게요.' });
  assert.deepEqual(r.view.mine.locks, { rev1: true, replied: true });
  assert.equal(r.view.mine.reply.message, '주민 편지는 일부 받아들이고, 정류장 입구를 다시 살펴볼게요.');
  await solver.act({ type: 'judgment.save', which: 'mayor', rev: 1, decision: 'reject', fields: JUDGE }, 409);
  await act({ type: 'agent.reset', zone: 'A' }, 409);

  r = await solver.act({ type: 'version.save', which: 'rev2', items: ['ramp-east', 'sign'] });
  assert.equal(r.view.mine.versions.rev2.cost, 16);
  await solver.act({ type: 'rev2sheet.save', rev: 0, fields: { why: '입구를 고쳐서 일찍 도착해요', remain: '비 오는 날' } });
  r = await solver.act({ type: 'version.finalize' });
  assert.deepEqual(r.view.mine.versions.final.items, ['ramp-east', 'sign']);

  // 이상한 편지 신고
  r = await solver.act({ type: 'report.add', letter: 'resident', reason: '말투가 이상해요' });
  const report = r.view.mine.reports[0];
  assert.equal(report.status, 'open');
  await solver.act({ type: 'report.add', letter: 'unknown' }, 400);
  await act({ type: 'report.resolve', zone: 'A', id: report.id, note: '교사 메모' });
  s = await solver.state();
  assert.equal(s.mine.reports[0].status, 'resolved');
  hidden(JSON.stringify(s.mine.reports), ['교사 메모']);

  // 6차시: 열린 과제를 열면 섬 전체가 하나의 도시로 보인다.
  await act({ type: 'class.openTask', open: true }, 409);
  await act({ type: 'class.lesson', lesson: 6 });
  await act({ type: 'class.openTask', open: true });
  s = await solver.state();
  assert.equal(s.class.openTask, true);
  assert.equal(s.overview.total, 100);
  assert.equal(s.overview.zones.length, 5);
  const a = s.overview.zones.find((z) => z.zone === 'A');
  assert.equal(a.name, haru.name);
  assert.equal(a.which, 'final');
  assert.equal(a.cost, 16);
  assert.equal(a.problem, '동쪽 길 입구가 계단이라 아침 버스를 놓친다.');
  assert.equal(a.firstLetter, FIRST_EDITED);
  assert.ok(a.compare.some((row) => row.changed));
  assert.equal(s.overview.zones.find((z) => z.zone === 'B').which, 'initial');

  const poll = await solver.get('/api/poll');
  assert.deepEqual(Object.keys(poll.json.revs.zones).sort(), ['A', 'B', 'C', 'D', 'E']);
  const tpoll = await teacher.get(`/api/classes/${id}/poll`);
  tv = (await teacher.get(`/api/classes/${id}/state`)).json;
  assert.deepEqual(tpoll.json.revs, tv.revs);
  assert.equal(poll.json.revs.zones.A, tv.revs.zones.A);

  // 기록 내려받기에는 입장 코드를 넣지 않는다.
  const exported = await teacher.get(`/api/classes/${id}/export`);
  assert.match(exported.headers.get('content-disposition'), /^attachment; filename="class-record-\d{4}-\d{2}-\d{2}\.json"$/);
  assert.equal(exported.json.zones.A.doc.reply.message, '주민 편지는 일부 받아들이고, 정류장 입구를 다시 살펴볼게요.');
  hidden(exported.text, ['"codes"', ...Object.values(codes)]);

  // 수업방을 지우면 모둠은 다시 입장해야 한다.
  assert.equal((await teacher.del(`/api/classes/${id}`)).status, 200);
  r = await solver.get('/api/state');
  assert.equal(r.status, 401);
  assert.equal(r.json.code, 'join');
  assert.equal(solver.jar.size, 0);
  assert.equal((await newClient().post('/api/join', { code: codes[2] })).status, 400);
});

test('AI 주민은 한 번에 한 요청만 움직이고, 점검을 통과한 편지는 바로 도착한다', async (t) => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  let started;
  const picking = new Promise((resolve) => {
    started = resolve;
  });
  const llm = fakeLlm(async (messages) => {
    if (!isAction(messages)) return PLAIN_LETTER;
    started();
    await gate;
    return actionReply(messages);
  });
  const ctx = await setup(t, { llm });
  const { solver, maker } = await toRev1(ctx, []);
  const m = (await maker.state()).making;
  assert.equal(m.ai.enabled, true);
  assert.equal(m.ai.left, 8);
  assert.equal(llm.calls.length, 0);

  await ctx.act({ type: 'class.lesson', lesson: 4 });
  const first = solver.post('/api/actions', { type: 'agent.start' });
  await picking;
  const second = await solver.act({ type: 'agent.step' });
  assert.deepEqual(second.result, { done: false, busy: true });
  assert.equal(second.view.mine.agent.busy, true);
  assert.equal(second.view.mine.agent.status, 'running');
  release();
  const done = await first;
  assert.equal(done.status, 200, JSON.stringify(done.json));
  assert.deepEqual(done.json.result, { done: true, busy: false });
  const mine = done.json.view.mine;
  assert.ok(mine.agent.picks.every((p) => p.by === 'ai'));
  assert.equal(mine.letters.resident.from, 'AI 주민 편지');
  assert.equal(mine.letters.resident.body, PLAIN_LETTER);

  // 교사가 고쳐 보내면 발신자 표시가 바뀐다.
  const r = await ctx.act({ type: 'resident.confirm', zone: 'A', body: `${PLAIN_LETTER} 다음 주에도 다녀 볼게요.` });
  assert.equal(r.view.zones.A.residentFrom, 'AI 주민 편지 (선생님이 고쳐 보냄)');
  assert.equal((await solver.state()).mine.letters.resident.from, 'AI 주민 편지 (선생님이 고쳐 보냄)');

  // 되돌리면 주민 판단과 과정 기록도 비운다.
  const back = await ctx.act({ type: 'agent.reset', zone: 'A' });
  assert.equal(back.view.zones.A.doc.agent, null);
  const s = await solver.state();
  assert.equal(s.mine.letters.resident, null);
  assert.deepEqual(s.mine.locks, { rev1: false, replied: false });
});

test('AI 첫 편지 초안은 정해진 횟수만 받는다', async (t) => {
  const llm = fakeLlm(() => PLAIN_LETTER);
  const ctx = await setup(t, { llm });
  const maker = await ctx.join(5);
  await maker.act({ type: 'studio.save', rev: 0, input: INPUT }, 409);
  await ctx.act({ type: 'class.lesson', lesson: 2 });
  let rev = 0;
  for (let i = 0; i < 8; i += 1) {
    const r = await maker.act({ type: 'studio.draft', rev, input: INPUT });
    rev = r.view.making.studio.rev;
    assert.equal(r.view.making.ai.left, 7 - i);
  }
  const r = await maker.act({ type: 'studio.draft', rev }, 409);
  assert.equal(r.code, 'locked');
  const drafts = (await maker.state()).making.studio.drafts;
  assert.equal(drafts.length, 8);
  // 지시문에는 마을 이름, 주제, 교사용 설정을 넣지 않는다.
  hidden(JSON.stringify(llm.calls), [haru.name, haru.theme, haru.teacher.setting]);
});

test('입장 코드를 새로 만들면 이전 코드와 쿠키는 쓸 수 없다', async (t) => {
  const { act, join, codes, client: newClient } = await setup(t);
  const group = await join(2);
  assert.equal((await group.get('/api/poll')).status, 200);
  const { view } = await act({ type: 'class.codes.reset' });
  assert.equal(view.class.codesGen, 2);
  assert.notDeepEqual(view.class.codes, codes);
  let r = await group.get('/api/poll');
  assert.equal(r.status, 401);
  assert.equal(r.json.code, 'join');
  r = await newClient().get('/api/state');
  assert.equal(r.status, 401);
  assert.equal((await newClient().post('/api/join', { code: codes[2] })).status, 400);
  const again = await join(2, ` ${view.class.codes[2].toLowerCase().replace(/(...)/, '$1-')} `);
  assert.equal((await again.state()).group, 2);
});

test('교사 열쇠가 없으면 교사 화면과 모둠 입장을 열지 않는다', async (t) => {
  const { client: newClient } = await start(t, { env: {} });
  const c = newClient();
  let r = await c.post('/api/teacher/login', { key: 'anything-long-enough' });
  assert.equal(r.status, 503);
  assert.equal(r.json.code, 'setup');
  r = await c.get('/api/classes');
  assert.equal(r.status, 503);
  r = await c.post('/api/join', { code: 'ABCDEF' });
  assert.equal(r.status, 503);
  r = await c.get('/api/health');
  assert.deepEqual(r.json, { ok: true, store: 'memory', llm: false, teacher: false });
  r = await c.get('/api/me');
  assert.equal(r.json.teacher, false);
  assert.equal(r.json.setup.teacherKey, false);
});

test('교사 로그인은 열쇠를 확인하고 너무 많은 시도를 막는다', async (t) => {
  const { client: newClient } = await start(t);
  const c = newClient();
  assert.equal((await c.get('/api/classes')).json.code, 'login');
  for (let i = 0; i < 20; i += 1) assert.equal((await c.post('/api/teacher/login', { key: 'wrong-key-123456' })).status, 401);
  assert.equal((await c.post('/api/teacher/login', { key: KEY })).status, 429);
  const other = newClient();
  const r = await other.post('/api/teacher/login', { key: KEY }, { 'x-forwarded-for': '10.0.0.9' });
  assert.equal(r.status, 200);
  assert.equal((await other.get('/api/me')).json.teacher, true);
  assert.equal((await other.get('/api/classes')).status, 200);
  await other.post('/api/teacher/logout');
  assert.equal((await other.get('/api/classes')).status, 401);
});

test('상태를 바꾸는 요청은 같은 사이트에서 보낸 JSON만 받는다', async (t) => {
  const { client: newClient } = await start(t);
  const c = newClient();
  let r = await c.post('/api/teacher/login', `{"key":"${KEY}"}`, { 'content-type': 'text/plain' });
  assert.equal(r.status, 415);
  r = await c.post('/api/teacher/login', { key: KEY }, { origin: 'https://evil.example' });
  assert.equal(r.status, 403);
  r = await c.post('/api/teacher/login', { key: KEY }, { origin: '', 'sec-fetch-site': 'cross-site' });
  assert.equal(r.status, 403);
  r = await c.post('/api/teacher/login', '{"key":', {});
  assert.equal(r.status, 400);
  r = await c.post('/api/join', { code: 'x'.repeat(70000) });
  assert.equal(r.status, 413);
  r = await c.get('/api/nothing-here');
  assert.equal(r.status, 404);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(c.jar.size, 0);
});

test('보안 헤더는 vercel.json과 같고, 화면 파일은 매번 새로 확인한다', async (t) => {
  const vercel = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  const all = vercel.headers.find((h) => h.source === '/(.*)').headers;
  assert.deepEqual(Object.fromEntries(all.map((h) => [h.key, h.value])), SECURITY_HEADERS);
  const { client: newClient } = await start(t);
  const r = await newClient().get('/core/sheets.js');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-cache');
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) assert.equal(r.headers.get(name), value);
  assert.equal(r.headers.get('x-powered-by'), null);
});

test('저장소가 연결되지 않으면 이유를 알려 준다', async (t) => {
  const env = { ...ENV, VERCEL: '1' };
  const { client: newClient } = await start(t, { env, store: createStore({ env }) });
  const c = newClient();
  const r = await c.post('/api/join', { code: 'ABCDEF' });
  assert.equal(r.status, 503);
  assert.equal(r.json.code, 'store');
  assert.match(r.json.error, /Upstash/);
});
