const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { once } = require('node:events');
const { createApp } = require('../server');
const { configuredModel } = require('../letters');
const { safeLetter } = require('../output');
const { privacyWarning } = require('../public/privacy');

async function setup(t, options = {}) {
  const directory = fs.mkdtempSync(path.join(tmpdir(), 'village-test-'));
  const server = createApp({ directory, ...options }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    fs.rmSync(directory, { recursive: true });
  });
  const url = `http://127.0.0.1:${server.address().port}`;
  async function post(route, data, expected = 200, headers = {}) {
    const res = await fetch(`${url}/api/${route}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(data)
    });
    const body = await res.json();
    assert.equal(res.status, expected, JSON.stringify(body));
    return body;
  }
  return { post, directory, url };
}

const first = { group: 1, plan: ['walk', 'shade'], revision: 0 };
const personal = ['010-0000-0000', 'test@example.org', '000101-3000000', '가상시 예시로 10-3', '예시동 12번지'];
const judgment = { group: 1, choice: '일부 수용(조정)', evidence: '시간대별 보행량', reason: '아침에 이동이 겹쳐요.' };

test('시연 함수는 모둠별 브라우저 기록을 검증하고 서버 파일은 쓰지 않음', async t => {
  const demoKey = require('node:crypto').randomBytes(32);
  const { post, directory, url } = await setup(t, { demoKey });
  const { storageId } = await (await fetch(`${url}/api/lesson`)).json();
  assert.ok(storageId);
  const submit = 'lesson?action=submit';
  await post(submit, { ...first, plan: ['walk', 'shuttle'] }, 400);
  const result = await post(submit, first);
  assert.ok(result.envelope);
  const restore = { group: 1, envelope: result.envelope };
  const other = await setup(t, { demoKey });
  assert.deepEqual((await other.post('lesson?action=group', restore)).rounds, result.rounds);
  await post('lesson?action=group', { ...restore, group: 2 }, 409);
  await post('lesson?action=teacher%2Fview', restore, 403);
  await post('lesson?action=judge', { ...restore, ...judgment, revision: 1, reason: personal[0],
    letterId: result.rounds[0].letters[0].id }, 400);
  assert.deepEqual(fs.readdirSync(directory), []);
});

test('검색어는 승인 목록에서만 골라 중복 없이 세~다섯 개, 입력은 저장·전송하지 않음', async t => {
  let requests = 0;
  const { post, directory } = await setup(t, { model: () => requests++ });
  for (const problem of [...personal, '010\n0000\n0000', '  ']) await post('keywords', { problem }, 400);
  for (const [problem, expected] of [
    ['밤길이 너무 어두워요', '가로등'], ['등굣길 86명 시장 차량과 겹쳐요', '보행량'],
    ['하천 개구리 서식 환경', '하천 생태'], ['https://example.org 20% 데이터셋 출처 요청', '접근성']
  ]) {
    const { keywords } = await post('keywords', { problem });
    assert.ok(keywords.includes(expected));
    assert.ok(keywords.length >= 3 && keywords.length <= 5 && new Set(keywords).size === keywords.length);
    assert.ok(keywords.every(term => require('../config/sdg.json').keywords.includes(term)));
    assert.doesNotMatch(keywords.join(), /https|데이터셋|출처|[\d%]/);
  }
  assert.deepEqual(fs.readdirSync(directory), []);
  assert.equal(requests, 0);
});

test('교사 인증·해설 분리, 이장님 편지는 지정 모둠에만 도착하고 판단 전에는 진행 불가', async t => {
  const notes = { saebom: { hiddenProblem: '비공개 예시 해설' } };
  const { post } = await setup(t, { teacherKey: 'fixture', notes });
  const auth = { Authorization: 'Bearer fixture' };
  const message = { group: 1, message: '아침 시장에서 어떤 소리가 들릴까요?' };
  await post('teacher/view', { group: 1 }, 403);
  await post('teacher/send', message, 403);
  let state = await post('submit', first);
  for (const letter of state.rounds[0].letters) {
    state = await post('judge', { ...judgment, letterId: letter.id, revision: state.revision });
  }
  const teacher = await post('teacher/send', message, 200, auth);
  assert.deepEqual(teacher.note, notes.saebom);
  assert.equal(teacher.rounds[0].letters[0].decision.reason, judgment.reason);
  await post('submit', { ...first, revision: state.revision }, 409);
  state = await post('group', { group: 1 });
  assert.doesNotMatch(JSON.stringify(state), /비공개 예시/);
  assert.equal((await post('group', { group: 2 })).rounds.length, 0);
  await post('submit', { ...first, revision: state.revision }, 400);
  const mayor = state.rounds[0].letters.at(-1);
  assert.equal(mayor.name, '이장님');
  state = await post('judge', { ...judgment, letterId: mayor.id, revision: state.revision });
  await post('submit', { ...first, revision: state.revision });
});

test('생성 중 이장님 편지가 도착하면 오래된 답장 저장을 거절', async t => {
  const began = Promise.withResolvers();
  const finish = Promise.withResolvers();
  const { post } = await setup(t, { teacherKey: 'fixture', model: () => {
    began.resolve();
    return finish.promise;
  } });
  const pending = post('submit', first, 409);
  await began.promise;
  await post('teacher/send', { group: 1, message: '이른 아침에는 길이 어떤가요?' }, 200,
    { Authorization: 'Bearer fixture' });
  finish.resolve('길을 걸을 때마다 큰 차를 만나면 가슴이 덜컥 내려앉아요.');
  await pending;
  assert.equal((await post('group', { group: 1 })).rounds[0].letters[0].name, '이장님');
});

test('위반 출력은 최초와 답장 모두 두 번까지 시도하고 예시로 교체', async t => {
  for (const fragment of ['９', 'https://example.org', '정태수', '추 천', '정답', '최적', '점수']) {
    assert.equal(safeLetter(`저는 아침에 차가 지날 때 불안해요. ${fragment}`), false);
  }
  let calls = 0;
  const { post } = await setup(t, { model: async () => {
    calls++;
    return '제 생각에 정답은 시장에 차가 들어오지 않는 것이에요.';
  } });
  let state = await post('submit', first);
  for (const l of state.rounds[0].letters) {
    state = await post('judge', { ...judgment, letterId: l.id, revision: state.revision });
  }
  state = await post('submit', { ...first, revision: state.revision });
  assert.equal(calls, 16);
  assert.ok(state.rounds.every(r => r.letters.every(l => l.example && safeLetter(l.body))));
});

test('신고 사유는 해당 모둠의 교사 기록에만 저장', async t => {
  const { post, directory } = await setup(t);
  const state = await post('submit', first);
  const report = { group: 1, revision: 1, letterId: state.rounds[0].letters[0].id };
  await post('report', { ...report, reason: '임의 입력' }, 400);
  const result = await post('report', { ...report, reason: state.reportReasons[0] });
  assert.ok(result.rounds[0].letters[0].reported);
  assert.ok(!result.reports);
  assert.equal(JSON.parse(fs.readFileSync(path.join(directory, '1.json'))).reports[0].letterId, report.letterId);
});

test('빈칸과 미판단을 차단하고 전후 선택, 판단, 지난 편지를 보존', async t => {
  const { post } = await setup(t);
  let state = await post('submit', first);
  const letters = state.rounds[0].letters;
  for (const reason of [' ', ...personal]) {
    await post('judge', { ...judgment, reason, letterId: letters[0].id, revision: 1 }, 400);
  }
  for (const letter of letters) {
    await post('submit', { ...first, revision: state.revision }, 400);
    state = await post('judge', { ...judgment, letterId: letter.id, revision: state.revision });
  }
  const next = await post('submit', { ...first, plan: ['unload','shade'], revision: state.revision });
  assert.deepEqual(next.rounds[0], state.rounds[0]);
  assert.match(next.rounds[1].letters[0].body, /조금 바꾸어.*바뀌었.*짐 내리는/);
  assert.match(next.rounds[1].letters[2].body, /그대로/);
});

test('예산 초과와 충돌을 거절하고 같은 모둠에만 네 통을 보존', async t => {
  const { post, url } = await setup(t);
  for (const plan of [[], ['walk', 'shuttle'], ['walk', 'unload'], ['light']]) {
    await post('submit', { ...first, plan }, 400);
  }
  const result = await post('submit', first);
  assert.equal(result.rounds[0].letters.length, 4);
  assert.match(result.rounds[0].letters[0].body, /차가 쉬면/);
  assert.deepEqual(await post('group', { group: 1 }), result);
  assert.deepEqual((await post('group', { group: 2 })).rounds, []);
  assert.doesNotMatch(JSON.stringify(result), /hiddenProblem|clues|discussionQuestion/);
  for (const file of ['config/private/teacher.json', 'data/1.json', '.env']) {
    assert.equal((await fetch(`${url}/${file}`)).status, 404);
  }
});

test('개인정보는 파일 작성과 모델 요청 전에 거부', async t => {
  let sent = 0;
  const { post, directory } = await setup(t, { model: () => sent++ });
  for (const text of personal) {
    assert.equal((await post('submit', { ...first, text }, 400)).error, privacyWarning);
  }
  assert.deepEqual(fs.readdirSync(directory), []);
  assert.equal(sent, 0);
});

test('무료 모델을 명시적으로 켠 경우에만 요청하고 끊기면 예시로 전환', async t => {
  const env = { LLM_URL: 'https://example.invalid/chat', LLM_MODEL: 'fake', LLM_API_KEY: 'test' };
  assert.equal(configuredModel(env), null);
  const requests = [];
  const model = configuredModel({ ...env, ENABLE_FREE_LLM: 'true' }, async (_url, options) => {
    requests.push(options.body);
    if (requests.length > 1) throw new Error('offline');
    return Response.json({ choices: [{ message: { content: '저는 아이와 골목을 걸을 때 차가 걱정돼요. 차가 쉬면 마음 놓고 걷고 싶어요.' } }] });
  });
  const { post } = await setup(t, { model });
  const { rounds } = await post('submit', first);
  assert.equal(rounds[0].letters.filter(l => l.example).length, 3);
  assert.doesNotMatch(requests.join(''), /hiddenProblem|discussionQuestion|"group"/);
});
