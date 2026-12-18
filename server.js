const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { configuredModel, createLetters } = require('./letters');
const { hasPrivateInfo, privacyWarning } = require('./public/privacy');
const { safeOutput } = require('./output');
const { seal, unseal } = require('./demo');
const sdg = require('./config/sdg.json');
const reportReasons = ['정답이나 추천 제시', '숫자 또는 출처 제시', '다른 주민 대변', '불편하거나 사실과 다른 표현', '기타'];

const villages = require('./config/villages.json').map(
  ({ id, name, dataNotice, situation, observations, unit, budget, options }) => ({
    id, name, dataNotice, situation, observations, unit, budget,
    options: options.map(({ id, site, name, cost }) => ({ id, site, name, cost }))
  })
);

function check(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status, userFacing: true });
}

function validatePlan(village, plan) {
  check(Array.isArray(plan) && plan.length, '고칠 항목을 선택해 주세요.');
  const selected = plan.map(id => village.options.find(o => o.id === id));
  check(selected.every(Boolean), '조건표에 없는 항목입니다.');
  check(new Set(selected.map(o => o.site)).size === plan.length, '장소마다 한 가지만 선택해 주세요.');
  check(selected.reduce((sum, o) => sum + o.cost, 0) <= village.budget, '예산을 넘었습니다.');
}

function text(value, limit = 500) {
  check(typeof value === 'string' && value.trim() && value.length <= limit,
    `빈칸 없이 ${limit}자 안으로 적어 주세요.`);
  return value.trim();
}

function checkRevision(state, revision) {
  check(revision === state.revision, '새 기록이 있습니다. 편지함을 확인한 뒤 다시 시도해 주세요.', 409);
}

