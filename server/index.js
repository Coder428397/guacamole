// 도토리에서 온 편지 — 수업용 서버
// 교사 노트북에서 `npm start`로 띄우면 같은 와이파이의 학생 기기가 접속해 함께 쓴다.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, HOSTED, getDb, saveDb, resetDb, getSecrets, saveSecrets, logAi } from './store.js';
import {
  simulate, conditionState, fmtCondValue, validateVillage, solveStep, parseTime, TOPICS, ZONES, PROPS, PLACES,
} from '../public/js/sim.js';
import { blankVillage, emptySolve } from './seed.js';
import { draftFirstLetter, residentsVisit, cityLetter, mergeCity, GuardError } from './agent.js';
import { resolveConfig, callModel, listModels, maskKey, AiError, PROVIDERS, RETIRED_GITHUB } from './ai.js';
import { PING } from './prompts.js';
import { SYNC, syncStatus, refresh, synced, scopeOf } from './remote.js';
import { scanPrivacy, privacyMessage, checkText, allowedFromRuns, answerPhrases } from './guard.js';

try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* .env가 없어도 된다 */ }

const PORT = Number(process.env.PORT) || 3000;
const teacherPin = () => String(process.env.TEACHER_PIN || '0000');

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = (message, status = 400) => new HttpError(status, message);

// ───────────────────────── 작은 도구들 ─────────────────────────

const clean = (v, max = 400) => String(v ?? '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, max);
const uid = (p) => p + Math.random().toString(36).slice(2, 8);
/** 받침에 따라 '을/를'을 붙인다 (한글로 끝나지 않으면 '을(를)') */
const withObj = (word) => {
  const w = String(word || '').trim();
  const code = w.charCodeAt(w.length - 1);
  if (!(code >= 0xac00 && code <= 0xd7a3)) return w + '을(를)';
  return w + ((code - 0xac00) % 28 ? '을' : '를');
};
const safeId = (v) => (typeof v === 'string' && /^[\w-]{1,24}$/.test(v) ? v : '');
const toInt = (v, lo, hi, fallback) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};
const timeOrEmpty = (v) => {
  const t = parseTime(v);
  if (t == null) return '';
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};
const numOrUndef = (v, lo, hi) => {
  if (v === '' || v == null) return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n >= lo && n <= hi ? n : undefined;
};

function getVillage(zone) {
  const v = getDb().villages[String(zone || '').toUpperCase()];
  if (!v) throw bad('없는 마을이에요.', 404);
  return v;
}

function relation(v, ctx) {
  if (ctx.teacher) return 'teacher';
  if (v.makerGroup === ctx.group) return 'maker';
  if (v.solverGroup === ctx.group) return 'solver';
  return 'other';
}

// ───────────────────────── 학생에게 보여 줄 모양으로 다듬기 ─────────────────────────

/** 학생 화면에는 '목표를 이뤘는가' 같은 판정을 싣지 않는다. 사실(행동·거리·시간)만 보여 준다. */
function studentRun(run, { goals = false } = {}) {
  if (!run) return null;
  return {
    ...run,
    residents: run.residents.map((r) => ({
      id: r.id, name: r.name, profile: r.profile, deadlineLabel: r.deadlineLabel, timeWord: r.timeWord,
      goal: goals ? r.goal : undefined,
      chosenId: r.chosenId, by: r.by, reason: r.reason, lookedAt: r.lookedAt,
      options: r.options.map(({ achieves, goalMet, say, ...o }) => o),
    })),
  };
}

function studentVersion(ver) {
  return ver ? { ...ver, run: studentRun(ver.run) } : null;
}

function studentComplaint(c) {
  if (!c) return null;
  if (c.source === 'fallback' && !c.verified) return { pending: true, at: c.at };
  return { parts: c.parts, source: c.source, verified: c.verified, at: c.at, check: c.check ? { ok: c.check.ok, tries: c.check.tries } : null };
}

function badges(v) {
  const s = v.solve;
  if (v.status !== 'approved') return { resident: 0, city: 0 };
  let resident = 0;
  if (!s.letterRead) resident += 1;
  if (s.complaint && !(s.complaint.source === 'fallback' && !s.complaint.verified) && !s.judgments.complaint) resident += 1;
  const city = s.cityLetter && !s.judgments.city ? 1 : 0;
  return { resident, city };
}

/** 교사가 이 마을에서 지금 해야 하는 일 (없으면 '') */
function teacherTodo(v) {
  const s = v.solve;
  if (v.status === 'submitted') return 'review';
  if (v.status !== 'approved') return '';
  if (s.problem.status === 'requested') return 'confirm';
  if (s.complaint && s.complaint.source === 'fallback' && !s.complaint.verified) return 'fallback';
  if (s.versions.first && !s.cityLetter) return 'letter';
  return '';
}

function summary(v, ctx) {
  const rel = relation(v, ctx);
  const settings = getDb().settings;
  const open = v.status === 'approved' || rel !== 'other';   // 검토를 마친 마을은 어느 모둠이든 들어가 구경할 수 있다
  return {
    zone: v.zone, makerGroup: v.makerGroup, solverGroup: v.solverGroup, status: v.status, rel,
    name: v.status === 'approved' || rel === 'maker' || rel === 'teacher' ? v.name : '',
    limit: v.limit,
    open,
    badges: rel === 'solver' || rel === 'teacher' ? badges(v) : { resident: 0, city: 0 },
    step: solveStep(v),
    cost: {
      first: v.solve.versions.first ? v.solve.versions.first.cost : null,
      final: v.solve.versions.final ? v.solve.versions.final.cost : null,
    },
    topic: rel === 'maker' || rel === 'teacher' ? v.topic : undefined,
    todo: rel === 'teacher' ? teacherTodo(v) : undefined,
  };
}

