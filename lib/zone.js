// 구역 문서: 첫 편지 작업실, 문제 찾기, 수정본, AI 주민, 편지, 판단, 답장, 신고.
// 문서마다 저장소의 변경 번호로 동시 저장을 막고, 칸 묶음마다 rev를 두어 다른 기기에서 먼저 고친 양식을 덮어쓰지 않는다.
import { update } from './store.js';
import { getVillage, engineVillage } from './villages.js';
import { keys, ZONES, zoneOfGroup } from './classroom.js';
import { bad, locked } from './http.js';
import { takeText, takeFields, emptyFields, requireFields, checkRev } from './fields.js';
import { randomId } from './auth.js';
import { simulate, conditions, scenes, checkPlan, runText } from '../public/core/engine.js';
import { checkLetter, stripFrame, blocking } from '../public/core/checks.js';
import { SHEETS, SELF_CHECKS, REVIEW_CHECKS, DECISIONS, RECHECK_QUESTION, mayorLetter } from '../public/core/sheets.js';
import { draftFirstLetter, firstLetterCheck, residentLetterCheck, newAgentState, advanceAgent } from './ai/agent.js';

export const MAX_DRAFTS = 10;
export const MAX_AI_DRAFTS = 8;
export const MAX_REPORTS = 20;
export const MAX_SCENES = 4;
export const STUDIO_LETTER_MAX = 400;
const MAX_EDITS = 20;
const MAX_HISTORY = 20;
const LEASE_EXTRA_MS = 15000;
const SKIP = Symbol('skip');
const LETTERS = ['first', 'resident', 'mayor'];

function judgeSpecs(which) {
  return [...SHEETS.judge[which], ...SHEETS.judge.common];
}

function emptyJudgment(which, rev = 0) {
  return { rev, decision: null, ...emptyFields(judgeSpecs(which)), savedAt: null };
}

export function freshZone(villageId) {
  const v = getVillage(villageId);
  return {
    village: villageId,
    touched: false,
    studio: {
      rev: 0,
      input: { conditions: [], scenes: [], situation: '', problem: '' },
      drafts: [],
      letter: '',
      reason: '',
      selfCheck: SELF_CHECKS.map(() => false),
      status: 'draft',
      memo: '',
      review: { checks: REVIEW_CHECKS.map(() => false), note: '' },
      edits: [],
      submitted: null,
      approved: null,
      aiCalls: 0,
      warnings: [],
    },
    finding: { rev: 0, fields: emptyFields(SHEETS.finding), finalProblem: '', status: 'draft', memo: '', history: [] },
    plans: { rev: 0, ga: { items: [], effect: '' }, na: { items: [], effect: '' }, chosen: null, ...emptyFields(SHEETS.choice) },
    versions: { initial: { items: [], cost: 0, run: simulate(engineVillage(v), []), savedAt: null }, rev1: null, rev2: null, final: null },
    agent: null,
    letters: { resident: null, mayor: null },
    judgments: { resident: emptyJudgment('resident'), mayor: emptyJudgment('mayor') },
    analysis: { rev: 0, fields: emptyFields(SHEETS.analysis) },
    reply: null,
    rev2sheet: { rev: 0, fields: emptyFields(SHEETS.rev2) },
    reports: [],
    reads: { first: null, resident: null, mayor: null },
  };
}

// 수업방의 배정과 다른 마을의 문서는 쓰지 않고 새 문서로 본다.
export function zoneOf(doc, villageId) {
  return doc && doc.village === villageId ? doc : freshZone(villageId);
}

export function villageOf(cls, zone) {
  return getVillage(cls.zones[zone].village);
}

export const isConfirmed = (z) => z.finding.status === 'confirmed' || z.finding.status === 'reconfirmed';

// 모둠에게 도착한 편지의 시각. 아직 도착하지 않았으면 null.
export function letterAt(z, which) {
  if (which === 'first') return z.studio.approved?.at ?? null;
  if (which === 'resident') return z.letters.resident?.status === 'delivered' ? z.letters.resident.at : null;
  if (which === 'mayor') return z.letters.mayor?.at ?? null;
  return null;
}

export function firstInput(v, z, input = z.studio.input) {
  return {
    resident: v.resident,
    conditions: conditions(v, [])
      .filter((row) => input.conditions.includes(row.key))
      .map(({ label, value }) => ({ label, value })),
    scenes: scenes(z.versions.initial.run)
      .filter((s) => input.scenes.includes(s.key))
      .map((s) => s.line),
    situation: input.situation,
    problem: input.problem,
  };
}

