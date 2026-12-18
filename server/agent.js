// AI 주민 에이전트 — 한 번의 '방문'은 다음 순서로 돈다.
//   ① 살펴보기: 시뮬레이터가 바뀐 마을의 조건과 가능한 행동, 걸리는 시간을 계산한다 (AI는 계산하지 않는다)
//   ② 고르기:   AI가 주민의 목표와 생활 조건에 맞는 행동을 하나 고른다 (목록 밖의 행동은 받지 않는다)
//   ③ 들려주기: AI가 각자 겪은 변화와 여전히 불편한 점을 1인칭으로 쓴다
//   ④ 대조하기: 글을 실행 기록과 맞춰 본다. 맞지 않으면 그 부분을 알려 주고 다시 쓰게 한다
//   ⑤ 대체:     연결이 끊기거나 끝내 맞지 않으면 기록을 옮겨 적은 대체 편지를 만들고, 교사 확인을 기다린다
import crypto from 'node:crypto';
import { simulate, chosenOption, fmtTimeK } from '../public/js/sim.js';
import { callModel, resolveConfig, AiError } from './ai.js';
import { firstLetterPrompt, choicePrompt, complaintPrompt } from './prompts.js';
import { checkText, allowedFromRuns, answerPhrases, scanPrivacy, privacyMessage } from './guard.js';
import { getSecrets, logAi } from './store.js';

const MAX_TRIES = 3;

export class GuardError extends Error {}

/** AI로 보내는 것은 가상 마을의 조건·주민·행동뿐이다. 보내기 전에 개인정보를 한 번 더 살핀다. */
function assertNoPrivacy(village) {
  const payload = {
    name: village.name,
    conditions: (village.conditions || []).map((c) => [c.name, c.value, c.options]),
    residents: (village.residents || []).map((r) => [r.name, r.profile, r.goal, (r.actions || []).map((a) => [a.label, a.say])]),
    projects: (village.projects || []).map((p) => p.name),
  };
  const found = scanPrivacy(payload);
  if (found.length) throw new GuardError(privacyMessage(found));
}

const config = () => resolveConfig(getSecrets());

function logError(task, zone, cfg, e, extra = {}) {
  logAi({ task, zone, provider: cfg.provider, model: cfg.model, ok: false, error: e.message, kind: e.kind || 'error', detail: e.detail || '', ...extra });
}

// ───────────────────────── ① 첫 편지 (2차시) ─────────────────────────

export async function draftFirstLetter(village, residentId) {
  assertNoPrivacy(village);
  const cfg = config();
  if (!cfg.ready) throw new AiError('none', 'AI가 아직 연결되어 있지 않아요. 선생님께 알리거나, 편지를 직접 써도 돼요.');
  const run = simulate(village, []);
  if (!run.residents.some((r) => r.id === residentId)) throw new GuardError('편지를 보낼 주민을 먼저 골라 주세요.');
  const allowed = allowedFromRuns(village, [run]);
  const banned = answerPhrases(village);
  const history = [];
  let retry = null;
  let letter = '';
  let violations = [];
  for (let i = 1; i <= MAX_TRIES; i++) {
    const prompt = firstLetterPrompt({ village, run, residentId, banned, retry });
    let res;
    try {
      res = await callModel(cfg, prompt);
    } catch (e) {
      logError('첫 편지', village.zone, cfg, e, { tries: i });
      throw e;
    }
    letter = String((res.data && res.data.letter) || '').trim();
    violations = checkText(letter, { kind: 'first', allowed, banned, maxSentences: 5 });
    history.push({ try: i, text: letter, violations: violations.map((v) => v.detail), ms: res.ms });
    if (!violations.length) break;
    retry = { draft: letter, violations: violations.map((v) => v.detail) };
  }
  const ok = violations.length === 0;
  logAi({ task: '첫 편지', zone: village.zone, provider: cfg.provider, model: cfg.model, ok, tries: history.length, history, output: letter });
  return { text: letter, check: { ok, tries: history.length, violations: violations.map((v) => v.detail), history } };
}

// ───────────────────────── ② 행동 고르기 ─────────────────────────