/** 해결 모둠(과 시연을 보는 다른 모둠)에게 전달되는 것: 검토를 마친 첫 편지와 초기 마을, 그리고 자기 모둠의 기록 */
function solverView(v, rel) {
  const s = v.solve;
  const aiSeen = !!s.aiRun;
  return {
    zone: v.zone, name: v.name, makerGroup: v.makerGroup, solverGroup: v.solverGroup, limit: v.limit, status: v.status, rel,
    scene: v.topic, // 화면 배경을 고르는 데만 쓴다 (주제 이름은 화면에 적지 않는다)
    conditions: v.conditions.map((c) => ({ id: c.id, name: c.name, value: c.value, shown: fmtCondValue(c, c.value), kind: c.kind, time: !!c.time, note: c.note || '' })),
    projects: v.projects.map((p) => ({
      id: p.id, name: p.name, cost: p.cost, prop: p.prop, place: p.place || '',
      sets: (p.sets || []).map((x) => {
        const c = v.conditions.find((k) => k.id === x.cond);
        return { cond: x.cond, name: c ? c.name : x.cond, value: c ? fmtCondValue(c, x.value) : x.value };
      }),
    })),
    residents: v.residents.map((r) => ({ id: r.id, name: r.name, look: r.look || '', profile: r.profile, goal: aiSeen ? r.goal : undefined })),
    firstLetter: { residentId: v.firstLetter.residentId, text: v.firstLetter.text },
    solve: {
      ...s,
      lastRun: studentRun(s.lastRun),
      initialRun: studentRun(s.initialRun),
      versions: { first: studentVersion(s.versions.first), final: studentVersion(s.versions.final) },
      aiRun: studentRun(s.aiRun, { goals: true }),
      complaint: studentComplaint(s.complaint),
      cityLetter: s.cityLetter ? { text: s.cityLetter.text, at: s.cityLetter.at, source: s.cityLetter.source || 'teacher' } : null,
    },
    step: solveStep({ status: v.status, solve: { ...s, complaint: studentComplaint(s.complaint) } }),
  };
}

function makerView(v) {
  const { solve, ...rest } = v;
  return { ...rest, rel: 'maker', locked: v.status === 'approved' && solverStarted(v), solverStarted: solverStarted(v) };
}

const solverStarted = (v) => !!(v.solve.letterRead || v.solve.initialRun || v.solve.versions.first);

// ───────────────────────── 마을 만들기 화면에서 온 내용 다듬기 (2차시) ─────────────────────────

const RECORD_KEYS = ['region', 'question', 'sourceName', 'sourceBase', 'sourceUrl', 'compared', 'realValue', 'whyData', 'limits',
  'fromReal', 'converted', 'assumed', 'diff', 'problem', 'scene', 'changeable', 'editNote'];

function sanitizeVillage(input, existing) {
  const out = {};
  out.name = clean(input.name, 16);
  out.setting = clean(input.setting, 400);
  out.checkPoint = clean(input.checkPoint, 300);
  out.record = { ...existing.record };
  for (const k of RECORD_KEYS) if (input.record && k in input.record) out.record[k] = clean(input.record[k], 400);
  out.record.checkRan = !!(input.record && input.record.checkRan);
  out.record.checkNoAnswer = !!(input.record && input.record.checkNoAnswer);

  const usedIds = new Set();
  const takeId = (id, prefix) => {
    let x = safeId(id) || uid(prefix);
    while (usedIds.has(x)) x = uid(prefix);
    usedIds.add(x);
    return x;
  };

  out.conditions = (Array.isArray(input.conditions) ? input.conditions : []).slice(0, 12).map((c) => {
    const time = !!c.time;
    const norm = (x) => (time ? timeOrEmpty(x) || clean(x, 60) : clean(x, 60));
    const value = norm(c.value);
    const options = [...new Set([value, ...(Array.isArray(c.options) ? c.options : []).map(norm)])].filter(Boolean).slice(0, 6);
    return { id: takeId(c.id, 'c_'), name: clean(c.name, 60), value, options, kind: c.kind === 'real' ? 'real' : 'assumed', time, note: clean(c.note, 120) };
  }).filter((c) => c.name);
  const condById = new Map(out.conditions.map((c) => [c.id, c]));

  out.projects = (Array.isArray(input.projects) ? input.projects : []).slice(0, 8).map((p) => ({
    id: takeId(p.id, 'p_'),
    name: clean(p.name, 60),
    cost: toInt(p.cost, 1, 100, 1),
    prop: PROPS[p.prop] ? p.prop : 'box',
    place: typeof p.place === 'string' && PLACES[p.place] ? p.place : '',
    sets: (Array.isArray(p.sets) ? p.sets : []).slice(0, 3).map((x) => {
      const c = condById.get(x.cond);
      if (!c) return null;
      const value = c.time ? timeOrEmpty(x.value) || clean(x.value, 60) : clean(x.value, 60);
      if (value && !c.options.includes(value)) c.options.push(value);
      return value ? { cond: c.id, value } : null;
    }).filter(Boolean),
  })).filter((p) => p.name);

  out.residents = (Array.isArray(input.residents) ? input.residents : []).slice(0, 4).map((r) => {
    const actionIds = new Set();
    return {
      id: takeId(r.id, 'r_'),
      name: clean(r.name, 10),
      look: clean(r.look, 16),
      profile: clean(r.profile, 240),
      goal: clean(r.goal, 80),
      depart: timeOrEmpty(r.depart),
      speed: numOrUndef(r.speed, 1, 2000),
      deadline: r.deadlineCond ? '' : timeOrEmpty(r.deadline),
      deadlineCond: condById.has(r.deadlineCond) ? r.deadlineCond : '',
      deadlineLabel: clean(r.deadlineLabel, 20),
      timeWord: r.timeWord === '마침' ? '마침' : '도착',
      actions: (Array.isArray(r.actions) ? r.actions : []).slice(0, 6).map((a) => {
        let id = safeId(a.id) || uid('a_');
        while (actionIds.has(id)) id = uid('a_');
        actionIds.add(id);
        return {
          id,
          label: clean(a.label, 60),
          requires: (Array.isArray(a.requires) ? a.requires : []).slice(0, 4).map((q) => {
            const c = condById.get(q.cond);
            if (!c) return null;
            const fix = (x) => (c.time ? timeOrEmpty(x) || clean(x, 60) : clean(x, 60));
            const value = Array.isArray(q.value) ? q.value.map(fix).filter(Boolean) : fix(q.value);
            return (Array.isArray(value) ? value.length : value) ? { cond: c.id, value } : null;
          }).filter(Boolean),
          distance: numOrUndef(a.distance, 1, 100000),
          minutes: numOrUndef(a.minutes, 0, 1440),
          arrive: timeOrEmpty(a.arrive) || undefined,
          achieves: !!a.achieves,
          say: clean(a.say, 140),
        };
      }).filter((a) => a.label),
    };
  }).filter((r) => r.name);

  const fl = input.firstLetter || {};
  out.firstLetter = {
    ...existing.firstLetter,
    residentId: out.residents.some((r) => r.id === fl.residentId) ? fl.residentId : (out.residents[0] ? out.residents[0].id : ''),
    text: clean(fl.text, 500),
  };
  return out;
}

