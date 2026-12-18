import test from 'node:test';
import assert from 'node:assert/strict';
import { getVillage } from '../lib/villages.js';
import { simulate, replayChooser, letterFacts, conditions } from '../public/core/engine.js';
import { checkLetter } from '../public/core/checks.js';
import { llmSettings, createLlm, LlmError } from '../lib/ai/llm.js';
import { draftFirstLetter, advanceAgent, newAgentState, exampleLetter, residentLetterCheck } from '../lib/ai/agent.js';
import { firstLetterMessages, residentLetterMessages, parseAction } from '../lib/ai/prompts.js';

const ON = { ENABLE_FREE_LLM: 'true', LLM_URL: 'https://llm.example/v1/chat/completions', LLM_MODEL: 'free-model', LLM_API_KEY: 'k-123' };

function fakeLlm(reply, budgetMs = 60000) {
  const calls = [];
  return {
    enabled: true,
    reason: null,
    model: 'fake',
    timeoutMs: 15000,
    budgetMs,
    calls,
    async chat(messages, opts) {
      calls.push({ messages, opts });
      const out = await reply(messages, calls.length);
      if (out instanceof Error) throw out;
      return out;
    },
  };
}

const OFF = {
  enabled: false,
  reason: 'off',
  budgetMs: 40000,
  async chat() {
    throw new Error('꺼져 있을 때는 부르지 않아야 해요');
  },
};

const haru = getVillage('haru');
const haruInput = {
  resident: haru.resident,
  conditions: conditions(haru, []).slice(0, 4),
  scenes: ['8시 50분 · 집에서 출발했어요', '9시 7분 · 서쪽 길 850 m를 17분 동안 지나 정류장에 도착했어요'],
  situation: '친구가 정류장에서 기다려 줘요',
  problem: '하루가 아침 버스를 타기 어렵다',
};

const GOOD_FIRST = '3모둠 친구들에게\n아침 8시 50분에 집에서 나왔어요. 서쪽 길로 돌아서 가느라 9시 7분에 정류장에 도착했어요. 친구가 정류장에서 저를 기다려 줘요. 제가 아침마다 버스를 탈 수 있게 도와주실 수 있을까요?\n부지런한 하루 드림';

test('AI 연결은 켜고 주소·모델·키가 모두 있어야 쓴다', () => {
  assert.equal(llmSettings({}).enabled, false);
  assert.equal(llmSettings({ ...ON, ENABLE_FREE_LLM: 'false' }).reason, 'off');
  assert.equal(llmSettings({ ...ON, LLM_API_KEY: '' }).reason, 'missing');
  assert.equal(llmSettings({ ...ON, LLM_URL: 'http://llm.example/v1' }).reason, 'https');
  assert.equal(llmSettings({ ...ON, LLM_URL: 'https://a:b@llm.example/v1' }).reason, 'url');
  const s = llmSettings(ON);
  assert.equal(s.enabled, true);
  assert.equal(s.timeoutMs, 15000);
});

test('Chat Completions 요청을 보내고 생각 과정은 걷어 낸다', async () => {
  let seen;
  const llm = createLlm({
    env: ON,
    fetchImpl: async (url, init) => {
      seen = { url, init, body: JSON.parse(init.body) };
      return new Response(JSON.stringify({ choices: [{ message: { content: '<think>속으로 생각</think> 편지예요.' } }] }), { status: 200 });
    },
  });
  assert.equal(await llm.chat([{ role: 'user', content: '안녕' }]), '편지예요.');
  assert.equal(seen.url, ON.LLM_URL);
  assert.equal(seen.init.redirect, 'error');
  assert.equal(seen.init.headers.authorization, 'Bearer k-123');
  assert.equal(seen.body.model, 'free-model');
  assert.equal(seen.body.stream, false);
});

