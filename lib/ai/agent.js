// AI 주민 에이전트: 첫 편지 초안, 행동 선택, 주민 편지.
// 시뮬레이터가 시간·거리·비용을 계산하고, AI는 주민 입장에서 행동을 고르고 겪은 일을 말한다.
// 판단과 평가는 학생과 교사가 한다. AI가 쓴 글은 점검을 통과해야 쓰고, 두 번 다시 써도 안 되면 대체 편지를 쓴다.
import { simulate, conditions, letterFacts, runText } from '../../public/core/engine.js';
import { checkLetter, stripFrame, ensureHelp, blocking } from '../../public/core/checks.js';
import { neighborNames } from '../villages.js';
import { cleanContent } from './llm.js';
import {
  firstLetterMessages,
  firstInputText,
  residentLetterMessages,
  actionMessages,
  parseAction,
  decisionText,
} from './prompts.js';

export const MAX_TRIES = 3;
const MIN_CALL_MS = 4000;
const MAX_ERRORS = 3;

export function keywordsOf(items) {
  return items.flatMap((item) => item.keywords ?? []);
}

export function unusedKeywords(v, used) {
  const set = new Set(used ?? []);
  return keywordsOf(v.items.filter((item) => !set.has(item.id)));
}

export function cleanLetter(text) {
  return stripFrame(cleanContent(text)).slice(0, 900);
}

function remaining(deadline) {
  return deadline - Date.now();
}

function conditionLines(v, items) {
  return conditions(v, items).map((row) => `${row.label} ${row.value}`).join('\n');
}

export function firstLetterCheck(v, input, extraSource = '') {
  return {
    kind: 'first',
    source: [firstInputText(input), extraSource].join('\n'),
    banned: v.banned.first,
    keywords: keywordsOf(v.items),
    neighbors: neighborNames(v),
  };
}

export function residentLetterCheck(v, run, base) {
  return {
    kind: 'resident',
    source: [runText(run), runText(base), conditionLines(v, run.items)].join('\n'),
    banned: v.banned.resident,
    keywords: unusedKeywords(v, run.items),
    neighbors: neighborNames(v),
  };
}

export function exampleLetter(v) {
  return ensureHelp(v.teacher.exampleLetter, v.teacher.helpSentence);
}

// 2차시: 첫 편지 초안. 점검을 통과한 AI 초안이 없으면 교사용 예시 편지를 예시 초안으로 준다.
export async function draftFirstLetter({ llm, v, input, deadline = Date.now() + llm.budgetMs }) {
  const check = firstLetterCheck(v, input);
  let last = null;
  let calls = 0;
  let error = null;
  if (llm.enabled) {
    for (let attempt = 0; attempt < MAX_TRIES; attempt += 1) {
      const left = remaining(deadline);
      if (left < MIN_CALL_MS) {
        error = error ?? 'time';
        break;
      }
      calls += 1;
      let text;
      try {
        text = await llm.chat(firstLetterMessages(input, last), { temperature: 0.7, maxTokens: 500, timeoutMs: left });
      } catch (err) {
        error = err.code ?? 'error';
        if (err.permanent) break;
        continue;
      }
      const body = ensureHelp(cleanLetter(text), v.teacher.helpSentence);
      const issues = checkLetter(body, check);
      if (!issues.length) return { body, source: 'ai', calls, error: null };
      error = 'check';
      last = { body: blocking(issues).length ? null : body, issues };
    }
  }
  return { body: exampleLetter(v), source: 'example', calls, error: llm.enabled ? error : 'off' };
}

export function newAgentState(items, version = 'rev1') {
  return { status: 'running', version, items: [...items], picks: [], tries: 0, calls: 0, errors: 0, stopAI: false, last: null, run: null, letter: null };
}