function letterWarnings(v) {
  if (!v.firstLetter.text) return [];
  const allowed = allowedFromRuns(v, [simulate(v, [])]);
  return checkText(v.firstLetter.text, { kind: 'first', allowed, banned: answerPhrases(v), maxSentences: 6 }).map((x) => x.detail);
}

// ───────────────────────── 라우터 ─────────────────────────

const routes = [];
function on(method, pattern, handler, opts = {}) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (m, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, handler, opts });
}

function aiStatus() {
  const cfg = resolveConfig(getSecrets());
  return { ready: cfg.ready, provider: cfg.provider, label: cfg.label || '', model: cfg.model || '', reason: cfg.reason || '' };
}

// 섬 화면
on('GET', '/api/state', (ctx) => {
  const db = getDb();
  return {
    teacher: ctx.teacher,
    group: ctx.group,
    settings: db.settings,
    ai: aiStatus(),
    villages: ZONES.map((z) => summary(db.villages[z], ctx)),
    used: ZONES.reduce((sum, z) => sum + (db.villages[z].solve.versions.final ? db.villages[z].solve.versions.final.cost : 0), 0),
    limits: ZONES.reduce((sum, z) => sum + db.villages[z].limit, 0),
  };
});

// 마을 화면 (해결 모둠 · 시연을 보는 모둠)
on('GET', '/api/village/:zone', (ctx) => {
  const v = getVillage(ctx.params.zone);
  const rel = relation(v, ctx);
  if (rel === 'teacher') return { village: solverView(v, 'teacher'), full: v };
  if (v.status !== 'approved') {
    if (rel === 'maker') return { village: null, reason: '아직 교사 검토 전이에요. 마을 만들기 화면에서 마을을 만들어 제출해 주세요.' };
    throw bad('이 마을은 아직 교사 검토가 끝나지 않았어요.', 403);
  }
  if (rel === 'solver') return { village: solverView(v, 'solver') };
  // 다른 모둠의 마을도 구경할 수 있다 (고치거나 저장하는 것은 맡은 모둠만)
  return { village: solverView(v, 'viewer') };
});

function requireSolver(v, ctx) {
  const rel = relation(v, ctx);
  if (rel !== 'solver' && rel !== 'teacher') throw bad('이 마을을 맡은 모둠만 할 수 있어요.', 403);
  if (v.status !== 'approved') throw bad('이 마을은 아직 교사 검토가 끝나지 않았어요.', 403);
  return rel;
}

const confirmed = (v) => ['ok', 'rechecked'].includes(v.solve.problem.status);

/** 초기 마을 실행 기록이 없으면 지금 계산해 넣는다 (초기 상태는 언제 계산해도 같은 결과다) */
function fillInitialRun(v) {
  if (!v.solve.initialRun) v.solve.initialRun = { ...simulate(v, []), at: new Date().toISOString() };
}

function pickProjects(v, ids) {
  const valid = new Set(v.projects.map((p) => p.id));
  return [...new Set(Array.isArray(ids) ? ids : [])].filter((id) => valid.has(id));
}

// 시뮬레이터 실행 (규칙에 따른 즉시 실행)
on('POST', '/api/village/:zone/run', (ctx) => {
  const v = getVillage(ctx.params.zone);
  const rel = relation(v, ctx);
  const projects = pickProjects(v, ctx.body.projects);
  const state = conditionState(v, projects);
  if (rel === 'solver' || rel === 'teacher') {
    if (v.status !== 'approved') throw bad('이 마을은 아직 교사 검토가 끝나지 않았어요.', 403);
    if (rel === 'solver' && projects.length && !confirmed(v)) throw bad('문제와 근거를 교사에게 확인받은 뒤에 마을을 고칠 수 있어요.', 409);
    if (state.cost > v.limit) throw bad(`도토리가 모자라요. 이 마을의 한도는 ${v.limit}도토리예요.`, 409);
    const run = { ...simulate(v, projects), at: new Date().toISOString() };
    if (rel === 'solver') {
      v.solve.working = projects;
      v.solve.lastRun = run;
      if (!projects.length) v.solve.initialRun = run;
      else fillInitialRun(v);
      saveDb();
    }
    return { run: rel === 'teacher' ? run : studentRun(run), cost: state.cost, limit: v.limit };
  }
  // 구경하는 모둠: 저장 없이 실행만 해 볼 수 있다
  if (v.status === 'approved') {
    return { run: studentRun({ ...simulate(v, projects), at: new Date().toISOString() }), cost: state.cost, limit: v.limit };
  }
  throw bad('이 마을을 맡은 모둠만 실행할 수 있어요.', 403);
});

// 해결 모둠이 화면에 적는 것: 문제 한 문장과 단서, 두 편지에 대한 판단. (그 밖의 기록은 종이 기록지에 적는다)
const PROBLEM_TEXT = ['statement', 'clueLetter', 'clueScreen', 'recheck'];

on('POST', '/api/village/:zone/solve', (ctx) => {
  const v = getVillage(ctx.params.zone);
  requireSolver(v, ctx);
  const s = v.solve;
  const patch = ctx.body.patch || {};
  const found = scanPrivacy(patch, []);
  if (found.length) throw bad(privacyMessage(found));

  if (patch.letterRead) s.letterRead = true;
  if (patch.problem) {
    for (const k of PROBLEM_TEXT) if (k in patch.problem) s.problem[k] = clean(patch.problem[k], 500);
  }
  if (patch.judgments) {
    for (const which of ['complaint', 'city']) {
      const j = patch.judgments[which];
      if (!j) continue;
      if (which === 'complaint' && !(s.complaint && (s.complaint.source !== 'fallback' || s.complaint.verified))) throw bad('아직 주민 편지가 도착하지 않았어요.', 409);
      if (which === 'city' && !s.cityLetter) throw bad('아직 시청 편지가 도착하지 않았어요.', 409);
      if (!['accept', 'partial', 'reject'].includes(j.decision)) throw bad('수용, 일부 수용(조정), 거부 가운데 하나를 골라 주세요.');
      const reason = clean(j.reason, 500);
      if (!reason) throw bad('왜 이렇게 판단했는지 이유를 적어 주세요.');
      s.judgments[which] = { decision: j.decision, reason, at: new Date().toISOString() };
    }
  }

  if (ctx.body.action === 'requestCheck') {
    const p = s.problem;
    if (!s.initialRun) throw bad('먼저 초기 마을을 실행해, 주민에게 실제로 일어난 일을 살펴본 뒤에 확인을 요청해 주세요.');
    if (!p.statement || !p.clueLetter || !p.clueScreen) throw bad('문제 한 문장, 편지의 단서, 화면의 단서를 모두 적은 뒤에 확인을 요청해 주세요.');
    if (p.status === 'recheck' && !p.recheck) throw bad('다시 확인한 사실을 적은 뒤에 요청해 주세요.');
    if (confirmed(v)) throw bad('이미 확인을 받았어요.', 409);
    p.status = 'requested';
    p.requestedAt = new Date().toISOString();
  }
  saveDb();
  return { village: solverView(v, 'solver') };
});

