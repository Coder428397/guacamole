// 화면에 보낼 값을 고른다.
// 해결 모둠에는 마을 이름, 주제, 교사용 설정, 예시 편지, 항목 키워드, 금지어, 제작 모둠의 기록지를 보내지 않는다.
// 바꿀 수 있는 항목 목록은 교사가 문제를 확인한 뒤에 보낸다.
import { getVillage, simVillage, VILLAGES } from './villages.js';
import { ZONES, LESSONS, TOTAL_BUDGET, zoneOfGroup } from './classroom.js';
import { zoneOf, isConfirmed, firstInput, MAX_AI_DRAFTS, MAX_SCENES, STUDIO_LETTER_MAX } from './zone.js';
import { conditions, scenes, getModule, compareOutcomes } from '../public/core/engine.js';
import { greeting, residentSign, MAYOR_SIGN } from '../public/core/sheets.js';
import { LLM_REASONS } from './ai/llm.js';
import { STORE_REASONS } from './store.js';

export const overviewVisible = (cls) => Boolean(cls.openTask) && cls.lesson >= LESSONS;

// 모둠 화면에 필요한 구역. 3차시부터 우리 마을, 2차시부터 첫 편지를 쓰는 마을, 열린 과제에서는 모든 마을.
export function groupZones(cls, group) {
  const list = [];
  const mine = zoneOfGroup(cls, group, 'solver');
  const making = zoneOfGroup(cls, group, 'maker');
  if (mine && cls.lesson >= 3) list.push(mine);
  if (making && cls.lesson >= 2) list.push(making);
  if (overviewVisible(cls)) list.push(...ZONES);
  return [...new Set(list)];
}

const publicResident = (v) => ({ name: v.resident.name, modifier: v.resident.modifier });

function letterView(kind, from, group, body, signature, at, reads) {
  return { kind, from, greeting: greeting(group), body, signature, at, unread: reads[kind] !== at };
}

export function residentFrom(r) {
  if (r.source !== 'ai') return '교사가 확인한 대체 편지';
  return r.edited ? 'AI 주민 편지 (선생님이 고쳐 보냄)' : 'AI 주민 편지';
}

function solverLetters(cls, zone, z, v, group) {
  const out = { first: null, resident: null, mayor: null };
  const first = z.studio.approved;
  if (first) {
    const maker = first.by ?? cls.zones[zone].maker;
    out.first = letterView('first', `첫 편지 · ${maker}모둠 작성 · 교사 승인`, group, first.body, residentSign(v.resident), first.at, z.reads);
  }
  const r = z.letters.resident;
  if (r?.status === 'delivered') {
    out.resident = letterView('resident', residentFrom(r), group, r.body, residentSign(v.resident), r.at, z.reads);
  } else if (r) {
    out.resident = { kind: 'resident', pending: true, message: '주민 편지를 선생님이 확인하고 있어요.' };
  }
  const m = z.letters.mayor;
  if (m) out.mayor = letterView('mayor', '이장님 편지 · 선생님이 썼어요', group, m.body, MAYOR_SIGN, m.at, z.reads);
  return out;
}

function agentView(z, v, now) {
  const a = z.agent;
  if (!a) return null;
  const s = a.state;
  const done = s.status === 'done';
  return {
    status: s.status,
    version: s.version,
    items: s.items,
    startedAt: a.startedAt,
    doneAt: a.doneAt,
    busy: Boolean(a.lease && a.lease.until > now),
    picks: s.picks.map(({ id, chosen, why, by, note }) => ({ id, chosen, why, by, note })),
    // 주민의 목표는 AI 주민이 행동을 마친 뒤 과정 기록과 함께 보여 준다. 3차시에는 편지에서 찾는다.
    goal: done ? v.resident.goal : null,
    run: done ? s.run : null,
  };
}

function solverView(cls, zone, z, group, now) {
  const v = getVillage(cls.zones[zone].village);
  const budget = cls.budgets[zone];
  const head = { zone, maker: cls.zones[zone].maker };
  if (cls.lesson < 3) return { ...head, locked: true, message: '3차시에 선생님이 열어 주면 첫 편지와 마을이 도착해요.' };
  const open = isConfirmed(z);
  const letters = solverLetters(cls, zone, z, v, group);
  const f = z.finding;
  return {
    ...head,
    locked: false,
    module: v.id,
    spots: getModule(v.id).spots,
    resident: publicResident(v),
    budget,
    open,
    sim: { ...simVillage(v, { items: open, budget }), resident: publicResident(v) },
    conditions: conditions(v, []),
    versions: z.versions,
    letters,
    unread: {
      letters: ['first', 'resident'].filter((k) => letters[k]?.unread).length,
      mayor: letters.mayor?.unread ? 1 : 0,
    },
    finding: { rev: f.rev, fields: f.fields, finalProblem: f.finalProblem, status: f.status, memo: f.memo, history: f.history },
    plans: open ? z.plans : null,
    agent: agentView(z, v, now),
    judgments: z.judgments,
    analysis: z.analysis,
    reply: z.reply ? { message: z.reply.message, at: z.reply.at } : null,
    rev2sheet: z.rev2sheet,
    reports: z.reports.map(({ id, letter, reason, at, status }) => ({ id, letter, reason, at, status })),
    locks: { rev1: Boolean(z.agent), replied: Boolean(z.reply) },
  };
}