const choiceCache = new Map();

function cacheKey(village, projectIds, cfg) {
  const body = JSON.stringify({ c: village.conditions, r: village.residents, p: [...projectIds].sort(), m: cfg.model, pr: cfg.provider });
  return village.zone + ':' + crypto.createHash('sha1').update(body).digest('hex');
}

/** 바뀐 마을에서 주민들이 어떤 행동을 고르는지. AI가 없거나 답이 규칙에 맞지 않으면 그 주민은 '선호 순서 규칙'으로 고른다. */
export async function chooseActions(village, projectIds) {
  const ruleRun = simulate(village, projectIds);
  const cfg = config();
  if (!cfg.ready) return { run: ruleRun, by: 'rule', note: 'AI가 연결되어 있지 않아 선호 순서 규칙으로 골랐어요.' };
  assertNoPrivacy(village);
  const key = cacheKey(village, projectIds, cfg);
  if (choiceCache.has(key)) return { run: simulate(village, projectIds, choiceCache.get(key)), by: 'ai', note: '' };

  let res;
  try {
    res = await callModel(cfg, choicePrompt({ village, run: ruleRun }));
  } catch (e) {
    logError('행동 고르기', village.zone, cfg, e);
    return { run: ruleRun, by: 'rule', note: `AI 연결 문제로 선호 순서 규칙으로 골랐어요. (${e.message})`, error: e };
  }
  const allowed = allowedFromRuns(village, [ruleRun]);
  const condNames = ruleRun.conditions.map((c) => c.name);
  const list = Array.isArray(res.data && res.data.choices) ? res.data.choices : [];
  const choices = {};
  const notes = [];
  for (const r of ruleRun.residents) {
    const c = list.find((x) => x && x.resident_id === r.id);
    const opt = c ? r.options.find((o) => o.id === c.action_id && o.available) : null;
    if (!opt) {
      notes.push(`${r.name}: AI가 고른 행동이 가능한 목록에 없어 규칙으로 대신 골랐어요.`);
      continue;
    }
    let reason = String(c.reason || '').trim();
    const bad = checkText(reason, { kind: 'reason', allowed, maxSentences: 2 });
    if (bad.length) {
      notes.push(`${r.name}: 이유 문장이 기록과 맞지 않아 지웠어요. (${bad.map((b) => b.detail).join('; ')})`);
      reason = '';
    }
    const lookedAt = (Array.isArray(c.looked_at) ? c.looked_at : [])
      .map((n) => String(n).trim())
      .filter((n) => condNames.includes(n));
    choices[r.id] = { actionId: opt.id, reason, lookedAt, by: 'ai' };
  }
  if (Object.keys(choices).length === ruleRun.residents.length && !notes.length) choiceCache.set(key, choices);
  const run = simulate(village, projectIds, choices);
  logAi({
    task: '행동 고르기', zone: village.zone, provider: cfg.provider, model: cfg.model, ok: notes.length === 0, ms: res.ms, notes,
    output: run.residents.map((r) => `${r.name} → ${(chosenOption(r) || {}).label || '-'} (${r.by === 'ai' ? 'AI' : '규칙'})`).join(' / '),
  });
  return { run, by: Object.keys(choices).length ? 'ai' : 'rule', note: notes.join(' ') };
}

// ───────────────────────── ③④⑤ 주민 편지 한 통 ─────────────────────────

function hasBatchim(word) {
  const ch = String(word || '').trim().slice(-1);
  const code = ch.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return false;
  return (code - 0xac00) % 28 !== 0;
}