// 수정본 저장 (1차 수정본 · 최종본)
on('POST', '/api/village/:zone/save', (ctx) => {
  const v = getVillage(ctx.params.zone);
  requireSolver(v, ctx);
  const s = v.solve;
  const which = ctx.body.which;
  if (!['first', 'final'].includes(which)) throw bad('저장할 판을 골라 주세요.');
  const projects = pickProjects(v, ctx.body.projects);
  const state = conditionState(v, projects);
  if (state.cost > v.limit) throw bad(`도토리가 모자라요. 이 마을의 한도는 ${v.limit}도토리예요.`, 409);
  if (!confirmed(v)) throw bad('문제와 근거를 교사에게 확인받은 뒤에 마을을 고칠 수 있어요.', 409);
  if (which === 'first') {
    if (s.complaint) throw bad('주민이 이미 1차 수정본을 이용했어요. 이제 두 번째 수정을 해 주세요.', 409);
    if (!projects.length) throw bad('바꾼 조건이 없어요. 사업을 하나 이상 켜고 저장해 주세요.');
  } else {
    if (!s.versions.first) throw bad('1차 수정본을 먼저 저장해 주세요.', 409);
    if (!s.judgments.complaint || !s.judgments.city) throw bad('주민 편지와 시청 편지를 모두 판단한 뒤에 최종본을 저장할 수 있어요.', 409);
  }
  const run = { ...simulate(v, projects), at: new Date().toISOString() };
  fillInitialRun(v);
  s.versions[which] = { projects, cost: state.cost, run, savedAt: run.at };
  s.working = projects;
  s.lastRun = run;
  saveDb();
  return { village: solverView(v, 'solver') };
});

// AI 주민의 방문 (4차시): 1차 수정본에서 행동을 고르고 편지 한 통을 보낸다
const visiting = new Map();
on('POST', '/api/village/:zone/visit', async (ctx) => {
  const v = getVillage(ctx.params.zone);
  const rel = requireSolver(v, ctx);
  const s = v.solve;
  if (!s.versions.first) throw bad('1차 수정본을 저장한 뒤에 주민이 이용해 볼 수 있어요.', 409);
  if (s.complaint && !(rel === 'teacher' && ctx.body.again)) return { village: solverView(v, rel) };
  if (!visiting.has(v.zone)) {
    visiting.set(v.zone, residentsVisit(v, s.versions.first.projects).finally(() => visiting.delete(v.zone)));
  }
  const out = await visiting.get(v.zone);
  s.aiRun = { ...out.aiRun, at: out.complaint.at };
  s.complaint = out.complaint;
  if (rel === 'teacher' && ctx.body.again) s.judgments.complaint = null;
  saveDb();
  return { village: solverView(v, rel) };
});

// 시청 편지 한 통: 1차 수정본을 저장하면 AI가 실행 기록을 보고 질문 한 가지를 써서 바로 보낸다
const writingCity = new Map();
on('POST', '/api/village/:zone/city-auto', async (ctx) => {
  const v = getVillage(ctx.params.zone);
  const rel = requireSolver(v, ctx);
  const s = v.solve;
  if (!s.versions.first) throw bad('1차 수정본을 저장한 뒤에 시청 편지가 와요.', 409);
  const key = [...s.versions.first.projects].sort().join(',');
  // 선생님이 직접 쓴 편지나, 같은 1차 수정본을 보고 이미 보낸 편지는 그대로 둔다
  const keep = s.cityLetter && ((s.cityLetter.source || 'teacher') === 'teacher' || s.cityLetter.forProjects === key);
  if (!keep) {
    if (!writingCity.has(v.zone)) writingCity.set(v.zone, cityLetter(v, s.versions.first.projects).finally(() => writingCity.delete(v.zone)));
    const out = await writingCity.get(v.zone);
    s.cityLetter = { scene: '', target: '', text: out.text, at: out.at, source: out.source, note: out.note, check: out.check, forProjects: key };
    s.judgments.city = null;
    saveDb();
  }
  return { village: solverView(v, rel) };
});

// 이상한 편지 신고
on('POST', '/api/village/:zone/report', (ctx) => {
  const v = getVillage(ctx.params.zone);
  requireSolver(v, ctx);
  const target = ['first', 'complaint', 'city'].includes(ctx.body.target) ? ctx.body.target : 'complaint';
  const reason = clean(ctx.body.reason, 300);
  if (!reason) throw bad('어떤 점이 이상했는지 적어 주세요.');
  const text = target === 'first' ? v.firstLetter.text
    : target === 'city' ? (v.solve.cityLetter ? v.solve.cityLetter.text : '')
      : (v.solve.complaint ? v.solve.complaint.parts.map((p) => `${p.name}: ${p.changed} ${p.still}`.trim()).join('\n') : '');
  getDb().reports.unshift({ id: uid('rp_'), at: new Date().toISOString(), zone: v.zone, group: ctx.group, target, reason, text, resolved: false });
  saveDb();
  return { ok: true };
});

// ── 제작 모둠 (2차시)
function requireMaker(v, ctx) {
  const rel = relation(v, ctx);
  if (rel !== 'maker' && rel !== 'teacher') throw bad('이 마을을 만든 모둠만 할 수 있어요.', 403);
  return rel;
}

on('GET', '/api/make/:zone', (ctx) => {
  const v = getVillage(ctx.params.zone);
  requireMaker(v, ctx);
  return { village: makerView(v), topic: TOPICS[v.topic], warnings: letterWarnings(v), issues: validateVillage(v) };
});