function makerView(cls, zone, z, llm) {
  const v = getVillage(cls.zones[zone].village);
  const s = z.studio;
  const run = z.versions.initial.run;
  return {
    zone,
    solver: cls.zones[zone].solver,
    village: {
      id: v.id,
      name: v.name,
      theme: v.theme,
      resident: { ...v.resident },
      neighbors: v.neighbors ?? [],
      setting: v.teacher.setting,
    },
    module: v.id,
    spots: getModule(v.id).spots,
    sim: simVillage(v, { items: false }),
    conditions: conditions(v, []),
    run,
    scenes: scenes(run),
    studio: {
      rev: s.rev,
      input: s.input,
      drafts: s.drafts,
      letter: s.letter,
      reason: s.reason,
      selfCheck: s.selfCheck,
      status: s.status,
      memo: s.memo,
      submitted: s.submitted,
      approved: s.approved,
      warnings: s.warnings,
    },
    ai: { enabled: llm.enabled, left: llm.enabled ? Math.max(0, MAX_AI_DRAFTS - s.aiCalls) : null },
    limits: { scenes: MAX_SCENES, letter: STUDIO_LETTER_MAX },
  };
}

function latestVersion(z) {
  const which = ['final', 'rev2', 'rev1'].find((k) => z.versions[k]) ?? 'initial';
  return { which, version: z.versions[which] };
}

// 6차시 열린 과제: 다섯 마을을 한 도시로 함께 본다.
function overviewView(cls, docs) {
  return {
    total: TOTAL_BUDGET,
    zones: ZONES.map((zone) => {
      const v = getVillage(cls.zones[zone].village);
      const z = zoneOf(docs[zone], v.id);
      const { which, version } = latestVersion(z);
      const byId = new Map(v.items.map((item) => [item.id, item]));
      return {
        zone,
        maker: cls.zones[zone].maker,
        solver: cls.zones[zone].solver,
        module: v.id,
        name: v.name,
        theme: v.theme,
        resident: publicResident(v),
        budget: cls.budgets[zone],
        which,
        items: version.items.map((id) => ({ id, label: byId.get(id)?.label ?? id, cost: byId.get(id)?.cost ?? 0 })),
        cost: version.cost,
        compare: compareOutcomes(z.versions.initial.run, version.run),
        problem: z.finding.finalProblem || z.finding.fields.problem,
        firstLetter: z.studio.approved?.body ?? '',
        reply: z.reply?.message ?? '',
      };
    }),
  };
}

export function groupView({ cls, rev, group, docs, revs, llm, now }) {
  const mine = zoneOfGroup(cls, group, 'solver');
  const making = zoneOfGroup(cls, group, 'maker');
  const zoneDoc = (zone) => zoneOf(docs[zone], cls.zones[zone].village);
  return {
    role: 'group',
    group,
    class: { id: cls.id, name: cls.name, lesson: cls.lesson, openTask: overviewVisible(cls) },
    island: ZONES.map((zone) => ({
      zone,
      solver: cls.zones[zone].solver,
      maker: cls.zones[zone].maker,
      mine: zone === mine,
      making: zone === making,
    })),
    mine: mine ? solverView(cls, mine, zoneDoc(mine), group, now) : null,
    making: making && cls.lesson >= 2 ? makerView(cls, making, zoneDoc(making), llm) : null,
    overview: overviewVisible(cls) ? overviewView(cls, docs) : null,
    revs: { class: rev, zones: revs },
  };
}

function teacherZone(cls, zone, raw, rev, now) {
  const v = getVillage(cls.zones[zone].village);
  const z = zoneOf(raw, v.id);
  const budget = cls.budgets[zone];
  return {
    zone,
    rev,
    ...cls.zones[zone],
    budget,
    village: {
      id: v.id,
      name: v.name,
      theme: v.theme,
      resident: { ...v.resident },
      neighbors: v.neighbors ?? [],
      teacher: v.teacher,
    },
    module: v.id,
    spots: getModule(v.id).spots,
    sim: simVillage(v, { items: true, budget }),
    conditions: conditions(v, []),
    scenes: scenes(z.versions.initial.run),
    firstInput: firstInput(v, z),
    doc: z,
    stale: Boolean(raw && raw.village !== v.id),
    touched: Boolean(raw && raw.village === v.id && raw.touched),
    agentBusy: Boolean(z.agent?.lease && z.agent.lease.until > now),
    residentFrom: z.letters.resident ? residentFrom(z.letters.resident) : null,
  };
}

export function teacherView({ cls, rev, docs, revs, llm, store, now, only = ZONES }) {
  return {
    role: 'teacher',
    class: cls,
    rev,
    total: TOTAL_BUDGET,
    lessons: LESSONS,
    villages: VILLAGES.map((v) => ({ id: v.id, name: v.name, theme: v.theme, budget: v.budget, resident: publicResident(v) })),
    zones: Object.fromEntries(only.map((zone) => [zone, teacherZone(cls, zone, docs[zone], revs[zone], now)])),
    revs: { class: rev, zones: Object.fromEntries(only.map((zone) => [zone, revs[zone]])) },
    llm: { enabled: llm.enabled, reason: llm.reason ? LLM_REASONS[llm.reason] ?? '' : '', model: llm.model ?? null },
    store: { mode: store.mode, reason: store.reason ? STORE_REASONS[store.reason] ?? '' : '' },
    limits: { aiDrafts: MAX_AI_DRAFTS },
  };
}

// 수업 기록 내려받기. 입장 코드는 빼고 저장한다.
export function exportView({ cls, docs, at }) {
  const { codes, codesGen, ...rest } = cls;
  return {
    exportedAt: new Date(at).toISOString(),
    class: rest,
    zones: Object.fromEntries(
      ZONES.map((zone) => {
        const v = getVillage(cls.zones[zone].village);
        return [zone, { ...cls.zones[zone], name: v.name, theme: v.theme, budget: cls.budgets[zone], doc: zoneOf(docs[zone], v.id) }];
      }),
    ),
  };
}
