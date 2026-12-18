// AI 주민에게 보내는 지시문. 마을 조건, 가상 주민의 목표, 가능한 행동과 실행 결과만 담는다(최종본 33쪽).
// 모둠 번호, 학생 판단, 교사 메모, 주제 이름, 마을 이름은 보내지 않는다.
import { when } from '../../public/core/time.js';

// 최종본 22쪽 지시문
export const PROMPT_FIRST = '너는 이 마을의 주민이야. 언제 어디에서 무엇을 하려 했고 어떤 일이 있었는지 세 문장 안팎으로 들려줘. 마을을 고쳐 줄 학생에게 편지를 써 줘. 문제 이름, 원인 분석, 해결책은 쓰지 마. 내가 준 조건에 없는 사실이나 숫자도 만들지 마.';

// 최종본 16쪽 지시문을 주민 한 명에 맞게 고쳤다.
export const PROMPT_RESIDENT = '너의 목표와 바뀐 마을에서 가능한 행동을 확인해. 네가 겪은 변화와 여전히 불편한 점을 1인칭으로 써서 한 통에 담아 줘. 기록에 없는 사실을 보태거나 해결책에 점수를 매기지 마.';

const LETTER_RULES = [
  '- 존댓말로 쓰고, 자신을 가리킬 때는 "저", "제"를 써.',
  '- 무엇을 만들거나 바꿔 달라고 요구하지 말고 겪은 일만 써.',
  '- 다른 사람의 마음은 짐작해서 쓰지 말고 본 일만 써.',
  '- 받는 사람, 인사말, 서명, 제목 없이 편지 본문만 써.',
];

function residentLines(r) {
  return [
    `이름: ${r.name}`,
    r.modifier ? `성격: ${r.modifier}` : null,
    `목표: ${r.goal}`,
    r.profile ? `생활: ${r.profile}` : null,
  ].filter(Boolean);
}

function rows(list) {
  return list.map((row) => `- ${row.label}: ${row.value}`);
}

function eventWhen(step, e) {
  return when({ day: e.day ?? step.day, t: e.t ?? null });
}

function block(title, lines) {
  const body = lines.filter((line) => line != null && line !== '');
  return body.length ? [`[${title}]`, ...body, ''] : [];
}

// 첫 편지에 넣을 입력. 같은 글을 편지 숫자 점검의 근거로도 쓴다.
export function firstInputText(input) {
  return [
    ...block('주민', residentLines(input.resident)),
    ...block('마을 조건(수업용 가상 값)', rows(input.conditions ?? [])),
    ...block('편지에 담을 장면', (input.scenes ?? []).map((s) => `- ${s}`)),
    ...block('더 알려 줄 주민의 상황', input.situation ? [input.situation] : []),
    ...block('편지로 알릴 문제 한 가지(이 말을 편지에 그대로 쓰지 말고, 이 문제를 겪는 장면만 들려줘)', input.problem ? [input.problem] : []),
  ].join('\n').trim();
}

function rewrite(last) {
  if (!last) return [];
  const notes = ['방금 쓴 편지에서 고칠 점이에요.', ...last.issues.map((i) => `- ${i.message}`), '고친 편지의 본문만 다시 써 줘.'].join('\n');
  // 넣으면 안 되는 말이 있던 글은 저장하지 않으므로 고칠 점만 다시 알려 준다.
  if (last.body == null) return [{ role: 'user', content: notes }];
  return [
    { role: 'assistant', content: last.body },
    { role: 'user', content: notes },
  ];
}

export function firstLetterMessages(input, last = null) {
  return [
    {
      role: 'system',
      content: [PROMPT_FIRST, '', '지킬 점:', ...LETTER_RULES, '- 마지막에는 해결 방법을 말하지 말고 도와 달라고 부탁하는 문장을 한 문장 넣어.'].join('\n'),
    },
    { role: 'user', content: firstInputText(input) },
    ...rewrite(last),
  ];
}

function stepLines(step, i) {
  const options = step.options.map((o) => `   - ${o.label}${o.feasible ? '' : ` (할 수 없었음: ${o.why})`}`);
  const events = step.events.map((e) => `   - ${[eventWhen(step, e), e.text].filter(Boolean).join(' · ')}`);
  return [
    `${i + 1}. ${[step.when, step.title].filter(Boolean).join(' · ')}`,
    `  살펴본 것: ${step.observed.join(' / ')}`,
    '  고를 수 있던 행동:',
    ...options,
    `  고른 행동: ${step.chosenLabel}${step.why ? ` (이유: ${step.why})` : ''}`,
    '  일어난 일:',
    ...events,
  ];
}

