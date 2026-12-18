// 안전장치 — AI에 들어가는 글과 AI에서 나오는 글을 모두 검사한다.
//  · 입력: 개인정보처럼 보이는 내용(전화번호, 주소 등)이 있으면 저장도, AI 전송도 하지 않는다.
//  · 출력: 실행 기록에 없는 숫자, 문제 이름·원인·해결책, 점수 매기기, 역할 이탈을 찾아낸다.
import { TOPICS, parseTime } from '../public/js/sim.js';

// ───────────────────────── 입력: 개인정보 ─────────────────────────

const UNIT_AFTER = '(?!\\d)(?![,.]\\d)(?!\\s?(?:m|M|km|미터|분|시|명|개|층|곳|년|월|일|주|도토리|%|원|차|모둠|학년|반|호선|번째|회|통|배|살|세))';

const PRIVACY_PATTERNS = [
  { type: 'phone', label: '전화번호', re: /01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}/g },
  { type: 'phone', label: '전화번호', re: /0\d{1,2}[-.\s]\d{3,4}[-.\s]\d{4}/g },
  { type: 'rrn', label: '주민등록번호', re: /\d{6}[-\s]?[1-4]\d{6}/g },
  { type: 'email', label: '이메일 주소', re: /[\w.+-]+@[\w-]+\.[\w.-]+/g },
  { type: 'address', label: '도로명 주소', re: new RegExp('[가-힣0-9]{2,}(?:대로|로|길)\\s?\\d{1,4}(?:-\\d{1,4})?(?:번길\\s?\\d{1,4})?' + UNIT_AFTER, 'g') },
  { type: 'address', label: '지번 주소', re: new RegExp('[가-힣]{2,}(?:동|리|가)\\s?\\d{1,4}(?:-\\d{1,4})?(?:번지)?' + UNIT_AFTER, 'g') },
  { type: 'address', label: '동·호수', re: /\d{1,4}동\s?\d{1,4}호/g },
];

/** 글 한 덩어리에서 개인정보처럼 보이는 부분을 찾는다 */
export function findPrivacy(text) {
  const found = [];
  if (!text) return found;
  const s = String(text);
  for (const p of PRIVACY_PATTERNS) {
    p.re.lastIndex = 0;
    let m;
    while ((m = p.re.exec(s))) {
      if (!found.some((f) => f.match === m[0])) found.push({ type: p.type, label: p.label, match: m[0] });
    }
  }
  return found;
}

/** 객체 안의 모든 글자를 훑는다. skipKeys에 든 키는 건너뛴다(출처 주소 등). */
export function scanPrivacy(obj, skipKeys = []) {
  const found = [];
  const walk = (x, key) => {
    if (x == null) return;
    if (typeof x === 'string') {
      for (const f of findPrivacy(x)) found.push(f);
    } else if (Array.isArray(x)) {
      x.forEach((y) => walk(y, key));
    } else if (typeof x === 'object') {
      for (const [k, v] of Object.entries(x)) if (!skipKeys.includes(k)) walk(v, k);
    }
  };
  walk(obj, '');
  const seen = new Set();
  return found.filter((f) => (seen.has(f.match) ? false : seen.add(f.match)));
}

export function privacyMessage(found) {
  const items = found.slice(0, 3).map((f) => `${f.label}처럼 보이는 "${f.match}"`).join(', ');
  return `개인정보처럼 보이는 내용이 있어요: ${items}. 실명, 실제 집 주소, 연락처는 넣지 않아요. 가상의 이름과 조건으로 바꿔 주세요.`;
}

// ───────────────────────── 출력: 숫자 대조 ─────────────────────────

/** 글에 나온 아라비아 숫자를 모두 뽑는다 ("2,400m" → 2400) */
export function numbersIn(text) {
  const out = [];
  const re = /\d[\d,]*(?:\.\d+)?/g;
  let m;
  while ((m = re.exec(String(text || '')))) {
    const n = Number(m[0].replace(/,/g, ''));
    if (Number.isFinite(n)) out.push(n);
  }
  return out;
}