async function chooseAction({ llm, v, decision, history, used, deadline }) {
  let text;
  try {
    text = await llm.chat(actionMessages({ resident: v.resident, decision, history }), {
      temperature: 0.4,
      maxTokens: 300,
      timeoutMs: remaining(deadline),
    });
  } catch (err) {
    return { error: err.code ?? 'error', permanent: Boolean(err.permanent) };
  }
  const parsed = parseAction(text, decision);
  if (!parsed) return { error: 'parse' };
  const issues = checkLetter(parsed.why, {
    kind: 'why',
    source: [decisionText(decision), v.resident.goal, v.resident.profile].join('\n'),
    banned: v.banned.resident,
    keywords: unusedKeywords(v, used),
    neighbors: neighborNames(v),
  });
  // 행동은 AI가 고른 대로 두고, 점검을 통과하지 못한 이유만 싣지 않는다.
  if (issues.length) return { chosen: parsed.chosen, why: '', note: 'AI가 쓴 이유는 점검을 통과하지 못해 싣지 않았어요.' };
  return { chosen: parsed.chosen, why: parsed.why };
}

function noteError(s, result) {
  s.errors += 1;
  if (result.permanent || s.errors >= MAX_ERRORS) s.stopAI = true;
}

// 저장한 선택을 다시 쓰고, 아직 고르지 않은 첫 결정 지점을 찾는다.
function replay(v, s) {
  const known = new Map(s.picks.map((p) => [p.id, p]));
  let open = null;
  const run = simulate(v, s.items, (d) => {
    const p = known.get(d.id);
    if (p) return { id: p.chosen, why: p.why, by: p.by };
    if (!open) open = d;
    return null;
  });
  return { open, run };
}

// 4차시: AI 주민이 바뀐 마을에서 행동하고 편지를 쓴다.
// 한 번에 끝나지 않으면 진행 상태를 돌려주고, 다음 요청에서 이어 간다. save가 있으면 AI를 부를 때마다 저장한다.
export async function advanceAgent({ llm, v, base, state, deadline = Date.now() + llm.budgetMs, save }) {
  const s = structuredClone(state);
  const useAI = () => llm.enabled && !s.stopAI;
  const persist = async () => {
    if (save) await save(structuredClone(s));
  };

  while (!s.run) {
    const { open, run } = replay(v, s);
    if (!open) {
      s.run = run;
      break;
    }
    let pick = null;
    if (useAI()) {
      if (remaining(deadline) < MIN_CALL_MS) return { state: s, done: false };
      s.calls += 1;
      const history = run.trace.slice(0, run.trace.findIndex((step) => step.id === open.id));
      const result = await chooseAction({ llm, v, decision: open, history, used: s.items, deadline });
      if (result.chosen) pick = { id: open.id, chosen: result.chosen, why: result.why, by: 'ai', note: result.note ?? '' };
      else noteError(s, result);
    }
    if (!pick) {
      const ruled = run.trace.find((step) => step.id === open.id);
      pick = {
        id: open.id,
        chosen: ruled.chosen,
        why: ruled.why,
        by: 'rule',
        note: llm.enabled ? 'AI가 답하지 못해 목표 규칙으로 골랐어요.' : '',
      };
    }
    s.picks.push(pick);
    if (llm.enabled) await persist();
  }

  const check = residentLetterCheck(v, s.run, base);
  while (!s.letter) {
    if (useAI() && s.tries < MAX_TRIES) {
      if (remaining(deadline) < MIN_CALL_MS) return { state: s, done: false };
      s.tries += 1;
      s.calls += 1;
      try {
        const text = await llm.chat(
          residentLetterMessages({ resident: v.resident, conditions: conditions(v, s.items), base, run: s.run }, s.last),
          { temperature: 0.7, maxTokens: 700, timeoutMs: remaining(deadline) },
        );
        const body = cleanLetter(text);
        const issues = checkLetter(body, check);
        if (!issues.length) {
          s.letter = { body, source: 'ai' };
          break;
        }
        s.last = { body: blocking(issues).length ? null : body, issues };
      } catch (err) {
        noteError(s, { permanent: Boolean(err.permanent) });
      }
      await persist();
      continue;
    }
    // 연결이 끊기거나 점검을 통과하지 못하면 실행 기록으로 쓴 대체 편지를 준다.
    s.letter = { body: letterFacts(v, s.run, base).join(' '), source: 'fallback' };
  }
  s.status = 'done';
  s.last = null;
  return { state: s, done: true };
}