// 첫 편지의 숫자는 초기 마을의 조건표와 실행 기록 어디에 있어도 된다.
function initialSource(v, z) {
  return [conditions(v, []).map((row) => `${row.label} ${row.value}`).join('\n'), runText(z.versions.initial.run)].join('\n');
}

async function mutate(ctx, zone, fn, { touch = true } = {}) {
  const village = ctx.cls.zones[zone].village;
  return update(ctx.store, keys.zone(ctx.cls.id, zone), (doc) => {
    const z = zoneOf(doc, village);
    if (fn(z) === SKIP) return undefined;
    if (touch) z.touched = true;
    return z;
  });
}

function requireLesson(cls, n) {
  if (cls.lesson < n) throw locked(`${n}차시에 열려요.`);
}

function pickKeys(value, allowed, max, label) {
  if (value == null) return [];
  if (!Array.isArray(value)) throw bad(`고른 ${label} 목록을 읽을 수 없어요.`);
  const wanted = new Set(value.map(String));
  const out = allowed.filter((key) => wanted.has(key));
  if (out.length > max) throw bad(`${label}은(는) ${max}개까지 고를 수 있어요.`);
  return out;
}

// ---- 2차시 첫 편지 작업실(제작 모둠) ----

function studioEditable(s) {
  if (s.status === 'approved') throw locked('선생님이 승인한 편지예요. 더 고칠 수 없어요.');
  if (s.status === 'submitted') throw locked('제출한 편지예요. 고치려면 제출을 취소하거나 선생님이 돌려줄 때까지 기다려 주세요.');
}

function applyStudio(z, v, a) {
  const s = z.studio;
  if (a.input !== undefined) {
    const src = a.input && typeof a.input === 'object' ? a.input : {};
    const rows = conditions(v, []);
    s.input = {
      conditions: pickKeys(src.conditions, rows.map((row) => row.key), rows.length, '조건'),
      scenes: pickKeys(src.scenes, scenes(z.versions.initial.run).map((x) => x.key), MAX_SCENES, '장면'),
      situation: takeText(src.situation, SHEETS.studio[0]),
      problem: takeText(src.problem, SHEETS.studio[1]),
    };
  }
  if (a.letter !== undefined) s.letter = takeText(a.letter, { label: '첫 편지', max: STUDIO_LETTER_MAX });
  if (a.reason !== undefined) s.reason = takeText(a.reason, SHEETS.studioReason);
  if (a.selfCheck !== undefined) s.selfCheck = SELF_CHECKS.map((_, i) => a.selfCheck?.[i] === true);
}

function letterIssues(v, z, body) {
  const issues = checkLetter(body, firstLetterCheck(v, firstInput(v, z), initialSource(v, z)));
  const block = blocking(issues);
  if (block.length) throw bad(block.map((i) => i.message).join(' '));
  return issues.map((i) => i.message);
}

function submitStudio(z, v, at) {
  const s = z.studio;
  const body = stripFrame(s.letter);
  if (!body) throw bad('첫 편지를 써 주세요.');
  if (!s.reason) throw bad(`'${SHEETS.studioReason.label}' 칸을 채워 주세요.`);
  if (!s.selfCheck.every(Boolean)) throw bad('자기 점검 두 항목을 확인해 주세요.');
  s.warnings = letterIssues(v, z, body);
  s.letter = body;
  s.status = 'submitted';
  s.submitted = { body, at };
}

async function studioDraft(ctx, zone, v, a) {
  const { llm, now } = ctx;
  let input = null;
  await mutate(ctx, zone, (z) => {
    const s = z.studio;
    checkRev(s, a.rev);
    studioEditable(s);
    applyStudio(z, v, a);
    if (!s.input.scenes.length) throw bad('편지에 담을 장면을 하나 이상 골라 주세요.');
    if (!s.input.problem) throw bad(`'${SHEETS.studio[1].label}' 칸을 채워 주세요.`);
    if (llm.enabled) {
      if (s.aiCalls >= MAX_AI_DRAFTS) throw locked(`AI 초안은 ${MAX_AI_DRAFTS}번까지 받을 수 있어요. 지금 초안을 고쳐 써 주세요.`);
      s.aiCalls += 1;
    }
    s.rev += 1;
    input = firstInput(v, z);
  });
  const draft = await draftFirstLetter({ llm, v, input });
  let entry = null;
  await mutate(ctx, zone, (z) => {
    const s = z.studio;
    entry = { at: now(), body: draft.body, source: draft.source, error: draft.error };
    s.drafts = [...s.drafts, entry].slice(-MAX_DRAFTS);
    if (!s.letter && (s.status === 'draft' || s.status === 'returned')) s.letter = draft.body;
    s.rev += 1;
  });
  return { draft: entry };
}