on('PUT', '/api/make/:zone', (ctx) => {
  const v = getVillage(ctx.params.zone);
  const rel = requireMaker(v, ctx);
  if (v.status === 'approved' && rel !== 'teacher') throw bad('검토가 끝나 다른 모둠에 전달된 마을이에요. 고치려면 "새로 만들기"를 눌러 주세요.', 409);
  if (v.status === 'submitted' && rel !== 'teacher') throw bad('교사에게 제출한 마을이에요. 돌려받은 뒤에 고칠 수 있어요.', 409);
  const next = sanitizeVillage(ctx.body.village || {}, v);
  const found = scanPrivacy(next, ['sourceUrl', 'sourceName']);
  if (found.length) throw bad(privacyMessage(found));
  Object.assign(v, next);
  v.example = false;
  if (v.status === 'returned') v.status = 'draft';
  saveDb();
  return { village: makerView(v), warnings: letterWarnings(v), issues: validateVillage(v) };
});

on('POST', '/api/make/:zone/new', (ctx) => {
  const v = getVillage(ctx.params.zone);
  const rel = requireMaker(v, ctx);
  if (solverStarted(v) && rel !== 'teacher') throw bad('다른 모둠이 이미 이 마을을 고치고 있어요. 새로 만들려면 선생님께 말씀드려 주세요.', 409);
  const db = getDb();
  if (ctx.body.mode === 'copy') {
    v.status = 'draft';
    v.example = false;
    v.solve = emptySolve();
    v.review = { checks: [false, false, false, false, false], note: '', changes: '', at: null };
  } else {
    db.villages[v.zone] = blankVillage(v.zone, v.makerGroup, v.solverGroup, v.topic);
    db.villages[v.zone].limit = v.limit;
  }
  saveDb();
  return { village: makerView(db.villages[v.zone]), warnings: [], issues: validateVillage(db.villages[v.zone]) };
});

on('POST', '/api/make/:zone/test', (ctx) => {
  const v = getVillage(ctx.params.zone);
  requireMaker(v, ctx);
  const projects = pickProjects(v, ctx.body.projects);
  return { issues: validateVillage(v), run: simulate(v, projects), cost: conditionState(v, projects).cost };
});

on('POST', '/api/make/:zone/letter', async (ctx) => {
  const v = getVillage(ctx.params.zone);
  requireMaker(v, ctx);
  const issues = validateVillage(v);
  if (issues.length) throw bad('마을을 먼저 완성해 주세요: ' + issues[0]);
  const residentId = v.residents.some((r) => r.id === ctx.body.residentId) ? ctx.body.residentId : v.firstLetter.residentId;
  const out = await draftFirstLetter(v, residentId);
  v.firstLetter = { ...v.firstLetter, residentId, draft: out.text, source: 'ai', check: out.check, draftedAt: new Date().toISOString() };
  saveDb();
  return { draft: out.text, check: out.check, village: makerView(v) };
});

on('POST', '/api/make/:zone/submit', (ctx) => {
  const v = getVillage(ctx.params.zone);
  requireMaker(v, ctx);
  if (v.status === 'approved') throw bad('이미 검토가 끝난 마을이에요.', 409);
  const issues = validateVillage(v);
  if (issues.length) throw bad('아직 빠진 것이 있어요: ' + issues[0]);
  if (!v.firstLetter.text) throw bad('주민이 다른 모둠에 보낼 첫 편지를 적어 주세요.');
  if (!v.record.problem) throw bad('모둠이 만든 구체적인 문제 한 가지를 적어 주세요.');
  if (!v.record.checkRan || !v.record.checkNoAnswer) throw bad('제출 전 확인 두 가지에 모두 표시해 주세요.');
  v.status = 'submitted';
  v.submittedAt = new Date().toISOString();
  saveDb();
  return { village: makerView(v), warnings: letterWarnings(v), issues: [] };
});

// ── 6차시: 다섯 마을이 하나의 도시가 된다면 (AI가 만드는 가상의 상황)
/** 지금 다섯 마을의 모습을 한 줄로 줄인 것 — 달라지면 예전 이야기는 '예전 모습 기준'으로 표시한다 */
function mergeState() {
  const db = getDb();
  const list = ZONES.map((z) => db.villages[z]).filter((v) => v.status === 'approved' && v.residents.length).map((v) => {
    const f = v.solve.versions.final || v.solve.versions.first;
    return { village: v, projects: f ? f.projects : [], cost: f ? f.cost : 0 };
  });
  const key = list.map((x) => `${x.village.zone}:${x.village.name}:${[...x.projects].sort().join(',')}`).join('|');
  return { list, key, budget: { total: db.settings.budgetTotal, used: list.reduce((a, x) => a + x.cost, 0) } };
}
const mergeView = (m, key) => (m ? { items: m.items, at: m.at, model: m.model, stale: m.key !== key } : null);

let merging = null;
on('POST', '/api/city/merge', async (ctx) => {
  const db = getDb();
  if (!ctx.teacher && !db.settings.islandOpen) throw bad('섬 전체 탐구는 선생님이 열어 주면 볼 수 있어요.', 403);
  const st = mergeState();
  if (st.list.length < 2) throw bad('함께 읽을 마을이 두 곳 이상 있어야 해요.', 409);
  // 같은 모습으로 이미 만든 이야기가 있으면 다시 만들지 않는다 (다시 만들기는 누르면 됨)
  if (db.cityMerge && db.cityMerge.key === st.key && !ctx.body.again) return { merge: mergeView(db.cityMerge, st.key) };
  if (!merging) merging = mergeCity(st.list, st.budget).finally(() => { merging = null; });
  const out = await merging;
  if (!out.ok) throw bad(out.message, 503);
  db.cityMerge = { items: out.items, at: new Date().toISOString(), model: out.model, key: st.key };
  saveDb();
  return { merge: mergeView(db.cityMerge, st.key) };
});