test('키가 틀리면 다시 보내지 않고, 시간이 지나면 timeout으로 알린다', async () => {
  const denied = createLlm({ env: ON, fetchImpl: async () => new Response('no', { status: 401 }) });
  await assert.rejects(denied.chat([]), (err) => err instanceof LlmError && err.code === 'http-401' && err.permanent);
  const busy = createLlm({ env: ON, fetchImpl: async () => new Response('busy', { status: 429 }) });
  await assert.rejects(busy.chat([]), (err) => err.code === 'http-429' && !err.permanent);
  const slow = createLlm({
    env: ON,
    fetchImpl: async () => {
      throw new DOMException('늦음', 'TimeoutError');
    },
  });
  await assert.rejects(slow.chat([]), (err) => err.code === 'timeout');
  await assert.rejects(createLlm({ env: {} }).chat([]), (err) => err.code === 'off');
});

test('첫 편지 지시문에는 마을 이름, 주제, 교사용 설정을 넣지 않는다', () => {
  const text = JSON.stringify(firstLetterMessages(haruInput));
  assert.ok(text.includes('문제 이름, 원인 분석, 해결책은 쓰지 마'));
  for (const word of [haru.name, haru.theme, haru.teacher.setting, haru.teacher.exampleLetter, '모둠']) {
    assert.ok(!text.includes(word), word);
  }
});

test('AI 연결이 꺼져 있으면 첫 편지는 교사용 예시 편지로 시작한다', async () => {
  const r = await draftFirstLetter({ llm: OFF, v: haru, input: haruInput });
  assert.equal(r.source, 'example');
  assert.equal(r.body, exampleLetter(haru));
  assert.ok(r.body.endsWith(haru.teacher.helpSentence));
  assert.equal(r.error, 'off');
});

test('AI 첫 편지는 인사말과 서명을 걷어 내고 점검을 통과하면 쓴다', async () => {
  const llm = fakeLlm(() => GOOD_FIRST);
  const r = await draftFirstLetter({ llm, v: haru, input: haruInput });
  assert.equal(r.source, 'ai');
  assert.equal(llm.calls.length, 1);
  assert.ok(r.body.startsWith('아침 8시 50분에'));
  assert.ok(!r.body.includes('드림'));
});

test('점검을 통과하지 못한 첫 편지는 고칠 점을 알려 주고 다시 쓰게 한다', async () => {
  const llm = fakeLlm((messages, n) => (n === 1 ? '교통이 불편해서 9시 30분 버스를 놓쳤어요. 정류장에 의자를 놓아 주세요. 도와주세요.' : GOOD_FIRST));
  const r = await draftFirstLetter({ llm, v: haru, input: haruInput });
  assert.equal(r.source, 'ai');
  assert.equal(llm.calls.length, 2);
  const feedback = llm.calls[1].messages.at(-1).content;
  assert.match(feedback, /교통/);
  assert.match(feedback, /30/);
  assert.match(feedback, /의자/);
});

test('세 번 모두 통과하지 못하면 예시 초안을 준다', async () => {
  const llm = fakeLlm(() => '나는 교통 때문에 힘들어.');
  const r = await draftFirstLetter({ llm, v: haru, input: haruInput });
  assert.equal(llm.calls.length, 3);
  assert.equal(r.source, 'example');
  assert.equal(r.error, 'check');
});

test('키가 틀리면 한 번만 부르고 예시 초안을 준다', async () => {
  const llm = fakeLlm(() => new LlmError('http-401'));
  const r = await draftFirstLetter({ llm, v: haru, input: haruInput });
  assert.equal(llm.calls.length, 1);
  assert.equal(r.source, 'example');
  assert.equal(r.error, 'http-401');
});

test('개인정보가 든 초안은 저장하지 않고 고칠 점만 다시 보낸다', async () => {
  const llm = fakeLlm((messages, n) => (n === 1 ? '제 번호는 010-1234-5678이에요. 버스를 놓쳤어요. 도와주세요.' : GOOD_FIRST));
  const r = await draftFirstLetter({ llm, v: haru, input: haruInput });
  assert.equal(r.source, 'ai');
  const second = llm.calls[1].messages;
  assert.ok(!JSON.stringify(second).includes('010-1234-5678'));
});