async function studioAction(ctx, zone, type, a) {
  const v = villageOf(ctx.cls, zone);
  requireLesson(ctx.cls, 2);
  if (type === 'studio.draft') return studioDraft(ctx, zone, v, a);
  if (!['studio.save', 'studio.submit', 'studio.withdraw'].includes(type)) throw bad('알 수 없는 요청이에요.');
  await mutate(ctx, zone, (z) => {
    const s = z.studio;
    checkRev(s, a.rev);
    if (type === 'studio.withdraw') {
      if (s.status !== 'submitted') throw locked('제출한 편지만 다시 가져올 수 있어요.');
      s.status = 'draft';
    } else {
      studioEditable(s);
      applyStudio(z, v, a);
      if (type === 'studio.submit') submitStudio(z, v, ctx.now());
    }
    s.rev += 1;
  });
  return {};
}

// ---- 4차시 AI 주민 ----

// 한 요청에서 정해진 시간만큼 AI 주민을 움직인다. 같은 구역을 두 요청이 함께 움직이지 않게 임대(lease)를 잡는다.
async function runAgent(ctx, zone, v, start) {
  const { llm, now, cls } = ctx;
  const budget = cls.budgets[zone];
  const token = randomId(12);
  let job = null;
  let busy = false;
  let done = false;
  await mutate(ctx, zone, (z) => {
    job = null;
    busy = false;
    done = false;
    const t = now();
    if (start) {
      if (!isConfirmed(z)) throw locked('선생님이 문제를 확인한 뒤에 할 수 있어요.');
      if (!z.versions.rev1) throw locked('1차 수정본을 먼저 저장해 주세요.');
      if (z.agent) throw locked('이미 1차 수정본을 주민에게 보냈어요.');
      z.agent = { state: newAgentState(z.versions.rev1.items, 'rev1'), lease: null, startedAt: t, doneAt: null };
    } else if (!z.agent) {
      throw locked('아직 1차 수정본을 주민에게 보내지 않았어요.');
    }
    if (z.agent.state.status === 'done') {
      done = true;
      return SKIP;
    }
    if (z.agent.lease && z.agent.lease.until > t) {
      busy = true;
      return SKIP;
    }
    z.agent.lease = { until: t + llm.budgetMs + LEASE_EXTRA_MS, by: token };
    job = { state: z.agent.state, base: z.versions.initial.run };
  });
  if (!job) return { done, busy };
  const owns = (z) => z.agent?.lease?.by === token;
  const save = async (state) => {
    await mutate(ctx, zone, (z) => {
      if (!owns(z)) return SKIP;
      z.agent.state = state;
    });
  };
  let result;
  try {
    result = await advanceAgent({ llm, v: { ...v, budget }, base: job.base, state: job.state, save });
  } catch (err) {
    await mutate(ctx, zone, (z) => {
      if (!owns(z)) return SKIP;
      z.agent.lease = null;
    }).catch(() => {});
    throw err;
  }
  await mutate(ctx, zone, (z) => {
    if (!owns(z)) return SKIP;
    z.agent.state = result.state;
    z.agent.lease = null;
    if (result.done) {
      const at = now();
      const { body, source } = result.state.letter;
      z.agent.doneAt = at;
      // 점검을 통과한 AI 편지는 바로 보내고, 대체 편지는 교사가 확인한 뒤에 보낸다.
      z.letters.resident = { body, source, status: source === 'ai' ? 'delivered' : 'pending', at, edited: false };
    }
  });
  return { done: result.done, busy: false };
}

// ---- 모둠 요청 ----