// ── 6차시: 다섯 마을을 함께 읽기
on('GET', '/api/city', (ctx) => {
  const db = getDb();
  if (!ctx.teacher && !db.settings.islandOpen) throw bad('섬 전체 탐구는 선생님이 열어 주면 볼 수 있어요.', 403);
  return {
    budgetTotal: db.settings.budgetTotal,
    merge: mergeView(db.cityMerge, mergeState().key),
    aiReady: aiStatus().ready,
    villages: ZONES.map((z) => {
      const v = db.villages[z];
      const f = v.solve.versions.final || v.solve.versions.first;
      const state = f ? conditionState(v, f.projects) : null;
      const before = studentRun(v.solve.initialRun || simulate(v, []));
      const stage = (key, name, ver) => (ver ? {
        key, name, cost: ver.cost, run: studentRun(ver.run),
        projects: v.projects.filter((p) => ver.projects.includes(p.id)).map((p) => ({ id: p.id, name: p.name, cost: p.cost, prop: p.prop, place: p.place || '' })),
      } : null);
      return {
        zone: z, name: v.name, makerGroup: v.makerGroup, solverGroup: v.solverGroup,
        ready: v.status === 'approved',
        scene: v.topic,   // 화면 배경을 고르는 데만 쓴다
        residents: v.residents.map((r) => ({ id: r.id, name: r.name, look: r.look || '' })),
        // 차례로 보기: 초기 마을 → 1차 수정본 → 최종본 (저장한 것만)
        stages: [{ key: 'initial', name: '초기 마을', cost: 0, run: before, projects: [] },
          stage('first', '1차 수정본', v.solve.versions.first), stage('final', '최종본', v.solve.versions.final)].filter(Boolean),
        topic: TOPICS[v.topic].label, concept: TOPICS[v.topic].concept,
        firstLetter: v.firstLetter.text,
        sender: (v.residents.find((r) => r.id === v.firstLetter.residentId) || {}).name || '',
        statement: v.solve.problem.statement,
        applied: f ? v.projects.filter((p) => f.projects.includes(p.id)).map((p) => ({ name: p.name, cost: p.cost })) : [],
        cost: f ? state.cost : 0, limit: v.limit, isFinal: !!v.solve.versions.final,
        before,
        after: f ? studentRun(f.run) : null,
      };
    }),
  };
});

// ── 교사
on('POST', '/api/teacher/login', (ctx) => {
  if (String(ctx.body.pin || '') !== teacherPin()) throw bad('교사 확인 번호가 맞지 않아요.', 401);
  return { ok: true, defaultPin: teacherPin() === '0000' };
});

function teacherAll() {
  const db = getDb();
  const cfg = resolveConfig(getSecrets());
  return {
    settings: db.settings,
    topics: TOPICS,
    villages: ZONES.map((z) => {
      const v = db.villages[z];
      return {
        ...v, step: solveStep(v), todo: teacherTodo(v), issues: validateVillage(v), warnings: letterWarnings(v),
        initialPreview: simulate(v, []),
      };
    }),
    reports: db.reports,
    aiLog: db.aiLog.slice(0, 60),
    ai: {
      ...aiStatus(), source: cfg.source || '', baseUrl: cfg.baseUrl || '', keyMasked: maskKey(cfg.apiKey),
      providers: Object.fromEntries(Object.entries(PROVIDERS).map(([k, p]) => [k, { label: p.label, model: p.model, keyPage: p.keyPage, note: p.note, free: p.free }])),
      hasKey: !!((getSecrets().ai || {}).apiKey || process.env.AI_API_KEY),
      test: db.aiTest || null,
      saved: { provider: (getSecrets().ai || {}).provider || 'auto', model: (getSecrets().ai || {}).model || '', baseUrl: (getSecrets().ai || {}).baseUrl || '' },
    },
    defaultPin: teacherPin() === '0000',
    hosted: HOSTED,   // Vercel처럼 저장이 오래가지 않는 곳에서 돌고 있는가
    sync: { ...syncStatus },   // Supabase와 맞추고 있는가
  };
}

const T = { teacher: true };
on('GET', '/api/teacher/all', () => teacherAll(), T);

on('POST', '/api/teacher/review', (ctx) => {
  const v = getVillage(ctx.body.zone);
  const b = ctx.body;
  if (Array.isArray(b.checks)) v.review.checks = [0, 1, 2, 3, 4].map((i) => !!b.checks[i]);
  if ('note' in b) v.review.note = clean(b.note, 400);
  if ('changes' in b) v.review.changes = clean(b.changes, 400);
  if (typeof b.letterText === 'string' && clean(b.letterText, 500) !== v.firstLetter.text) {
    v.firstLetter.text = clean(b.letterText, 500);
    v.firstLetter.editedByTeacher = true;
  }
  if (b.limit != null) v.limit = toInt(b.limit, 0, 100, v.limit);
  if (b.action === 'approve') {
    const issues = validateVillage(v);
    if (issues.length) throw bad('아직 빠진 것이 있어요: ' + issues[0]);
    if (!v.firstLetter.text) throw bad('첫 편지가 비어 있어요.');
    if (!v.review.checks.every(Boolean)) throw bad('검토 항목 다섯 가지를 모두 확인한 뒤에 배부할 수 있어요.');
    v.status = 'approved';
    v.review.at = new Date().toISOString();
  } else if (b.action === 'return') {
    if (solverStarted(v)) throw bad('해결 모둠이 이미 시작했어요. 돌려보내려면 먼저 해결 기록을 비워 주세요.', 409);
    v.status = 'returned';
  }
  saveDb();
  return teacherAll();
}, T);

on('POST', '/api/teacher/confirm', (ctx) => {
  const v = getVillage(ctx.body.zone);
  const p = v.solve.problem;
  if (ctx.body.status === 'ok') {
    p.status = p.rounds ? 'rechecked' : 'ok';
    p.confirmedAt = new Date().toISOString();
    p.teacherNote = clean(ctx.body.note, 300);
  } else if (ctx.body.status === 'recheck') {
    p.status = 'recheck';
    p.rounds = (p.rounds || 0) + 1;
    p.teacherNote = clean(ctx.body.note, 300) || '주민이 하려던 일을 어느 지점에서 멈췄나요? 그 장면을 다시 실행해 보세요.';
  } else throw bad('확인 결과를 골라 주세요.');
  saveDb();
  return teacherAll();
}, T);

on('POST', '/api/teacher/city-letter', (ctx) => {
  const v = getVillage(ctx.body.zone);
  const scene = clean(ctx.body.scene, 200);
  const target = clean(ctx.body.target, 200);
  const text = clean(ctx.body.text, 500) || (scene && target ? `화면에서 ${withObj(scene)} 확인했어요. ${withObj(target)} 함께 살펴보면 어떤 점이 달라질까요?` : '');
  if (!text) throw bad('관찰한 장면과 함께 살펴볼 주민이나 조건을 적어 주세요.');
  if (!v.solve.versions.first) throw bad('이 모둠은 아직 1차 수정본을 저장하지 않았어요.', 409);
  v.solve.cityLetter = { scene, target, text, at: new Date().toISOString(), source: 'teacher' };
  v.solve.judgments.city = null;
  saveDb();
  return teacherAll();
}, T);