test('행동 답에서 고를 수 있는 행동만 받는다', () => {
  const decision = {
    options: [
      { id: 'east', label: '동쪽 길로 가기', feasible: false },
      { id: 'west', label: '서쪽 길로 가기', feasible: true },
    ],
  };
  assert.deepEqual(parseAction('```json\n{"action":"west","why":"갈 수 있는 길이에요."}\n```', decision), { chosen: 'west', why: '갈 수 있는 길이에요.' });
  assert.equal(parseAction('{"action":"east","why":"빨라요."}', decision), null);
  assert.equal(parseAction('서쪽으로 갈래요', decision), null);
  assert.equal(parseAction('{"action":"서쪽 길로 가기"}', decision).chosen, 'west');
});

function firstFeasible(messages) {
  const user = messages.find((m) => m.role === 'user').content;
  return user.split('[고를 수 있는 행동]')[1]?.match(/"([^"]+)"/)?.[1];
}

const PLAIN_LETTER = '오늘도 평소처럼 하루를 보냈어요. 바뀐 마을을 직접 다녀 보았어요. 아직 마음이 조금 급할 때가 있어요.';

function residentFake({ action = (m) => `{"action":"${firstFeasible(m)}","why":"목표를 생각해서 이 행동을 골랐어요."}`, letter = () => PLAIN_LETTER } = {}) {
  return (messages, n) => (messages[0].content.includes('답은 JSON') ? action(messages, n) : letter(messages, n));
}

test('AI 연결이 꺼져 있으면 목표 규칙으로 움직이고 실행 기록으로 쓴 대체 편지를 준다', async () => {
  const v = getVillage('bora');
  const items = ['footbridge'];
  const base = simulate(v, []);
  const { state, done } = await advanceAgent({ llm: OFF, v, base, state: newAgentState(items) });
  assert.equal(done, true);
  assert.equal(state.status, 'done');
  assert.ok(state.picks.length >= 5);
  assert.ok(state.picks.every((p) => p.by === 'rule' && p.note === ''));
  assert.deepEqual(state.run.outcomes, simulate(v, items).outcomes);
  assert.equal(state.letter.source, 'fallback');
  assert.equal(state.letter.body, letterFacts(v, state.run, base).join(' '));
});

test('AI 주민은 결정 지점마다 행동을 고르고, 점검을 통과한 편지를 쓴다', async () => {
  const v = getVillage('bora');
  const items = ['footbridge'];
  const base = simulate(v, []);
  const llm = fakeLlm(residentFake());
  const saved = [];
  const { state, done } = await advanceAgent({ llm, v, base, state: newAgentState(items), save: async (s) => saved.push(s) });
  assert.equal(done, true);
  assert.ok(state.picks.every((p) => p.by === 'ai'));
  assert.equal(state.letter.source, 'ai');
  assert.equal(state.letter.body, PLAIN_LETTER);
  assert.equal(llm.calls.length, state.picks.length + 1);
  // 진행 중에는 행동을 고를 때마다 저장하고, 끝난 상태는 부른 쪽이 저장한다.
  assert.equal(saved.length, state.picks.length);
  // 저장한 선택으로 다시 실행하면 같은 결과
  assert.deepEqual(simulate(v, items, replayChooser(state.run.trace)).outcomes, state.run.outcomes);
  // 주민 편지 지시문에는 마을 이름, 주제, 모둠 번호가 없다
  const text = JSON.stringify(llm.calls.map((c) => c.messages));
  for (const word of [v.name, v.theme, v.teacher.setting, '모둠']) assert.ok(!text.includes(word), word);
});

test('고를 수 없는 행동을 답하면 그 지점은 목표 규칙으로 고른다', async () => {
  const v = getVillage('haru');
  const base = simulate(v, []);
  const llm = fakeLlm(residentFake({ action: () => '{"action":"east","why":"빨라요."}' }));
  const { state } = await advanceAgent({ llm, v, base, state: newAgentState([]) });
  assert.equal(state.picks[0].by, 'rule');
  assert.equal(state.picks[0].chosen, 'west');
  assert.match(state.picks[0].note, /목표 규칙/);
  assert.equal(state.letter.source, 'ai');
});