export async function groupAction(ctx, a) {
  const { cls, group } = ctx;
  const type = String(a?.type ?? '');
  if (type.startsWith('studio.')) {
    const zone = zoneOfGroup(cls, group, 'maker');
    if (!zone) throw locked('우리 모둠이 첫 편지를 쓸 마을이 없어요.');
    return studioAction(ctx, zone, type, a);
  }
  const zone = zoneOfGroup(cls, group, 'solver');
  if (!zone) throw locked('우리 모둠이 맡은 마을이 없어요.');
  requireLesson(cls, 3);
  const v = villageOf(cls, zone);
  const budget = cls.budgets[zone];
  const at = ctx.now();
  const sim = engineVillage(v, budget);
  const opened = (z) => {
    if (!isConfirmed(z)) throw locked('선생님이 문제를 확인하면 마을 고치기가 열려요.');
  };

  switch (type) {
    case 'read': {
      if (!LETTERS.includes(a.letter)) throw bad('편지를 골라 주세요.');
      await mutate(
        ctx,
        zone,
        (z) => {
          const t = letterAt(z, a.letter);
          if (t == null || z.reads[a.letter] === t) return SKIP;
          z.reads[a.letter] = t;
        },
        { touch: false },
      );
      return {};
    }
    case 'finding.save':
    case 'finding.request': {
      await mutate(ctx, zone, (z) => {
        const f = z.finding;
        checkRev(f, a.rev);
        if (!z.studio.approved) throw locked('첫 편지가 도착하면 문제 찾기를 할 수 있어요.');
        if (f.status === 'requested') throw locked('선생님이 확인하고 있어요. 기다리는 동안 같은 장면을 다르게 해석할 수 있을지 이야기해 보세요.');
        if (isConfirmed(z)) throw locked('선생님이 확인한 기록은 고칠 수 없어요.');
        if (a.fields !== undefined) f.fields = takeFields(a.fields, SHEETS.finding);
        if (a.finalProblem !== undefined) f.finalProblem = takeText(a.finalProblem, SHEETS.findingAfter);
        if (type === 'finding.request') {
          requireFields(f.fields, SHEETS.finding.filter((spec) => spec.key !== 'unknown'));
          if (f.status === 'recheck' && !f.finalProblem) throw bad(`'${SHEETS.findingAfter.label}' 칸을 채워 주세요.`);
          f.status = 'requested';
          f.history = [...f.history, { at, by: 'group', action: 'request' }].slice(-MAX_HISTORY);
        }
        f.rev += 1;
      });
      return {};
    }
    case 'plans.save': {
      await mutate(ctx, zone, (z) => {
        const p = z.plans;
        checkRev(p, a.rev);
        opened(z);
        if (z.agent) throw locked('1차 수정본을 주민에게 보낸 뒤에는 가안과 나안을 바꿀 수 없어요.');
        for (const [key, name] of [['ga', '가안'], ['na', '나안']]) {
          const src = a[key] && typeof a[key] === 'object' ? a[key] : {};
          const plan = checkPlan(sim, src.items, budget);
          if (!plan.ok) throw bad(`${name}: ${plan.errors.join(' ')}`);
          p[key] = { items: plan.items, effect: takeText(src.effect, SHEETS.plan) };
        }
        p.chosen = a.chosen === 'ga' || a.chosen === 'na' ? a.chosen : null;
        Object.assign(p, takeFields(a.fields, SHEETS.choice));
        p.rev += 1;
      });
      return {};
    }
    case 'version.save': {
      const which = a.which;
      if (which !== 'rev1' && which !== 'rev2') throw bad('저장할 수정본을 골라 주세요.');
      if (which === 'rev2') requireLesson(cls, 4);
      await mutate(ctx, zone, (z) => {
        opened(z);
        if (which === 'rev1' && z.agent) throw locked('1차 수정본은 주민에게 보낸 뒤에는 바꿀 수 없어요. 답장을 보낸 뒤 2차 수정을 해 주세요.');
        if (which === 'rev2' && !z.reply) throw locked('두 편지에 답장을 보낸 뒤에 2차 수정을 할 수 있어요.');
        const plan = checkPlan(sim, a.items, budget);
        if (!plan.ok) throw bad(plan.errors.join(' '));
        z.versions[which] = { items: plan.items, cost: plan.cost, run: simulate(sim, plan.items), savedAt: at };
      });
      return {};
    }
    case 'version.finalize': {
      requireLesson(cls, 4);
      await mutate(ctx, zone, (z) => {
        if (!z.versions.rev2) throw locked('2차 수정본을 먼저 저장해 주세요.');
        z.versions.final = { ...z.versions.rev2, savedAt: at };
      });
      return {};
    }
    case 'agent.start':
    case 'agent.step':
      requireLesson(cls, 4);
      return runAgent(ctx, zone, v, type === 'agent.start');
    case 'judgment.save': {
      const which = a.which;
      if (which !== 'resident' && which !== 'mayor') throw bad('판단할 편지를 골라 주세요.');
      requireLesson(cls, 4);
      await mutate(ctx, zone, (z) => {
        const j = z.judgments[which];
        checkRev(j, a.rev);
        if (letterAt(z, which) == null) throw locked('편지가 도착한 뒤에 판단할 수 있어요.');
        if (z.reply) throw locked('답장을 보낸 뒤에는 판단을 바꿀 수 없어요.');
        const decision = a.decision == null || a.decision === '' ? null : DECISIONS.find((d) => d.id === a.decision)?.id;
        if (decision === undefined) throw bad('수용, 일부 수용(조정), 거부 가운데 하나를 골라 주세요.');
        Object.assign(j, takeFields(a.fields, judgeSpecs(which)), { decision, savedAt: at, rev: j.rev + 1 });
      });
      return {};
    }
    case 'analysis.save': {
      requireLesson(cls, 4);
      await mutate(ctx, zone, (z) => {
        checkRev(z.analysis, a.rev);
        if (z.agent?.state?.status !== 'done') throw locked('AI 주민이 행동을 마친 뒤에 쓸 수 있어요.');
        z.analysis.fields = takeFields(a.fields, SHEETS.analysis);
        z.analysis.rev += 1;
      });
      return {};
    }
    case 'reply.send': {
      requireLesson(cls, 4);
      await mutate(ctx, zone, (z) => {
        if (z.reply) throw locked('이미 답장을 보냈어요.');
        for (const [which, name] of [['resident', '주민 편지'], ['mayor', '이장님 편지']]) {
          if (letterAt(z, which) == null) throw locked('두 편지가 모두 도착한 뒤에 답장을 보낼 수 있어요.');
          const j = z.judgments[which];
          if (!j.decision || !j.data || !j.reason) throw bad(`${name}의 판단, 근거 데이터, 이유를 먼저 저장해 주세요.`);
        }
        const message = takeText(a.message, SHEETS.reply);
        if (!message) throw bad('답장 내용을 적어 주세요.');
        z.reply = { message, at, snapshot: structuredClone(z.judgments) };
      });
      return {};
    }
    case 'rev2sheet.save': {
      requireLesson(cls, 4);
      await mutate(ctx, zone, (z) => {
        checkRev(z.rev2sheet, a.rev);
        if (!z.reply) throw locked('답장을 보낸 뒤에 쓸 수 있어요.');
        z.rev2sheet.fields = takeFields(a.fields, SHEETS.rev2);
        z.rev2sheet.rev += 1;
      });
      return {};
    }
    case 'report.add': {
      if (!LETTERS.includes(a.letter)) throw bad('신고할 편지를 골라 주세요.');
      const reason = takeText(a.reason, { label: '신고 이유', max: 200 }) || '이상한 편지예요.';
      await mutate(ctx, zone, (z) => {
        if (letterAt(z, a.letter) == null) throw locked('받은 편지만 신고할 수 있어요.');
        if (z.reports.length >= MAX_REPORTS) throw locked('신고를 더 남길 수 없어요. 선생님께 직접 알려 주세요.');
        z.reports.push({ id: randomId(8), letter: a.letter, reason, at, status: 'open', note: '' });
      });
      return {};
    }
    default:
      throw bad('알 수 없는 요청이에요.');
  }
}