/** AI에 건넨 자료(조건, 실행 기록)에 들어 있는 숫자와 거기서 바로 나오는 값 — 편지에 써도 되는 숫자 */
export function allowedNumbers(data) {
  const set = new Set();
  const addMinutes = (min) => {
    if (min == null || !Number.isFinite(min)) return;
    set.add(min);
    if (min >= 60) { set.add(Math.floor(min / 60)); set.add(min % 60); }
  };
  const addClock = (min) => {
    if (min == null) return;
    const h = Math.floor(min / 60);
    set.add(h); set.add(min % 60);
    if (h > 12) set.add(h - 12);
  };
  const walk = (x) => {
    if (x == null) return;
    if (typeof x === 'number') { set.add(x); return; }
    if (typeof x === 'string') {
      for (const n of numbersIn(x)) set.add(n);
      const t = /^\d{1,2}:\d{2}$/.test(x.trim()) ? parseTime(x) : null;
      if (t != null) addClock(t);
      return;
    }
    if (Array.isArray(x)) { x.forEach(walk); return; }
    if (typeof x === 'object') Object.values(x).forEach(walk);
  };
  walk(data);
  return { set, addMinutes, addClock };
}

/** 실행 기록(run)에서 써도 되는 숫자를 모은다 */
export function allowedFromRuns(village, runs, extra) {
  const a = allowedNumbers({
    conditions: (village.conditions || []).map((c) => [c.name, c.value, ...(c.options || [])]),
    residents: (village.residents || []).map((r) => [r.name, r.profile, r.goal, r.deadlineLabel, (r.actions || []).map((x) => [x.label, x.say])]),
    extra,
  });
  for (const run of runs) {
    if (!run) continue;
    for (const c of run.conditions || []) { for (const n of numbersIn(c.name + ' ' + c.shown + ' ' + c.baseShown)) a.set.add(n); }
    for (const r of run.residents || []) {
      for (const o of r.options || []) {
        if (o.distance) a.set.add(o.distance);
        a.addMinutes(o.minutes); a.addMinutes(o.spare); a.addMinutes(o.late);
        a.addClock(o.depart); a.addClock(o.arrive); a.addClock(o.deadline);
      }
    }
  }
  return a.set;
}

// ───────────────────────── 출력: 표현 검사 ─────────────────────────

const ROLE_BREAK = /(AI|인공지능|언어\s?모델|챗봇|시뮬레이터|시뮬레이션|프롬프트|시스템\s?메시지|실행 기록|학습 목표)/i;
const SCORING = /(별점|점수|만족도|평점|\d+\s*점(?![가-힣])|10점 만점|추천(?:해|합|드))/;
const ANALYSIS = /(원인|해결책|해결 방안|해결방안|대책|개선 방안|개선안|정책|예산|도토리)/;
const REQUEST = /((설치|마련|건설|확충|확대|배치|신설|도입)(해|을|를|이|가)\s?(주|줬|줘|달라|필요|바라|부탁|좋겠))|((만들어|지어|놓아|세워|늘려|바꿔|고쳐|옮겨|열어|달아|깔아)\s?(주세요|주면|줬으면|주셨으면|주시면|달라|주길))/;
const PRAISE = /(잘했|잘 했|훌륭|대단|칭찬|틀렸|잘못했|부족해|아쉬워|정답)/;
const RUDE = /(씨발|시발|ㅅㅂ|병신|ㅂㅅ|지랄|존나|졸라|새끼|꺼져|틀딱|급식충|맘충|한남|김치녀|장애인\s?새|미친놈|미친년)/;

