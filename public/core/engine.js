import { MODULES } from './villages/index.js';
import { when } from './time.js';

export function getModule(id) {
  const mod = MODULES[id];
  if (!mod) throw new Error(`알 수 없는 마을이에요: ${id}`);
  return mod;
}

export function itemsById(v) {
  return new Map(v.items.map((item) => [item.id, item]));
}

// 마을 설정에 있는 항목만 설정 순서대로 남긴다.
export function normalizeItems(v, items) {
  const wanted = new Set(Array.isArray(items) ? items : []);
  return v.items.map((item) => item.id).filter((id) => wanted.has(id));
}

export function planCost(v, items) {
  const map = itemsById(v);
  return normalizeItems(v, items).reduce((sum, id) => sum + map.get(id).cost, 0);
}

export function checkPlan(v, items, budget = v.budget) {
  const map = itemsById(v);
  const list = [...new Set(Array.isArray(items) ? items : [])];
  const errors = [];
  for (const id of list) {
    const item = map.get(id);
    if (!item) {
      errors.push(`없는 항목이에요: ${id}`);
      continue;
    }
    for (const need of item.requires ?? []) {
      if (!list.includes(need)) errors.push(`'${item.label}'은(는) '${map.get(need)?.label ?? need}'이(가) 있어야 쓸 수 있어요.`);
    }
  }
  const cost = planCost(v, list);
  if (cost > budget) errors.push(`도토리가 ${cost - budget}개 모자라요.`);
  return { ok: errors.length === 0, cost, budget, left: budget - cost, errors, items: normalizeItems(v, list) };
}

function publicDecision(d) {
  return {
    id: d.id,
    when: d.when,
    day: d.day ?? null,
    t: d.t ?? null,
    title: d.title,
    observed: d.observed,
    options: d.options.map(({ id, label, feasible, why, result }) => ({ id, label, feasible, why: why ?? '', result: result ?? '' })),
  };
}

// 결정 지점마다 선택을 받아 진행한다. 선택이 없거나 할 수 없는 행동이면 목표 규칙으로 고른다.
function* steps(v, items) {
  const mod = getModule(v.id);
  const plan = new Set(normalizeItems(v, items));
  const state = mod.start(v, plan);
  const trace = [];
  for (let guard = 0; guard < 40; guard += 1) {
    const decision = mod.next(state, v, plan);
    if (!decision) break;
    const pick = yield publicDecision(decision);
    const valid = pick && decision.options.some((o) => o.id === pick.id && o.feasible);
    let chosen = valid ? pick : null;
    if (!chosen) {
      const ruled = mod.rule(decision, state, v, plan);
      chosen = { id: ruled.id, why: ruled.why, by: 'rule' };
    }
    const option = decision.options.find((o) => o.id === chosen.id);
    const events = mod.apply(state, decision, option, v, plan);
    trace.push({ ...publicDecision(decision), chosen: option.id, chosenLabel: option.label, by: chosen.by ?? 'rule', why: chosen.why ?? '', events });
  }
  const summary = mod.summary(state, v, plan);
  const list = [...plan];
  return {
    village: v.id,
    items: list,
    cost: planCost(v, list),
    trace,
    summary,
    outcomes: mod.outcomes(summary, v, plan),
    neighbors: mod.neighbors(summary, v, plan),
  };
}

export function simulate(v, items, choose) {
  const it = steps(v, items);
  let r = it.next();
  while (!r.done) r = it.next(choose ? choose(r.value) : null);
  return r.value;
}

export async function simulateAsync(v, items, choose) {
  const it = steps(v, items);
  let r = it.next();
  while (!r.done) {
    let pick = null;
    try {
      pick = choose ? await choose(r.value) : null;
    } catch {
      pick = null;
    }
    r = it.next(pick);
  }
  return r.value;
}

// 저장한 실행 기록의 선택을 다시 써서 같은 결과를 만든다.
export function replayChooser(trace) {
  const saved = new Map((trace ?? []).map((step) => [step.id, step]));
  return (decision) => {
    const step = saved.get(decision.id);
    return step ? { id: step.chosen, why: step.why, by: step.by } : null;
  };
}

export function conditions(v, items) {
  return getModule(v.id).conditions(v, new Set(normalizeItems(v, items)));
}

export function letterFacts(v, run, base) {
  return getModule(v.id).facts(run.summary, base?.summary ?? null, v, new Set(run.items));
}

// 두 실행 결과의 같은 항목을 나란히 놓는다.
export function compareOutcomes(a, b) {
  const rows = new Map();
  for (const o of a?.outcomes ?? []) rows.set(o.key, { key: o.key, label: o.label, a: o.value, b: '' });
  for (const o of b?.outcomes ?? []) {
    const row = rows.get(o.key) ?? { key: o.key, label: o.label, a: '' };
    row.b = o.value;
    rows.set(o.key, row);
  }
  return [...rows.values()].map((row) => ({ ...row, changed: row.a !== row.b }));
}

// 실행 기록 전체를 한 덩어리 글로 만든다. 편지 점검에서 기록에 있는 숫자를 확인할 때 쓴다.
export function runText(run) {
  const parts = [];
  for (const step of run?.trace ?? []) {
    parts.push(step.when, step.title, ...step.observed);
    for (const o of step.options) parts.push(o.label, o.result, o.why);
    for (const e of step.events) parts.push(when({ day: e.day ?? step.day, t: e.t ?? null }), e.text);
  }
  for (const o of run?.outcomes ?? []) parts.push(o.label, o.value);
  for (const n of run?.neighbors ?? []) parts.push(n.name, n.text);
  return parts.filter(Boolean).join('\n');
}

// 실행 기록 속 장면 목록. 첫 편지 작업실에서 편지에 담을 장면을 고를 때 쓴다.
export function scenes(run) {
  const list = [];
  (run?.trace ?? []).forEach((step, i) => {
    step.events.forEach((e, j) => {
      const at = when({ day: e.day ?? step.day, t: e.t ?? null });
      list.push({ key: `${i}.${j}`, when: at, text: e.text, line: at ? `${at} · ${e.text}` : e.text });
    });
  });
  return list;
}