// ---- 교사 요청 ----

function reviewStudio(z, v, a, at, maker) {
  const s = z.studio;
  if (a.checks !== undefined) s.review.checks = REVIEW_CHECKS.map((_, i) => a.checks?.[i] === true);
  if (a.note !== undefined) s.review.note = takeText(a.note, { label: '수정 사항', max: 300 });
  const memo = a.memo !== undefined ? takeText(a.memo, { label: '모둠에 남길 말', max: 300 }) : s.memo;
  if (a.decision === 'return') {
    if (!memo) throw bad('돌려보낼 때는 고칠 점을 적어 주세요.');
    s.status = 'returned';
  } else if (a.decision === 'approve') {
    const before = s.approved?.body ?? s.submitted?.body ?? s.letter;
    const body = stripFrame(takeText(a.body ?? before, { label: '첫 편지', max: STUDIO_LETTER_MAX }));
    if (!body) throw bad('보낼 편지 내용이 비어 있어요.');
    s.warnings = letterIssues(v, z, body);
    if (before && body !== before) s.edits = [...s.edits, { at, before, after: body }].slice(-MAX_EDITS);
    s.status = 'approved';
    s.approved = { body, at, by: maker };
  } else if (a.decision !== 'save') {
    throw bad('검토 결과를 골라 주세요.');
  }
  s.memo = memo;
  s.rev += 1;
}