function createApp({ directory = path.join(__dirname, 'data'), model = null, teacherKey, notes = {}, demoKey } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'");
    next();
  });
  app.use(express.static(path.join(__dirname, 'public')));
  const storageId = demoKey ? createHash('sha256').update(demoKey).digest('hex').slice(0, 16) : null;
  app.get('/api/lesson', (_req, res) => res.json({ storageId }));
  app.post('/api/lesson', (req, _res, next) => {
    const route = req.query.action;
    check(['group', 'keywords', 'judge', 'report', 'submit', 'teacher/view', 'teacher/send'].includes(route),
      '요청 경로를 확인해 주세요.');
    req.url = `/api/${route}`;
    next();
  });
  app.use(express.json({ limit: demoKey ? '1mb' : '48kb' }));
  app.use('/api', (req, _res, next) => {
    check(req.is('application/json') && req.body && !Array.isArray(req.body), '입력 형식을 확인해 주세요.');
    if (demoKey && req.body.envelope != null) {
      try {
        req.saved = unseal(demoKey, req.body.group, req.body.envelope);
      } catch {
        check(false, '이전 배포의 기록이거나 손상된 기록입니다. 이 사이트의 저장 데이터를 지운 뒤 다시 열어 주세요.', 409);
      }
      delete req.body.envelope;
    }
    check(!hasPrivateInfo(req.body), privacyWarning);
    next();
  });

  const file = group => path.join(directory, `${group}.json`);
  function read(req) {
    const { group } = req.body;
    check(Number.isInteger(group) && group >= 1 && group <= 99, '모둠 번호는 1~99 사이로 적어 주세요.');
    if (demoKey && req.saved) return req.saved;
    if (!demoKey && fs.existsSync(file(group))) return JSON.parse(fs.readFileSync(file(group), 'utf8'));
    return { group, villageId: villages[(group - 1) % villages.length].id, revision: 0, rounds: [] };
  }

  function save(state, res) {
    if (demoKey) {
      state.revision++;
      res.locals.envelope = seal(demoKey, state);
      return;
    }
    // 편지를 생성하는 동안 도착한 새 기록을 덮어쓰지 않는다.
    checkRevision(read(res.req), state.revision);
    state.revision++;
    const target = file(state.group);
    fs.writeFileSync(`${target}.tmp`, JSON.stringify(state, null, 2));
    fs.renameSync(`${target}.tmp`, target);
  }

  const villageFor = state => villages.find(v => v.id === state.villageId);
  app.use('/api/teacher', (req, _res, next) => {
    check(teacherKey && req.get('Authorization') === `Bearer ${teacherKey}`,
      '교사 열쇠를 확인해 주세요. 설정 후 서버를 다시 시작해야 합니다.', 403);
    next();
  });
  function teacherView(state) {
    const { name, options } = villageFor(state);
    return { ...state, name, options, note: notes[state.villageId] ?? null };
  }
  app.post('/api/teacher/view', (req, res) => res.json(teacherView(read(req))));
  app.post('/api/teacher/send', (req, res) => {
    const state = read(req);
    const body = text(req.body.message, 320);
    check(safeOutput(body), '숫자·출처·주민 이름·정답이나 추천 표현을 빼 주세요.');
    const note = notes[state.villageId];
    check(!note?.hiddenProblem || !body.includes(note.hiddenProblem), '교사용 해설은 편지로 보낼 수 없어요.');
    if (!state.rounds.length) state.rounds.push({ plan: [], letters: [] });
    const current = state.rounds.at(-1);
    current.letters.push({
      id: `mayor.${state.revision + 1}`, sender: 'mayor', name: '이장님', role: '마을 소식', body
    });
    save(state, res);
    res.json({ ...teacherView(state), envelope: res.locals.envelope });
  });
  const student = ({ group, revision, rounds, villageId }) => ({
    group, revision, rounds, village: villageFor({ villageId }), goal: sdg.goal, number: sdg.number, reportReasons
  });
  app.post('/api/group', (req, res) => res.json(student(read(req))));
  app.post('/api/keywords', (req, res) => {
    const problem = text(req.body.problem, 160).replace(/\s/g, '');
    const topics = (sdg.topics || []).filter(topic => topic.matches.some(word => problem.includes(word)));
    const terms = topics.length ? topics.flatMap(topic => topic.terms) : sdg.keywords;
    const allowed = terms.filter(term => sdg.keywords.includes(term) && safeOutput(term) &&
      /^[가-힣 ]{2,20}$/.test(term) && !/현황|전국|기관|포털|자료|목록|데이터|정보원/.test(term));
    const keywords = [...new Set(allowed)].slice(0, 5);
    check(keywords.length >= 3, '선생님께 검색어 설정 확인을 요청해 주세요.', 500);
    res.json({ keywords });
  });
  app.post('/api/report', (req, res) => {
    const { revision, letterId, reason } = req.body;
    const state = read(req);
    checkRevision(state, revision);
    const letter = state.rounds.flatMap(r => r.letters).find(l => l.id === letterId);
    check(letter && reportReasons.includes(reason), '편지와 신고 사유를 골라 주세요.');
    check(!letter.reported, '이미 접수한 편지입니다.');
    letter.reported = true;
    (state.reports ??= []).push({ letterId, reason, name: letter.name, body: letter.body });
    save(state, res);
    res.json({ ...student(state), envelope: res.locals.envelope });
  });
  app.post('/api/judge', (req, res) => {
    const { revision, letterId, choice, evidence, reason } = req.body;
    const state = read(req);
    checkRevision(state, revision);
    const letter = state.rounds.at(-1)?.letters.find(l => l.id === letterId);
    check(letter, '현재 편지함에서 편지를 골라 주세요.');
    check(['수용', '일부 수용(조정)', '거부'].includes(choice), '판단을 골라 주세요.');
    letter.decision = { choice, evidence: text(evidence), reason: text(reason) };
    save(state, res);
    res.json({ ...student(state), envelope: res.locals.envelope });
  });
  app.post('/api/submit', async (req, res) => {
    const { plan, revision } = req.body;
    const state = read(req);
    checkRevision(state, revision);
    const previous = state.rounds.at(-1);
    check(!previous || previous.letters.every(l => l.decision?.choice &&
      l.decision.evidence.trim() && l.decision.reason.trim()), '모든 편지의 판단과 근거, 이유를 저장해 주세요.');
    const village = villageFor(state);
    validatePlan(village, plan);
    const letters = await createLetters(village, plan, model, state.rounds.length + 1, previous);
    state.rounds.push({ plan, letters });
    save(state, res);
    res.json({ ...student(state), envelope: res.locals.envelope });
  });

  app.use((_req, res) => res.status(404).end());
  app.use((err, _req, res, _next) => {
    const error = err.userFacing ? err.message :
      err.status ? '입력 형식이나 길이를 확인해 주세요.' : '처리에 실패했습니다. 선생님께 알려 주세요.';
    res.status(err.status || 500).json({ error });
  });
  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const file = path.join(__dirname, 'config', 'private', 'teacher.json');
  const notes = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  createApp({ model: configuredModel(process.env), teacherKey: process.env.TEACHER_KEY, notes })
    .listen(port, '127.0.0.1', () =>
    console.log(`마을 우체국 http://127.0.0.1:${port}`));
}
module.exports = { createApp };
