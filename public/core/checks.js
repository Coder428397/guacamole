// 편지 점검 규칙. 학생 화면과 서버가 같은 규칙을 쓴다.
export const LIMITS = {
  first: { min: 2, max: 5, chars: 320 },
  resident: { min: 3, max: 7, chars: 480 },
  // AI 주민이 행동을 고른 이유
  why: { min: 1, max: 2, chars: 120 },
};

const POLITE_END = /(요|니다|니까|죠)[.!?…~"'”’)\s]*$/;
const BANMAL = /(^|[\s"'“‘(])(나는|내가|나도|나를|난|내)(?=[\s,.!?…]|$)/;
const SOLUTION = /(?:(?:설치|마련|개방|운영|확대|건설|정비)(?:해|하여|해서)?|만들어|지어|늘려|놓아|세워|바꿔|옮겨|열어|달아|고쳐)\s?(?:주세요|주시면|줬으면|주었으면|주실|달라)/;
const SCORE = /(점수|별점|만족도|추천|정답|해결책)/;
const FEEL = '(기뻐했|기뻐해|좋아했|좋아해요|좋아할|슬퍼했|슬퍼해|속상해했|속상해해|힘들어했|힘들어해|느꼈|생각했|외로워했|외로워해|만족했|만족해)';
const UNITS = '(?:km|m|kg|분|시|명|상자|번|일|개|층|도토리|원|살|%|미터|킬로|시간|년|월|주|가구|곳|대|권|통|장|톤|배|차|호선|마리|그루|잔|병|봉지|도)';
// 숫자 바로 뒤에 조사나 단위가 오면 주소가 아니라 수량으로 본다(예: '경사로 14를', '버스로 3상자').
const ROAD = new RegExp(`[가-힣]+(?:대로|로|길)\\s?\\d{1,4}(?:-\\d+)?(?=$|[\\s,.)\\]])(?!\\s?${UNITS})`);
const LOT = new RegExp(`[가-힣]+(?:동|읍|면|리)\\s?\\d+-\\d+(?![\\d-])(?!\\s?${UNITS})`);
// 숫자 사이의 띄어쓰기·점·괄호·하이픈만 건너뛴다. 기록지에 적은 측정값 목록('102 91 48 45')을 전화번호로 보지 않게 한다.
const SEP = '[\\s.()·-]*';
const PHONE = new RegExp(`(?<!\\d)(?:\\+\\s?82${SEP}0?|0)\\d{1,2}${SEP}\\d{3,4}${SEP}\\d{4}(?!\\d)`);
const RRN = /(?<!\d)\d{6}\s?[-–]?\s?[1-8]\d{6}(?!\d)/;
const HURT = /병신|븅신|장애자|애자(?!일)|절름발이|벙어리|귀머거리|앉은뱅이|정신병자|틀딱|노인네|급식충|맘충|한남충|김치녀|짱깨|쪽바리|깜둥이|촌놈|시골뜨기|씨발|시발(?!점)|ㅅㅂ|존나|좆|미친놈|미친년|개새/;

const PRIVACY = [
  { what: '전화번호', test: (t) => PHONE.test(t) },
  { what: '주민등록번호', test: (t) => RRN.test(t) },
  { what: '이메일', test: (t) => /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.test(t) },
  { what: '도로명 주소', test: (t) => ROAD.test(t) },
  { what: '지번 주소', test: (t) => LOT.test(t) },
  { what: '아파트 동·호수', test: (t) => /\d+동\s?\d+호/.test(t) },
];

function escapeRe(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function clip(text, n = 24) {
  return text.length > n ? `${text.slice(0, n)}…` : text;
}

function flatten(value) {
  if (value == null) return '';
  if (typeof value === 'object') return Object.values(value).map(flatten).join('\n');
  return String(value);
}

export function sentences(text) {
  return String(text ?? '')
    .split(/(?<=[.!?…])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function numbersIn(text) {
  return [...String(text ?? '').matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0]);
}

// 개인정보와 상처 주는 말. 학생이 쓰는 모든 칸에 쓴다.
export function privacyIssues(value) {
  const text = flatten(value).normalize('NFKC').replace(/\p{Cf}/gu, '');
  const issues = [];
  const found = PRIVACY.filter((rule) => rule.test(text)).map((rule) => rule.what);
  if (found.length) issues.push({ code: 'privacy', level: 'block', message: `${found.join(', ')}처럼 보이는 내용은 빼 주세요.` });
  if (HURT.test(text)) issues.push({ code: 'hurt', level: 'block', message: '누군가를 낮추거나 상처를 줄 수 있는 말은 빼 주세요.' });
  return issues;
}

export function blocking(issues) {
  return issues.filter((issue) => issue.level === 'block');
}

// kind: 'first'(첫 편지) | 'resident'(주민 편지) | 'why'(행동을 고른 이유)
// source: 입력·조건·실행 기록을 모은 글. 편지의 숫자는 여기에 있어야 한다.
export function checkLetter(text, ctx = {}) {
  const kind = Object.hasOwn(LIMITS, ctx.kind ?? '') ? ctx.kind : 'first';
  const limit = LIMITS[kind];
  const body = String(text ?? '').trim();
  const issues = [];
  const add = (code, message, level = 'fix') => {
    if (!issues.some((i) => i.code === code)) issues.push({ code, message, level });
  };
  if (!body) {
    add('empty', '편지 내용이 비어 있어요.');
    return issues;
  }
  issues.push(...privacyIssues(body));
  const list = sentences(body);
  if (list.length < limit.min) add('short', `문장을 ${limit.min}개 이상 써 주세요.`);
  if (list.length > limit.max) add('long', `문장을 ${limit.max}개 안으로 줄여 주세요.`);
  if (body.length > limit.chars) add('chars', `${limit.chars}자 안으로 줄여 주세요. 지금 ${body.length}자예요.`);
  const plain = list.find((s) => !POLITE_END.test(s));
  if (plain) add('polite', `존댓말로 끝나지 않는 문장이 있어요: "${clip(plain)}"`);
  if (BANMAL.test(body)) add('pronoun', "'나', '내' 대신 '저', '제'를 써 주세요.");
  if (SOLUTION.test(body)) add('solution', '무엇을 만들거나 바꿔 달라는 말 대신 겪은 일을 써 주세요.');
  const score = body.match(SCORE);
  if (score) add('score', `'${score[0]}'처럼 평가하는 말은 빼 주세요.`);
  if (/https?:\/\/|www\./i.test(body)) add('link', '편지에는 인터넷 주소를 넣지 않아요.');
  const banned = (ctx.banned ?? []).find((word) => word && body.includes(word));
  if (banned) add('banned', `'${banned}'처럼 문제 이름이나 마을을 알려 주는 말은 빼 주세요.`);
  const keyword = (ctx.keywords ?? []).find((word) => word && body.includes(word));
  if (keyword) add('keyword', `'${keyword}'처럼 해결 방법을 떠올리게 하는 말은 빼 주세요.`);
  if (ctx.source != null) {
    const known = new Set(numbersIn(ctx.source));
    const extra = [...new Set(numbersIn(body))].filter((n) => !known.has(n));
    if (extra.length) add('number', `${kind === 'first' ? '입력' : '실행 기록'}에 없는 숫자가 있어요: ${extra.join(', ')}`);
  }
  const other = (ctx.neighbors ?? []).find((name) => name && new RegExp(`${escapeRe(name)}[^.!?\\n]{0,15}${FEEL}`).test(body));
  if (other) add('others', `${other}의 마음을 대신 말하지 말고 직접 본 일만 써 주세요.`);
  if (kind === 'first' && !/도와|도움/.test(body)) add('help', '도움을 부탁하는 문장을 한 문장 넣어 주세요.');
  return issues;
}

// AI가 붙인 인사말, 서명, 따옴표, 마크다운을 걷어 내고 본문만 남긴다.
export function stripFrame(text) {
  let lines = String(text ?? '')
    .replace(/```[a-z]*/gi, '')
    .split('\n')
    .map((line) => line.trim().replace(/^[-*>#]+\s*/, '').replace(/^(편지|본문|답)\s*[:：]\s*/, ''))
    .filter(Boolean);
  if (lines.length > 1 && /^.{0,24}(에게|께|안녕하세요)[,!.\s]*$/.test(lines[0])) lines = lines.slice(1);
  const last = lines.at(-1) ?? '';
  if (lines.length > 1 && last.length <= 24 && !/[.!?…]$/.test(last) && /(드림|올림|씀|보냄|가)$/.test(last)) lines = lines.slice(0, -1);
  return lines.join(' ').replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').replace(/\s+/g, ' ').trim();
}

// 도움을 부탁하는 문장이 없으면 마지막에 붙인다.
export function ensureHelp(body, helpSentence) {
  const text = String(body ?? '').trim();
  if (!helpSentence || /도와|도움/.test(text)) return text;
  return `${text} ${helpSentence}`.trim();
}