// 주민 편지에 넣을 입력: 바뀐 마을의 조건, 주민의 목표, 가능한 행동과 실행 결과
export function residentInputText({ resident, conditions, base, run }) {
  return [
    ...block('나', residentLines(resident)),
    ...block('바뀐 마을의 조건(수업용 가상 값)', rows(conditions)),
    ...block('처음 마을에서 겪은 일', rows(base?.outcomes ?? [])),
    ...block('바뀐 마을에서 내가 한 일', run.trace.flatMap(stepLines)),
    ...block('바뀐 마을에서의 결과', rows(run.outcomes)),
    ...block('이웃의 모습(편지에 꼭 쓰지 않아도 되고, 쓴다면 본 일만 써)', (run.neighbors ?? []).map((n) => `- ${n.name}: ${n.text}`)),
  ].join('\n').trim();
}

export function residentLetterMessages(input, last = null) {
  return [
    {
      role: 'system',
      content: [
        `너는 수업용 가상 마을에 사는 주민 ${input.resident.name}이야. 마을을 고쳐 준 학생들에게 편지를 써.`,
        PROMPT_RESIDENT,
        '',
        '지킬 점:',
        '- 3~6문장으로 써.',
        '- 숫자와 시각은 아래 기록에 있는 것만 그대로 써.',
        ...LETTER_RULES,
      ].join('\n'),
    },
    { role: 'user', content: residentInputText(input) },
    ...rewrite(last),
  ];
}

// 행동을 고를 때 주민이 보는 정보
export function actionInputText({ resident, decision, history }) {
  const can = decision.options.filter((o) => o.feasible);
  const cannot = decision.options.filter((o) => !o.feasible);
  return [
    ...block('나', residentLines(resident)),
    ...block('지금', [[decision.when, decision.title].filter(Boolean).join(' · ')]),
    ...block('살펴본 정보', decision.observed.map((line) => `- ${line}`)),
    ...block('고를 수 있는 행동', can.map((o) => `- "${o.id}": ${o.label}${o.result ? ` → ${o.result}` : ''}`)),
    ...block('지금은 할 수 없는 행동', cannot.map((o) => `- ${o.label}: ${o.why}`)),
    ...block('지금까지 한 일', (history ?? []).map((step) => `- ${[step.when, step.chosenLabel].filter(Boolean).join(': ')}`)),
  ].join('\n').trim();
}

export function actionMessages(input) {
  return [
    {
      role: 'system',
      content: [
        `너는 수업용 가상 마을에 사는 주민 ${input.resident.name}이야. 너의 목표와 지금 살펴본 정보를 보고, 고를 수 있는 행동 가운데 하나를 골라.`,
        '시뮬레이터가 계산한 시간, 거리, 결과는 그대로 믿고, 목록에 없는 행동은 만들지 마.',
        '답은 JSON 한 줄로만 해: {"action":"고른 행동의 id","why":"고른 이유를 존댓말 한 문장으로"}',
        '이유에는 자신을 "저"라고 쓰고, 무엇을 만들어 달라는 말이나 점수는 쓰지 마.',
      ].join('\n'),
    },
    { role: 'user', content: actionInputText(input) },
  ];
}

// 모델의 답에서 행동 id와 이유를 꺼낸다. 고를 수 있는 행동이 아니면 null.
export function parseAction(text, decision) {
  const m = String(text ?? '').match(/\{[\s\S]*?\}/);
  if (!m) return null;
  let obj;
  try {
    obj = JSON.parse(m[0]);
  } catch {
    return null;
  }
  if (!obj || typeof obj !== 'object') return null;
  const feasible = decision.options.filter((o) => o.feasible);
  const raw = String(obj.action ?? obj.id ?? '').trim().replace(/^["']|["']$/g, '');
  const option = feasible.find((o) => o.id === raw) ?? feasible.find((o) => o.label === raw);
  if (!option) return null;
  const why = String(obj.why ?? obj.reason ?? '').replace(/\s+/g, ' ').trim();
  return { chosen: option.id, why };
}

export function decisionText(decision) {
  return [
    decision.when,
    decision.title,
    ...decision.observed,
    ...decision.options.flatMap((o) => [o.label, o.result, o.why]),
  ].filter(Boolean).join('\n');
}
