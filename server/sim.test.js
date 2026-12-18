// `npm test` — 시뮬레이터 계산과 안전장치가 수업안의 예시와 맞는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate, chosenOption, validateVillage, fmtTimeK } from '../public/js/sim.js';
import { seedVillages } from './seed.js';
import { checkText, allowedFromRuns, answerPhrases, findPrivacy } from './guard.js';
import { fallbackComplaint } from './agent.js';
import { detectProvider, resolveConfig, PROVIDERS, RETIRED_GITHUB } from './ai.js';

const V = seedVillages();
const pick = (run, id) => chosenOption(run.residents.find((r) => r.id === id));

test('나루마을: 수업안 「주민과 교사의 피드백 사례」의 숫자와 같다', () => {
  const a = V.A;
  const init = simulate(a, []);
  assert.equal(pick(init, 'haru').id, 'west');
  assert.equal(pick(init, 'haru').minutes, 17);
  assert.equal(fmtTimeK(pick(init, 'haru').arrive), '9시 7분');
  assert.equal(pick(init, 'haru').late, 7);
  assert.equal(pick(init, 'myeongja').id, 'stand');
  assert.equal(pick(init, 'myeongja').spare, 4);

  const first = simulate(a, ['p_seat']);
  assert.equal(first.cost, 6);
  assert.equal(pick(first, 'myeongja').id, 'sit');
  assert.equal(pick(first, 'haru').onTime, false);

  const fin = simulate(a, ['p_seat', 'p_ramp']);
  assert.equal(fin.cost, 20);
  assert.equal(pick(fin, 'haru').id, 'east');
  assert.equal(pick(fin, 'haru').minutes, 5);
  assert.equal(fmtTimeK(pick(fin, 'haru').arrive), '8시 55분');
  assert.equal(pick(fin, 'myeongja').id, 'sit');
});

test('예시 마을 다섯 곳 모두 빠진 것이 없다', () => {
  for (const v of Object.values(V)) assert.deepEqual(validateVillage(v), [], v.name);
});

test('AI 주민이 고른 행동은 가능한 목록 안에서만 받아들인다', () => {
  const run = simulate(V.A, [], { haru: { actionId: 'east', by: 'ai' } });
  assert.equal(pick(run, 'haru').id, 'west'); // 동쪽은 지금 할 수 없으므로 규칙으로 되돌린다
  assert.equal(run.residents[0].by, 'rule');
});

test('수업안의 예시 첫 편지는 검사를 통과한다', () => {
  for (const v of Object.values(V)) {
    const allowed = allowedFromRuns(v, [simulate(v, [])]);
    assert.deepEqual(checkText(v.firstLetter.text, { kind: 'first', allowed, banned: answerPhrases(v), maxSentences: 6 }), [], v.name);
  }
});

test('기록에 없는 숫자, 문제 이름, 해결책 요구, 점수를 잡아낸다', () => {
  const v = V.A;
  const allowed = allowedFromRuns(v, [simulate(v, []), simulate(v, ['p_seat'])]);
  const types = (text, kind) => checkText(text, { kind, allowed, banned: answerPhrases(v) }).map((x) => x.type);
  assert.ok(types('돌아가느라 25분이 걸렸어요.', 'complaint').includes('number'));
  assert.ok(types('교통 문제가 심각해요.', 'first').includes('topic'));
  assert.ok(types('경사로를 만들어 주세요.', 'complaint').includes('solution'));
  assert.ok(types('이번 의자는 별점 5점이에요.', 'complaint').includes('score'));
  assert.ok(types('저는 AI라서 잘 모르겠어요.', 'complaint').includes('role'));
  assert.deepEqual(types('오늘은 정류장에 의자가 있었어요. 버스가 올 때까지 4분 동안 앉아서 쉴 수 있었어요.', 'complaint'), []);
});