// 대체 편지 확인 (연결이 끊겼을 때 교사가 읽고 고쳐서 내보낸다)
on('POST', '/api/teacher/complaint', (ctx) => {
  const v = getVillage(ctx.body.zone);
  const c = v.solve.complaint;
  if (!c) throw bad('확인할 편지가 없어요.', 409);
  if (Array.isArray(ctx.body.parts)) {
    c.parts = c.parts.map((p) => {
      const e = ctx.body.parts.find((x) => x.residentId === p.residentId);
      return e ? { ...p, changed: clean(e.changed, 400), still: clean(e.still, 400) } : p;
    });
  }
  const allowed = allowedFromRuns(v, [simulate(v, []), v.solve.aiRun]);
  const issues = [];
  for (const p of c.parts) {
    for (const x of checkText(p.changed, { kind: 'complaint', allowed, maxSentences: 4 })) issues.push(`${p.name}: ${x.detail}`);
    if (p.still) for (const x of checkText(p.still, { kind: 'complaint', allowed, maxSentences: 4 })) issues.push(`${p.name}: ${x.detail}`);
  }
  if (issues.length && !ctx.body.force) return { ...teacherAll(), complaintIssues: issues };
  c.source = 'fallback';
  c.verified = true;
  c.verifiedAt = new Date().toISOString();
  saveDb();
  return teacherAll();
}, T);

on('POST', '/api/teacher/settings', (ctx) => {
  const db = getDb();
  const b = ctx.body;
  if ('islandOpen' in b) db.settings.islandOpen = !!b.islandOpen;
  if ('showOpen' in b) db.settings.showOpen = !!b.showOpen;
  if (b.limits) {
    const next = {};
    for (const z of ZONES) next[z] = toInt(b.limits[z], 0, 100, db.villages[z].limit);
    const total = ZONES.reduce((s, z) => s + next[z], 0);
    if (total > db.settings.budgetTotal) throw bad(`마을별 한도의 합(${total})이 도토리 전체 예산 ${db.settings.budgetTotal}도토리를 넘어요.`);
    for (const z of ZONES) db.villages[z].limit = next[z];
  }
  if (b.shift) {
    const shift = toInt(b.shift, 1, 4, 1);
    if (ZONES.some((z) => solverStarted(db.villages[z]))) throw bad('이미 해결을 시작한 모둠이 있어요. 배정을 바꾸려면 먼저 해결 기록을 비워 주세요.', 409);
    for (const z of ZONES) db.villages[z].solverGroup = ((db.villages[z].makerGroup - 1 + shift) % 5) + 1;
  }
  saveDb();
  return teacherAll();
}, T);

on('POST', '/api/teacher/reset', (ctx) => {
  const db = getDb();
  const scope = ctx.body.scope;
  if (scope === 'all') {
    const aiTest = db.aiTest;       // 마을만 되돌린다. AI 연결(키와 연결 확인 결과)은 그대로 둔다.
    resetDb().aiTest = aiTest;
    saveDb();
  } else if (scope === 'solve') {
    const zones = (ctx.body.zone ? [String(ctx.body.zone).toUpperCase()] : ZONES).filter((z) => db.villages[z]);
    for (const z of zones) db.villages[z].solve = emptySolve();
    db.reports = db.reports.filter((r) => !zones.includes(r.zone));
    saveDb();
  } else if (scope === 'blank') {
    // 새 수업: 다섯 주제를 모둠에 겹치지 않게 무작위로 나누고 빈 마을을 준다
    const topics = Object.keys(TOPICS).sort(() => Math.random() - 0.5);
    ZONES.forEach((z, i) => {
      const old = db.villages[z];
      db.villages[z] = blankVillage(z, old.makerGroup, old.solverGroup, topics[i]);
      db.villages[z].limit = old.limit;
    });
    db.settings.islandOpen = false;
    db.settings.showOpen = false;
    saveDb();
  } else throw bad('무엇을 되돌릴지 골라 주세요.');
  return teacherAll();
}, T);

on('POST', '/api/teacher/report', (ctx) => {
  const r = getDb().reports.find((x) => x.id === ctx.body.id);
  if (r) { r.resolved = !!ctx.body.resolved; r.memo = clean(ctx.body.memo, 300); saveDb(); }
  return teacherAll();
}, T);

on('POST', '/api/teacher/ai', (ctx) => {
  const b = ctx.body;
  const cur = getSecrets();
  const ai = { ...(cur.ai || {}) };
  if (typeof b.provider === 'string') ai.provider = b.provider === 'auto' || PROVIDERS[b.provider] ? b.provider : 'auto';
  if (typeof b.apiKey === 'string' && /^(ghp_|gho_|ghu_|ghs_|github_pat_)/.test(b.apiKey.trim())) throw bad(RETIRED_GITHUB);
  if (typeof b.apiKey === 'string' && b.apiKey.trim()) ai.apiKey = b.apiKey.trim();
  if (b.clearKey) delete ai.apiKey;
  if (typeof b.model === 'string') ai.model = clean(b.model, 80);
  if (typeof b.baseUrl === 'string') ai.baseUrl = /^https?:\/\//.test(b.baseUrl.trim()) ? b.baseUrl.trim() : '';
  saveSecrets({ ...cur, ai });
  getDb().aiTest = null;
  saveDb();
  return teacherAll();
}, T);

on('POST', '/api/teacher/ai-test', async () => {
  const cfg = resolveConfig(getSecrets());
  const db = getDb();
  const at = new Date().toISOString();
  try {
    const out = await callModel(cfg, PING);
    logAi({ task: '연결 확인', zone: '', provider: cfg.provider, model: cfg.model, ok: true, ms: out.ms, output: JSON.stringify(out.data) });
    db.aiTest = { ok: true, at, ms: out.ms, provider: cfg.label, model: out.model };
    saveDb();
    return db.aiTest;
  } catch (e) {
    if (!(e instanceof AiError)) throw e;
    logAi({ task: '연결 확인', zone: '', provider: cfg.provider || '', model: cfg.model || '', ok: false, error: e.message, detail: e.detail });
    db.aiTest = { ok: false, at, message: e.message, detail: e.detail, kind: e.kind };
    saveDb();
    return db.aiTest;
  }
}, T);