test('이유가 점검을 통과하지 못하면 행동만 싣는다', async () => {
  const v = getVillage('haru');
  const base = simulate(v, []);
  const llm = fakeLlm(residentFake({ action: () => '{"action":"west","why":"정류장에 의자를 놓아 주세요."}' }));
  const { state } = await advanceAgent({ llm, v, base, state: newAgentState([]) });
  assert.equal(state.picks[0].by, 'ai');
  assert.equal(state.picks[0].why, '');
  assert.match(state.picks[0].note, /이유/);
});

test('주민 편지가 기록과 맞지 않으면 두 번 다시 쓰게 하고, 그래도 안 되면 대체 편지를 준다', async () => {
  const v = getVillage('haru');
  const items = ['bench'];
  const base = simulate(v, []);
  const llm = fakeLlm(residentFake({ letter: () => '오늘은 9시 45분에 도착했어요. 버스를 놓쳤어요. 정말 속상했어요.' }));
  const { state } = await advanceAgent({ llm, v, base, state: newAgentState(items) });
  assert.equal(state.tries, 3);
  assert.equal(state.letter.source, 'fallback');
  assert.deepEqual(checkLetter(state.letter.body, residentLetterCheck(v, state.run, base)), []);
  const lastPrompt = llm.calls.at(-1).messages.at(-1).content;
  assert.match(lastPrompt, /45/);
});

test('연결이 끊기면 남은 행동은 규칙으로 고르고 대체 편지를 준다', async () => {
  const v = getVillage('sunja');
  const base = simulate(v, []);
  const llm = fakeLlm(() => new LlmError('http-403'));
  const { state, done } = await advanceAgent({ llm, v, base, state: newAgentState(['store-day']) });
  assert.equal(done, true);
  assert.equal(llm.calls.length, 1);
  assert.equal(state.stopAI, true);
  assert.ok(state.picks.every((p) => p.by === 'rule'));
  assert.equal(state.letter.source, 'fallback');
  assert.deepEqual(state.run.outcomes, simulate(v, ['store-day']).outcomes);
});

test('주어진 시간이 끝나면 멈췄다가 다음 요청에서 이어 간다', async (t) => {
  let now = 1_000_000;
  t.mock.method(Date, 'now', () => now);
  const v = getVillage('boksun');
  const items = ['shelter'];
  const base = simulate(v, []);
  const llm = fakeLlm(residentFake(), 25000);
  llm.chat = (orig => async (...args) => {
    now += 10000;
    return orig(...args);
  })(llm.chat);
  const first = await advanceAgent({ llm, v, base, state: newAgentState(items), deadline: now + 25000 });
  // 한 번 부를 때마다 10초씩 지나므로, 25초 안에는 남은 시간이 4초 이상일 때 세 번 부른다.
  assert.equal(first.done, false);
  assert.equal(first.state.picks.length, 3);
  let state = first.state;
  let rounds = 0;
  while (state.status !== 'done' && rounds < 10) {
    rounds += 1;
    ({ state } = await advanceAgent({ llm, v, base, state, deadline: now + 25000 }));
  }
  assert.equal(state.status, 'done');
  assert.ok(state.picks.every((p) => p.by === 'ai'));
  assert.equal(state.letter.source, 'ai');
  assert.deepEqual(simulate(v, items, replayChooser(state.run.trace)).outcomes, state.run.outcomes);
});

test('주민 편지 지시문은 최종본 16쪽 지시를 따르고 실행 기록을 담는다', () => {
  const v = getVillage('haru');
  const run = simulate(v, ['ramp-east', 'bench']);
  const base = simulate(v, []);
  const [system, user] = residentLetterMessages({ resident: v.resident, conditions: conditions(v, run.items), base, run });
  assert.match(system.content, /기록에 없는 사실을 보태거나 해결책에 점수를 매기지 마/);
  assert.match(user.content, /동쪽 길로 가기/);
  assert.match(user.content, /처음 마을에서 겪은 일/);
  assert.match(user.content, /명자/);
});