test('개인정보처럼 보이는 입력은 걸러내고, 마을 조건은 걸러내지 않는다', () => {
  assert.equal(findPrivacy('연락처는 010-1234-5678').length, 1);
  assert.equal(findPrivacy('도토리로 12길 34에 살아요').length, 1);
  assert.equal(findPrivacy('101동 202호').length, 1);
  // 거리나 시간을 말하는 문장을 주소로 잘못 보지 않는다
  for (const ok of ['동쪽 입구로 250m를 이동했어요.', '서쪽 길로 850m를 돌아 17분이 걸렸어요.', '큰 다리로 2,400m를 걸었어요.', '보행교로 600m, 10분 걸렸어요.']) assert.deepEqual(findPrivacy(ok), [], ok);
  assert.equal(findPrivacy('세종대로 110에 살아요').length, 1);
  for (const v of Object.values(V)) {
    const texts = [...v.conditions.flatMap((c) => [c.name, c.value, ...c.options]), ...v.residents.flatMap((r) => [r.profile, r.goal])];
    for (const t of texts) assert.deepEqual(findPrivacy(t), [], t);
  }
});

test('대체 편지는 실행 기록에 있는 사실만 옮겨 적는다', () => {
  const v = V.A;
  const before = simulate(v, []);
  const after = simulate(v, ['p_seat']);
  const parts = fallbackComplaint(before, after);
  const allowed = allowedFromRuns(v, [before, after]);
  for (const p of parts) {
    assert.deepEqual(checkText(p.changed, { kind: 'complaint', allowed, maxSentences: 5 }), [], p.changed);
    if (p.still) assert.deepEqual(checkText(p.still, { kind: 'complaint', allowed, maxSentences: 3 }), [], p.still);
  }
  assert.match(parts[0].changed, /9시 7분/);
  assert.match(parts[1].changed, /4분/);
});

test('키 모양으로 AI 종류를 고르고, 종료된 GitHub Models는 이유를 알려 준다', () => {
  assert.equal(detectProvider('sk-ant-api03-xxxx'), 'anthropic');
  assert.equal(detectProvider('sk-or-v1-xxxx'), 'openrouter');
  assert.equal(detectProvider('gsk_xxxx'), 'groq');
  assert.equal(detectProvider('AIzaSyxxxx'), 'gemini');
  assert.equal(detectProvider('sk-proj-xxxx'), 'openai');
  assert.equal(detectProvider('모양을-모르는-키'), null);
  assert.ok(!PROVIDERS.github);

  const keep = { ...process.env };
  for (const k of ['AI_PROVIDER', 'AI_API_KEY', 'AI_MODEL', 'AI_BASE_URL', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GROQ_API_KEY', 'OPENROUTER_API_KEY', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY']) delete process.env[k];
  try {
    assert.equal(resolveConfig({}).ready, false);
    const gh = resolveConfig({ ai: { provider: 'auto', apiKey: 'github_pat_xxxx' } });
    assert.equal(gh.ready, false);
    assert.equal(gh.reason, RETIRED_GITHUB);
    const unknown = resolveConfig({ ai: { provider: 'auto', apiKey: '모양을-모르는-키' } });
    assert.equal(unknown.ready, false);
    assert.match(unknown.reason, /직접 골라/);
    const gem = resolveConfig({ ai: { provider: 'gemini', apiKey: '모양을-모르는-키' } });
    assert.equal(gem.ready, true);
    assert.equal(gem.kind, 'gemini');
    assert.equal(gem.model, 'gemini-3.5-flash-lite');
    assert.equal(gem.baseUrl, 'https://generativelanguage.googleapis.com/v1beta');
    // 다른 종류를 골랐을 때 예전에 저장한 주소가 섞여 들어가지 않는다
    const groq = resolveConfig({ ai: { provider: 'auto', apiKey: 'gsk_xxxx', baseUrl: 'http://127.0.0.1:1/v1' } });
    assert.equal(groq.baseUrl, 'https://api.groq.com/openai/v1');
    assert.equal(groq.model, 'openai/gpt-oss-120b');
    // 교사 화면이 '자동'이면 .env의 AI_PROVIDER를 따른다
    process.env.AI_PROVIDER = 'gemini';
    assert.equal(resolveConfig({ ai: { provider: 'auto', apiKey: '모양을-모르는-키' } }).provider, 'gemini');
    delete process.env.AI_PROVIDER;
    const custom = resolveConfig({ ai: { provider: 'custom', apiKey: 'k' } });
    assert.equal(custom.ready, false);
    const custom2 = resolveConfig({ ai: { provider: 'custom', apiKey: 'k', baseUrl: 'http://127.0.0.1:1/v1/', model: 'm' } });
    assert.equal(custom2.ready, true);
    assert.equal(custom2.baseUrl, 'http://127.0.0.1:1/v1');
  } finally {
    Object.assign(process.env, keep);
  }
});