const FINDING_DECISIONS = { ok: 'confirmed', recheck: 'recheck', reconfirmed: 'reconfirmed' };

export async function teacherZoneAction(ctx, a) {
  const zone = ZONES.includes(a.zone) ? a.zone : null;
  if (!zone) throw bad('구역을 골라 주세요.');
  const v = villageOf(ctx.cls, zone);
  const at = ctx.now();
  const change = (fn) => mutate(ctx, zone, fn);
  switch (a.type) {
    case 'studio.review':
      await change((z) => reviewStudio(z, v, a, at, ctx.cls.zones[zone].maker));
      return {};
    case 'finding.review': {
      const status = FINDING_DECISIONS[a.decision];
      if (!status) throw bad('적용 가능, 다시 확인, 재확인 완료 가운데 하나를 골라 주세요.');
      const memo = takeText(a.memo, { label: '다시 살펴볼 점', max: 300 });
      await change((z) => {
        const f = z.finding;
        f.status = status;
        if (status === 'recheck') f.memo = memo || RECHECK_QUESTION;
        f.history = [...f.history, { at, by: 'teacher', action: a.decision, memo: status === 'recheck' ? f.memo : '' }].slice(-MAX_HISTORY);
        f.rev += 1;
      });
      return {};
    }
    case 'mayor.send': {
      const scene = takeText(a.scene, { label: '관찰한 장면', max: 120 });
      const focus = takeText(a.focus, { label: '함께 살펴볼 주민이나 조건', max: 120 });
      const typed = takeText(a.body, { label: '이장님 편지', max: 400 });
      const body = stripFrame(typed || (scene && focus ? mayorLetter(scene, focus) : ''));
      if (!body) throw bad('작성 틀의 두 칸을 채우거나 편지를 직접 써 주세요.');
      await change((z) => {
        if (ctx.cls.lesson < 4) throw locked('이장님 편지는 4차시에 보낼 수 있어요.');
        if (!z.agent) throw locked('모둠이 1차 수정본을 주민에게 보낸 뒤에 이장님 편지를 보낼 수 있어요.');
        if (z.reply) throw locked('모둠이 이미 답장을 보냈어요.');
        z.letters.mayor = { scene, focus, body, at };
      });
      return {};
    }
    case 'resident.confirm': {
      const typed = takeText(a.body, { label: '주민 편지', max: 600 });
      let warnings = [];
      await change((z) => {
        const r = z.letters.resident;
        if (!r) throw locked('아직 주민 편지가 없어요.');
        if (z.reply) throw locked('모둠이 이미 답장을 보냈어요.');
        const body = typed ? stripFrame(typed) : r.body;
        const issues = checkLetter(body, residentLetterCheck(v, z.agent.state.run, z.versions.initial.run));
        if (blocking(issues).length) throw bad(blocking(issues).map((i) => i.message).join(' '));
        warnings = issues.map((i) => i.message);
        z.letters.resident = { ...r, body, status: 'delivered', at, edited: r.edited || body !== r.body, warnings };
      });
      return { warnings };
    }
    case 'report.resolve': {
      const note = takeText(a.note, { label: '처리 메모', max: 300 });
      await change((z) => {
        const r = z.reports.find((x) => x.id === a.id);
        if (!r) throw bad('신고를 찾을 수 없어요.');
        Object.assign(r, { status: 'resolved', note, resolvedAt: at });
      });
      return {};
    }
    case 'agent.reset':
      await change((z) => {
        if (z.reply) throw locked('모둠이 답장을 보낸 뒤에는 되돌릴 수 없어요.');
        if (!z.agent) return SKIP;
        z.agent = null;
        z.letters.resident = null;
        z.reads.resident = null;
        z.judgments.resident = emptyJudgment('resident', z.judgments.resident.rev + 1);
        z.analysis = { rev: z.analysis.rev + 1, fields: emptyFields(SHEETS.analysis) };
      });
      return {};
    default:
      throw bad('알 수 없는 요청이에요.');
  }
}