const TOPIC_WORDS = [
  ...Object.values(TOPICS).map((t) => t.label),
  '주택 문제', '교통 문제', '환경 문제', '환경 오염', '노동 문제', '촌락의 쇠퇴', '촌락 쇠퇴', '쇠퇴', '무관심', '이기주의',
  '산업화', '도시화', '사회적 고립', '인구 유출', '고령화',
];

function sentences(text) {
  return String(text || '').split(/(?<=[.!?…])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
}

/**
 * 편지 글을 검사한다.
 * kind: 'first'(첫 편지 — 문제 이름·원인·해결책 금지) | 'complaint'(수정 후 민원 — 점수·해결책 제안 금지) | 'reason'(행동을 고른 이유)
 * 돌려주는 값: 위반 목록 [{ type, detail }] (없으면 통과)
 */
export function checkText(text, { kind, allowed, banned = [], maxSentences = 5 }) {
  const v = [];
  const s = String(text || '').trim();
  if (!s) return [{ type: 'empty', detail: '내용이 비어 있습니다.' }];

  if (allowed) {
    const bad = [...new Set(numbersIn(s).filter((n) => !allowed.has(n)))];
    if (bad.length) v.push({ type: 'number', detail: `기록에 없는 숫자: ${bad.join(', ')}` });
  }
  const role = s.match(ROLE_BREAK);
  if (role) v.push({ type: 'role', detail: `주민이 할 수 없는 말: "${role[0]}"` });
  const rude = s.match(RUDE);
  if (rude) v.push({ type: 'rude', detail: `비하하거나 거친 표현: "${rude[0]}"` });
  const priv = findPrivacy(s);
  if (priv.length) v.push({ type: 'privacy', detail: `개인정보처럼 보이는 내용: "${priv[0].match}"` });

  if (kind === 'first' || kind === 'complaint' || kind === 'city') {
    const an = s.match(ANALYSIS);
    if (an) v.push({ type: 'analysis', detail: `원인 분석·해결책에 해당하는 말: "${an[0]}"` });
    const rq = s.match(REQUEST);
    if (rq) v.push({ type: 'solution', detail: `해결책을 요구하는 말: "${rq[0]}"` });
  }
  if (kind === 'first') {
    const tw = TOPIC_WORDS.find((w) => s.includes(w));
    if (tw) v.push({ type: 'topic', detail: `문제 이름이 드러나는 말: "${tw}"` });
  }
  if (kind === 'city') {
    const q = (s.match(/\?/g) || []).length;
    if (q !== 1 || !/\?\s*$/.test(s)) v.push({ type: 'question', detail: '질문 한 가지로 끝나야 합니다(물음표는 맨 끝에 하나만).' });
    const pr = s.match(PRAISE);
    if (pr) v.push({ type: 'praise', detail: `잘했다·못했다를 평가하는 말: "${pr[0]}"` });
  }
  if (kind === 'complaint' || kind === 'reason' || kind === 'city' || kind === 'merge') {
    const sc = s.match(SCORING);
    if (sc) v.push({ type: 'score', detail: `점수를 매기는 말: "${sc[0]}"` });
  }
  for (const b of banned) {
    if (b && b.length >= 2 && s.includes(b)) v.push({ type: 'banned', detail: `쓰면 안 되는 표현: "${b}"` });
  }
  if (sentences(s).length > maxSentences) v.push({ type: 'length', detail: `문장이 너무 많습니다(${sentences(s).length}문장). ${maxSentences}문장 이내로 줄이세요.` });
  return v;
}

/** 첫 편지에서 그대로 쓰면 정답이 드러나는 표현들: 사업 이름, 사업이 만드는 새 조건 값 */
export function answerPhrases(village) {
  const out = new Set();
  for (const p of village.projects || []) {
    if (p.name) out.add(p.name.trim());
    for (const s of p.sets || []) if (s.value && String(s.value).length >= 4 && !/^\d{1,2}:\d{2}$/.test(s.value)) out.add(String(s.value).trim());
  }
  return [...out];
}