/** 연결이 끊겼을 때 쓰는 대체 편지 — 실행 기록을 문장으로 옮겨 적기만 한다 (새 사실 없음) */
export function fallbackComplaint(before, after) {
  return after.residents.map((r) => {
    const now = chosenOption(r);
    if (!now) return { residentId: r.id, name: r.name, changed: '오늘은 할 수 있는 일이 없었어요.', still: '' };
    const rb = before ? before.residents.find((x) => x.id === r.id) : null;
    const was = rb ? chosenOption(rb) : null;
    const bits = [now.say || `저는 '${now.label}' 쪽을 골랐어요.`];
    if (now.arrive != null) bits.push(`${fmtTimeK(now.arrive)}에 ${r.timeWord === '마침' ? '마쳤어요' : '도착했어요'}.`);
    if (now.onTime === true) bits.push(`${r.deadlineLabel}까지 ${now.spare}분이 남았어요.`);
    if (now.onTime === false) bits.push(`${r.deadlineLabel}보다 ${now.late}분 늦었어요.`);
    if (was && was.id === now.id && was.arrive === now.arrive && was.deadline === now.deadline) bits.push('처음과 달라진 것은 없었어요.');
    const still = now.goalMet ? '' : `'${r.goal}'${hasBatchim(r.goal) ? '은' : '는'} 이번에도 하지 못했어요.`;
    return { residentId: r.id, name: r.name, changed: bits.join(' '), still };
  });
}

function checkParts(parts, residents, allowed) {
  const out = [];
  for (const r of residents) {
    const p = parts.find((x) => x.residentId === r.id);
    if (!p) { out.push(`${r.name}의 이야기가 빠졌습니다.`); continue; }
    for (const v of checkText(p.changed, { kind: 'complaint', allowed, maxSentences: 3 })) out.push(`${r.name} · 겪은 변화 · ${v.detail}`);
    if (p.still) for (const v of checkText(p.still, { kind: 'complaint', allowed, maxSentences: 3 })) out.push(`${r.name} · 여전히 불편한 점 · ${v.detail}`);
  }
  return out;
}

/**
 * 4차시: AI 주민이 1차 수정본을 이용하고 편지 한 통을 보낸다.
 * 돌려주는 값: { aiRun, complaint: { parts, source: 'ai'|'fallback', verified, check, note, at } }
 */
export async function residentsVisit(village, projectIds) {
  const before = simulate(village, []);
  const picked = await chooseActions(village, projectIds);
  const after = picked.run;
  const cfg = config();
  const at = new Date().toISOString();

  const substitute = (why) => ({
    aiRun: after,
    complaint: {
      parts: fallbackComplaint(before, after), source: 'fallback', verified: false, at,
      note: why, check: { ok: true, tries: 0, violations: [] },
    },
  });
  if (!cfg.ready) return substitute('AI가 연결되어 있지 않아요.');

  const allowed = allowedFromRuns(village, [before, after]);
  const history = [];
  let retry = null;
  let parts = [];
  let violations = [];
  for (let i = 1; i <= MAX_TRIES; i++) {
    let res;
    try {
      res = await callModel(cfg, complaintPrompt({ village, before, after, retry }));
    } catch (e) {
      logError('주민 편지', village.zone, cfg, e, { tries: i });
      return substitute(e.message);
    }
    const raw = Array.isArray(res.data && res.data.parts) ? res.data.parts : [];
    parts = after.residents
      .map((r) => {
        const p = raw.find((x) => x && x.resident_id === r.id);
        return p ? { residentId: r.id, name: r.name, changed: String(p.changed || '').trim(), still: String(p.still || '').trim() } : null;
      })
      .filter(Boolean);
    violations = checkParts(parts, after.residents, allowed);
    history.push({ try: i, text: parts.map((p) => `${p.name}: ${p.changed} ${p.still}`.trim()).join(' / '), violations, ms: res.ms });
    if (!violations.length) break;
    retry = { draft: raw, violations };
  }
  const ok = violations.length === 0;
  logAi({
    task: '주민 편지', zone: village.zone, provider: cfg.provider, model: cfg.model, ok, tries: history.length, history,
    output: parts.map((p) => `${p.name}: ${p.changed} ${p.still}`.trim()).join(' / '),
  });
  if (!ok) return substitute(`AI가 쓴 편지가 ${MAX_TRIES}번 모두 실행 기록과 맞지 않았어요.`);
  return {
    aiRun: after,
    complaint: {
      parts, source: 'ai', verified: true, at, note: picked.note || '',
      check: { ok: true, tries: history.length, violations: [], rewrites: history.slice(0, -1).map((h) => h.violations) },
    },
  };
}