on('GET', '/api/teacher/ai-models', async () => {
  try {
    return { ok: true, models: (await listModels(resolveConfig(getSecrets()))).slice(0, 300) };
  } catch (e) {
    if (!(e instanceof AiError)) throw e;
    return { ok: false, message: e.message, models: [] };
  }
}, T);

// ───────────────────────── HTTP ─────────────────────────

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

const STATIC = [
  { prefix: '/vendor/three/addons/', dir: path.join(ROOT, 'node_modules', 'three', 'examples', 'jsm') },
  { prefix: '/vendor/three/', dir: path.join(ROOT, 'node_modules', 'three', 'build') },
  { prefix: '/', dir: path.join(ROOT, 'public') },
];

function serveStatic(req, res, pathname) {
  const mount = STATIC.find((m) => pathname.startsWith(m.prefix));
  let rel = decodeURIComponent(pathname.slice(mount.prefix.length)) || 'index.html';
  let file = path.resolve(mount.dir, rel);
  if (!file.startsWith(mount.dir)) { res.writeHead(403).end('forbidden'); return; }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    if (mount.prefix !== '/' || path.extname(rel)) { res.writeHead(404).end('not found'); return; }
    file = path.join(mount.dir, 'index.html');
  }
  const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, { 'content-type': type, 'cache-control': mount.prefix === '/' ? 'no-cache' : 'public, max-age=86400' });
  fs.createReadStream(file).pipe(res);
}

function readBody(req) {
  // Vercel은 본문을 미리 읽어 req.body에 넣어 준다
  try {
    if (req.body !== undefined && req.body !== null) {
      const b = req.body;
      if (Buffer.isBuffer(b) || typeof b === 'string') return Promise.resolve(String(b).trim() ? JSON.parse(String(b)) : {});
      return Promise.resolve(b);
    }
  } catch {
    return Promise.reject(bad('보낸 내용을 읽을 수 없어요.'));
  }
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 1_000_000) { reject(bad('보낸 내용이 너무 커요.', 413)); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(bad('보낸 내용을 읽을 수 없어요.')); }
    });
    req.on('error', reject);
  });
}

/** 요청 하나를 처리한다. 내 컴퓨터에서는 아래 http 서버가, Vercel에서는 api/index.js가 부른다. */
export async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  // Vercel의 주소 바꿔 쓰기(vercel.json)를 거치면 원래 경로가 __path로 온다
  const moved = url.searchParams.get('__path');
  if (moved !== null) { url.pathname = '/api/' + moved; url.searchParams.delete('__path'); }
  if (!url.pathname.startsWith('/api/')) return serveStatic(req, res, url.pathname);
  const send = (status, obj) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify(obj));
  };
  try {
    const route = routes.find((r) => r.method === req.method && r.re.test(url.pathname));
    if (!route) throw bad('없는 주소예요.', 404);
    const m = url.pathname.match(route.re);
    const params = Object.fromEntries(route.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    const body = req.method === 'GET' ? {} : await readBody(req);
    const teacher = String(req.headers['x-teacher-pin'] || '') === teacherPin();
    if (route.opts.teacher && !teacher) throw bad('교사 화면에서만 할 수 있어요.', 401);
    const g = Number(body.group ?? url.searchParams.get('group'));
    const group = [1, 2, 3, 4, 5].includes(g) ? g : 0;
    const work = () => route.handler({ req, url, params, body, teacher, group });
    // Supabase를 쓰면: 읽는 요청은 먼저 최신 내용을 받아 오고, 고치는 요청은 받아 오기 → 처리 → 올리기를 한 묶음으로 한다
    let out;
    if (!SYNC) out = await work();
    else if (req.method === 'GET') { await refresh(); out = await work(); }
    else out = await synced(scopeOf(url.pathname, body), work);
    send(200, out ?? { ok: true });
  } catch (e) {
    if (e instanceof HttpError) return send(e.status, { error: e.message });
    if (e instanceof GuardError) return send(400, { error: e.message, kind: 'guard' });
    if (e instanceof AiError) return send(503, { error: e.message, kind: e.kind, detail: e.detail });
    console.error(e);
    send(500, { error: '서버에서 문제가 생겼어요. 잠시 뒤에 다시 해 주세요.' });
  }
}

if (!HOSTED) http.createServer(handle).listen(PORT, () => {
  const started = Object.values(getDb().villages).filter((v) => !v.solve.initialRun && (v.solve.versions.first || v.solve.lastRun));
  for (const v of started) fillInitialRun(v);
  if (started.length) saveDb();
  // 예전 판에서 한 '연결 확인' 결과를 이어받는다 (같은 AI 종류와 모델일 때만)
  const db0 = getDb();
  if (db0.aiTest === undefined) {
    const cfg0 = resolveConfig(getSecrets());
    const last = db0.aiLog.find((l) => l.task === '연결 확인');
    db0.aiTest = last && cfg0.ready && last.provider === cfg0.provider && last.model === cfg0.model
      ? (last.ok ? { ok: true, at: last.at, ms: last.ms, provider: cfg0.label, model: last.model } : { ok: false, at: last.at, message: last.error, detail: last.detail })
      : null;
    saveDb();
  }
  const ai = aiStatus();
  const nets = Object.values(os.networkInterfaces()).flat().filter((n) => n && n.family === 'IPv4' && !n.internal).map((n) => n.address);
  console.log('\n  도토리에서 온 편지 · 마을 민원 창구');
  console.log(`  이 컴퓨터에서      http://localhost:${PORT}`);
  for (const ip of nets) console.log(`  같은 와이파이에서  http://${ip}:${PORT}`);
  console.log(`  저장               ${SYNC ? 'Supabase와 맞춤 (다른 기기와 동기화)' : '이 컴퓨터의 data 폴더'}`);
  if (SYNC) refresh();
  console.log(`  AI 연결            ${ai.ready ? `${ai.label} · ${ai.model}` : `아직 없음 — ${ai.reason || '교사 화면 → 설정에서 API 키 입력'}`}`);
  if (teacherPin() === '0000') console.log('  교사 확인 번호     0000 (기본값 — .env의 TEACHER_PIN으로 바꾸세요)');
  console.log('');
});
