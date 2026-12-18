// AI 연결 — API 키는 서버에만 둔다(브라우저로 내려보내지 않는다).
// 어느 쪽이든 "지시문 + 자료 → JSON 한 개"만 주고받는다.
//
// 2026-12-19에 각 서비스의 공식 문서로 확인한 내용:
//  · GitHub Models는 2026-07-30에 완전히 종료되었다. 그래서 목록에서 뺐다.
//  · 비용 없이 쓸 수 있는 것: Gemini(무료 등급), Groq(무료 플랜), OpenRouter(:free 모델).
//  · Claude와 OpenAI는 무료 등급이 없다(최소 5달러 충전).
//  · 모델 이름은 자주 바뀐다. 연결이 안 되면 교사 화면의 '목록 불러오기'로 고른다.
import Anthropic from '@anthropic-ai/sdk';

export const PROVIDERS = {
  gemini: {
    label: 'Gemini (Google AI Studio) · 무료 등급', kind: 'gemini', free: true,
    model: 'gemini-3.5-flash-lite',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    keyPage: 'aistudio.google.com/api-keys',
    note: '카드 없이 무료 등급으로 시작해요. 만 18세 이상 개인 구글 계정이 필요하고, 무료 등급에 보낸 내용은 구글의 제품 개선에 쓰일 수 있어요.',
  },
  groq: {
    label: 'Groq · 무료 플랜', kind: 'openai', free: true,
    model: 'openai/gpt-oss-120b',
    baseUrl: 'https://api.groq.com/openai/v1',
    keyPage: 'console.groq.com/keys',
    note: '카드 없이 쓸 수 있지만 모델마다 하루 요청 수가 적어요(문서 기준 분당 10회 · 하루 100회).',
  },
  openrouter: {
    label: 'OpenRouter · 무료 모델(:free)', kind: 'openai', free: true,
    model: 'google/gemma-4-31b-it:free',
    baseUrl: 'https://openrouter.ai/api/v1',
    keyPage: 'openrouter.ai/keys',
    note: '이름이 :free로 끝나는 모델만 무료예요. 크레딧을 사지 않으면 하루 50회까지라 예비용으로 알맞아요.',
  },
  anthropic: {
    label: 'Claude (Anthropic) · 유료', kind: 'anthropic', free: false,
    model: 'claude-opus-5-5',
    keyPage: 'platform.claude.com/keys/api-keys',
    note: '무료 등급이 없어요(최소 5달러 충전). 비용을 줄이려면 모델 이름에 claude-haiku-5-5를 적어요.',
  },
  openai: {
    label: 'OpenAI · 유료', kind: 'openai', free: false,
    model: 'gpt-6-luna',
    baseUrl: 'https://api.openai.com/v1',
    keyPage: 'platform.openai.com/api-keys',
    note: '무료 등급이 없어요(최소 5달러 충전, 첫 키는 휴대폰 인증).',
  },
  custom: {
    label: 'OpenAI 호환 API (주소 직접 입력)', kind: 'openai', free: false,
    model: '',
    baseUrl: '',
    keyPage: '',
    note: 'Cloudflare Workers AI처럼 OpenAI 방식을 따르는 다른 서비스예요. API 주소와 모델 이름을 직접 적어요.',
  },
};

export const RETIRED_GITHUB = 'GitHub Models는 2026년 7월 30일에 종료되어 더는 쓸 수 없어요. GitHub 토큰 대신 Gemini 같은 다른 AI의 키를 넣어 주세요.';

export class AiError extends Error {
  constructor(kind, message, detail) {
    super(message);
    this.kind = kind;       // none | auth | model | rate | network | refusal | format | api
    this.detail = detail || '';
  }
}

/** 키 모양으로 어느 서비스의 키인지 짐작한다. 모르면 null (새 Gemini 키처럼 모양이 정해져 있지 않은 것도 있다). */
export function detectProvider(key) {
  const k = String(key || '').trim();
  if (!k) return null;
  if (k.startsWith('sk-ant-')) return 'anthropic';
  if (k.startsWith('sk-or-')) return 'openrouter';
  if (k.startsWith('gsk_')) return 'groq';
  if (k.startsWith('AIza')) return 'gemini';
  if (/^(ghp_|gho_|ghu_|ghs_|github_pat_)/.test(k)) return 'github';
  if (k.startsWith('sk-')) return 'openai';
  return null;
}

/** 저장된 설정(교사 화면에서 입력)과 환경 변수(.env)에서 연결 정보를 정한다. 교사 화면 입력이 우선. */
export function resolveConfig(secrets = {}) {
  const env = process.env;
  const saved = secrets.ai || {};
  const key = (saved.apiKey || env.AI_API_KEY || '').trim();
  // 교사 화면에서 '자동'으로 둔 것은 고르지 않은 것으로 보고 .env의 AI_PROVIDER를 따른다.
  let provider = ((saved.provider && saved.provider !== 'auto' ? saved.provider : env.AI_PROVIDER) || 'auto').trim().toLowerCase();
  let apiKey = key;
  const off = (reason) => ({ ready: false, provider: null, reason });

  if (provider === 'github') return off(RETIRED_GITHUB);
  if (provider === 'auto' || !PROVIDERS[provider]) {
    provider = detectProvider(key);
    if (provider === 'github') return off(RETIRED_GITHUB);
    if (!provider) {
      if (key) return off("키 모양만으로는 어느 AI의 키인지 알 수 없어요. 'AI 종류'를 직접 골라 주세요.");
      // 키를 따로 넣지 않았으면 흔히 쓰는 환경 변수를 살핀다.
      if (env.GEMINI_API_KEY || env.GOOGLE_API_KEY) { provider = 'gemini'; apiKey = env.GOOGLE_API_KEY || env.GEMINI_API_KEY; }
      else if (env.GROQ_API_KEY) { provider = 'groq'; apiKey = env.GROQ_API_KEY; }
      else if (env.OPENROUTER_API_KEY) { provider = 'openrouter'; apiKey = env.OPENROUTER_API_KEY; }
      else if (env.ANTHROPIC_API_KEY) { provider = 'anthropic'; apiKey = ''; }
      else if (env.OPENAI_API_KEY) { provider = 'openai'; apiKey = env.OPENAI_API_KEY; }
    }
  }
  if (!provider) return off('API 키가 아직 없어요.');

  const def = PROVIDERS[provider];
  const model = (saved.model || env.AI_MODEL || def.model).trim();
  // 주소를 직접 적는 것은 'OpenAI 호환 API'를 골랐을 때뿐이다. 나머지는 정해진 주소를 쓴다.
  const baseUrl = (provider === 'custom' ? (saved.baseUrl || env.AI_BASE_URL || '') : def.baseUrl || '').trim().replace(/\/+$/, '');
  const base = { provider, kind: def.kind, label: def.label, model, baseUrl, apiKey, source: saved.apiKey ? '교사 화면' : '.env' };
  if (provider === 'custom' && (!baseUrl || !model)) return { ...base, ready: false, reason: 'API 주소와 모델 이름을 적어 주세요.' };
  // Claude는 키를 비워 두면 SDK가 ANTHROPIC_API_KEY 또는 `ant auth login` 프로필을 찾는다.
  const ready = def.kind === 'anthropic' ? true : !!apiKey;
  return { ...base, ready, reason: ready ? '' : 'API 키가 아직 없어요.' };
}

export function maskKey(key) {
  const k = String(key || '');
  if (!k) return '';
  return k.length <= 10 ? '•'.repeat(k.length) : `${k.slice(0, 6)}…${k.slice(-4)}`;
}

function extractJson(text) {
  let s = String(text || '').trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new AiError('format', 'AI가 약속한 형식(JSON)으로 답하지 않았어요.', s.slice(0, 200));
  try {
    return JSON.parse(s.slice(a, b + 1));
  } catch {
    throw new AiError('format', 'AI가 약속한 형식(JSON)으로 답하지 않았어요.', s.slice(0, 200));
  }
}

// ───────────────────────── Claude (Anthropic SDK) ─────────────────────────

function anthropicClient(cfg) {
  const opts = { timeout: 60_000, maxRetries: 1 };
  return cfg.apiKey ? new Anthropic({ ...opts, apiKey: cfg.apiKey }) : new Anthropic(opts);
}

async function callAnthropic(cfg, { system, user, schema }) {
  const client = anthropicClient(cfg);
  const base = { model: cfg.model, max_tokens: 16000, system, messages: [{ role: 'user', content: user }] };
  // 생각은 모델이 알아서 하고(adaptive), 짧은 글이라 effort는 낮게 둔다. 답은 JSON 스키마로 받는다.
  const structured = { ...base, output_config: { effort: 'low', format: { type: 'json_schema', schema } } };
  const attempts = [
    // 안전 분류기가 요청을 거절하면 Anthropic이 권장하는 대체 모델로 서버에서 이어 준다.
    () => client.beta.messages.create({ ...structured, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }),
    () => client.messages.create(structured),
    () => client.messages.create(base), // 구조화 출력·effort를 받지 않는 모델을 고른 경우
  ];
  let res;
  let lastBad;
  for (const attempt of attempts) {
    try {
      res = await attempt();
      break;
    } catch (e) {
      if (e instanceof Anthropic.BadRequestError) { lastBad = e; continue; }
      if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
        throw new AiError('auth', 'Claude API 키가 올바르지 않거나 권한이 없어요.', e.message);
      }
      if (e instanceof Anthropic.NotFoundError) throw new AiError('model', `모델 이름 '${cfg.model}'을 찾을 수 없어요.`, e.message);
      if (e instanceof Anthropic.RateLimitError) throw new AiError('rate', '요청이 너무 많아요. 잠시 뒤에 다시 해 주세요.', e.message);
      if (e instanceof Anthropic.APIConnectionError) throw new AiError('network', 'AI 서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.', e.message);
      if (e instanceof Anthropic.APIError) throw new AiError('api', `AI 서버 오류(${e.status ?? '?'})가 났어요.`, e.message);
      throw new AiError('none', 'Claude에 로그인되어 있지 않아요. API 키를 넣어 주세요.', String(e && e.message));
    }
  }
  if (!res) throw new AiError('api', 'AI가 요청을 받아들이지 않았어요. 크레딧이 남아 있는지도 확인해 주세요.', lastBad ? lastBad.message : '');
  if (res.stop_reason === 'refusal') {
    throw new AiError('refusal', 'AI가 이 요청에 답하지 않기로 했어요.', res.stop_details ? String(res.stop_details.category || '') : '');
  }
  if (res.stop_reason === 'max_tokens') throw new AiError('format', 'AI의 답이 중간에 끊겼어요.');
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return { data: extractJson(text), model: res.model || cfg.model };
}

// ───────────────────────── 공통 HTTP ─────────────────────────

async function httpJson(url, { method = 'POST', headers = {}, body, timeoutMs = 45_000 } = {}) {
  let res;
  const send = () => fetch(url, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs),
  });
  try {
    res = await send();
  } catch (first) {
    // 연결이 순간적으로 끊기는 일이 있어서, 잠깐 쉬었다가 두 번까지 다시 보낸다.
    let lastError = first;
    for (const pause of [700, 2000]) {
      await new Promise((resolve) => setTimeout(resolve, pause));
      try { res = await send(); lastError = null; break; } catch (again) { lastError = again; }
    }
    if (lastError) {
      const cause = lastError && lastError.cause ? ` (${lastError.cause.code || lastError.cause.message || ''})` : '';
      throw new AiError('network', 'AI 서버에 연결하지 못했어요. 인터넷 연결과 API 주소를 확인해 주세요.', String(lastError && lastError.message) + cause);
    }
  }
  const raw = await res.text();
  let json = null;
  try { json = raw ? JSON.parse(raw) : null; } catch { /* JSON이 아닌 본문 */ }
  return { status: res.status, ok: res.ok, json, raw, retryAfter: res.headers.get('retry-after') };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 무료 등급은 분당 요청 수가 적다. 429(한도 초과)를 받으면 서비스가 알려 준 시간만큼 기다렸다가 한 번만 다시 보낸다.
 * 크레딧이 없어서 나는 429는 기다려도 소용없으므로 바로 돌려준다.
 */
async function sendPatiently(url, opts) {
  let r = await httpJson(url, opts);
  // 서버가 잠깐 바쁘다고 답하면(500번대) 조금 쉬었다가 두 번까지 다시 보낸다.
  for (const pause of [1500, 3500]) {
    if (r.status < 500) break;
    await sleep(pause);
    r = await httpJson(url, opts);
  }
  if (r.status !== 429 || /insufficient_quota|credit|billing/i.test(errorLine(r))) return r;
  let wait = Number(r.retryAfter);
  if (!Number.isFinite(wait) || wait <= 0) {
    const m = JSON.stringify(r.json || '').match(/"retryDelay":\s*"(\d+(?:\.\d+)?)s"/);
    wait = m ? Number(m[1]) : 8;
  }
  if (wait > 30) return r; // 하루 한도처럼 오래 기다려야 하는 경우는 기다리지 않는다
  await sleep((wait + 1) * 1000);
  r = await httpJson(url, opts);
  return r;
}

/** 서비스가 돌려준 오류에서 사람이 읽을 한 줄을 뽑는다 */
function errorLine(r) {
  const e = r.json && r.json.error;
  const msg = e ? (typeof e === 'string' ? e : e.message || e.code || '') : '';
  return String(msg || r.raw || '').replace(/\s+/g, ' ').slice(0, 300);
}

function httpError(r, model) {
  const detail = errorLine(r);
  const s = r.status;
  if (s === 401 || s === 403) return new AiError('auth', 'API 키가 올바르지 않거나 이 키로는 쓸 수 없어요.', detail);
  if (s === 402 || /insufficient_quota|credit|billing/i.test(detail)) return new AiError('rate', '이 키에는 쓸 수 있는 크레딧이 없어요. 무료로 쓸 수 있는 모델인지 확인해 주세요.', detail);
  if (s === 404) return new AiError('model', `모델 이름 '${model}'을 찾을 수 없어요. '목록 불러오기'로 골라 주세요.`, detail);
  if (s === 429) return new AiError('rate', '무료 한도나 분당 요청 수를 넘었어요. 1분쯤 뒤에 다시 해 주세요.', detail);
  return new AiError('api', `AI 서버 오류(${s})가 났어요.`, detail);
}

// ───────────────────────── Gemini ─────────────────────────

function geminiError(r, model) {
  const detail = errorLine(r);
  const status = (r.json && r.json.error && r.json.error.status) || '';
  const reasons = JSON.stringify((r.json && r.json.error && r.json.error.details) || '');
  if (/API_KEY_INVALID/.test(reasons) || /API key not valid/i.test(detail)) return new AiError('auth', 'Gemini API 키가 올바르지 않아요. 키를 다시 복사해 붙여 넣어 주세요.', detail);
  if (/FREE_TIER_VERIFICATION_REQUIRED/.test(reasons + detail)) {
    return new AiError('auth', 'Google AI Studio에서 프로젝트 확인이 필요해요. AI Studio의 Projects에서 "Verify project"를 눌러 휴대폰으로 QR을 찍어 주세요.', detail);
  }
  if (/prepayment credits|credits are depleted|billing/i.test(detail)) {
    return new AiError('rate', '이 키의 프로젝트는 유료(선불) 상태인데 남은 크레딧이 없어요. AI Studio의 Projects에서 무료 등급 프로젝트의 키를 새로 만들어 넣어 주세요.', detail);
  }
  if (r.status === 401) return new AiError('auth', '방금 만든 키는 1분쯤 지나야 켜져요. 잠시 뒤에 다시 눌러 주세요. 계속 안 되면 키를 확인해 주세요.', detail);
  if (r.status === 403) return new AiError('auth', '이 키로는 Gemini API를 쓸 수 없어요. 오래된 키라면 AI Studio에서 새 키를 만들어 주세요.', detail);
  if (r.status === 404) return new AiError('model', `모델 이름 '${model}'을 찾을 수 없어요. '목록 불러오기'로 골라 주세요.`, detail);
  if (r.status === 429 || status === 'RESOURCE_EXHAUSTED') return new AiError('rate', 'Gemini 무료 한도를 넘었어요. 1분쯤 뒤에 다시 하거나 다른 모델을 골라 주세요.', detail);
  return new AiError('api', `Gemini 서버 오류(${r.status})가 났어요.`, detail);
}

async function callGemini(cfg, { system, user }) {
  const url = `${cfg.baseUrl}/models/${encodeURIComponent(cfg.model)}:generateContent`;
  const r = await sendPatiently(url, {
    headers: { 'x-goog-api-key': cfg.apiKey },
    body: {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: { responseMimeType: 'application/json' },
    },
  });
  if (!r.ok) throw geminiError(r, cfg.model);
  const feedback = r.json && r.json.promptFeedback;
  if (feedback && feedback.blockReason) throw new AiError('refusal', 'AI가 이 요청에 답하지 않기로 했어요.', String(feedback.blockReason));
  const cand = r.json && r.json.candidates && r.json.candidates[0];
  if (!cand) throw new AiError('format', 'AI가 답을 보내지 않았어요.', r.raw.slice(0, 200));
  const reason = String(cand.finishReason || '');
  if (reason === 'MAX_TOKENS') throw new AiError('format', 'AI의 답이 중간에 끊겼어요.');
  // STOP이 아닌 다른 까닭(SAFETY, PROHIBITED_CONTENT, BLOCKLIST, RECITATION, SPII, LANGUAGE, OTHER …)은 답하지 않은 것으로 본다.
  if (reason && reason !== 'STOP' && reason !== 'FINISH_REASON_UNSPECIFIED') throw new AiError('refusal', 'AI가 이 요청에 답하지 않기로 했어요.', reason);
  const text = ((cand.content && cand.content.parts) || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
  return { data: extractJson(text), model: (r.json && r.json.modelVersion) || cfg.model };
}

// ───────────────────────── OpenAI 방식 (Groq · OpenRouter · OpenAI · 그 밖) ─────────────────────────

async function callOpenAiLike(cfg, { system, user }) {
  const url = `${cfg.baseUrl}/chat/completions`;
  const headers = { authorization: `Bearer ${cfg.apiKey}` };
  const messages = [{ role: 'system', content: system }, { role: 'user', content: user }];
  let r = await sendPatiently(url, { headers, body: { model: cfg.model, messages, response_format: { type: 'json_object' } } });
  // JSON 모드를 받지 않는 모델이면 지시문만으로 한 번 더 한다(지시문이 JSON 한 개만 내라고 이미 말한다).
  if (r.status === 400 || r.status === 422) r = await sendPatiently(url, { headers, body: { model: cfg.model, messages } });
  if (!r.ok) throw httpError(r, cfg.model);
  const choice = r.json && r.json.choices && r.json.choices[0];
  if (!choice) throw new AiError('format', 'AI가 답을 보내지 않았어요. API 주소가 맞는지 확인해 주세요.', r.raw.slice(0, 200));
  if (choice.finish_reason === 'content_filter' || (choice.message && choice.message.refusal)) {
    throw new AiError('refusal', 'AI가 이 요청에 답하지 않기로 했어요.', String(choice.message && choice.message.refusal));
  }
  if (choice.finish_reason === 'length') throw new AiError('format', 'AI의 답이 중간에 끊겼어요.');
  return { data: extractJson(choice.message && choice.message.content), model: (r.json && r.json.model) || cfg.model };
}

// ───────────────────────── 공통 진입점 ─────────────────────────

// 다섯 모둠이 한꺼번에 눌러도 AI 호출은 두 개씩만 나가도록 줄을 세운다 (무료 등급의 분당 한도를 아끼려고).
const MAX_AT_ONCE = 2;
let running = 0;
const waiting = [];
async function takeTurn() {
  if (running >= MAX_AT_ONCE) await new Promise((resolve) => waiting.push(resolve));
  running++;
}
function endTurn() {
  running--;
  const next = waiting.shift();
  if (next) next();
}

/** 지시문과 자료를 보내고 JSON 한 개를 받는다 */
export async function callModel(cfg, req) {
  if (!cfg || !cfg.ready) throw new AiError('none', (cfg && cfg.reason) || 'AI가 연결되어 있지 않아요.');
  await takeTurn();
  const t0 = Date.now();
  try {
    let out;
    if (cfg.kind === 'anthropic') out = await callAnthropic(cfg, req);
    else if (cfg.kind === 'gemini') out = await callGemini(cfg, req);
    else out = await callOpenAiLike(cfg, req);
    return { ...out, ms: Date.now() - t0, provider: cfg.provider };
  } finally {
    endTurn();
  }
}

/** 이 키로 쓸 수 있는 모델 이름 목록 (교사 화면의 '목록 불러오기') */
export async function listModels(cfg) {
  if (!cfg || !cfg.ready) throw new AiError('none', (cfg && cfg.reason) || 'API 키가 아직 없어요.');
  if (cfg.kind === 'anthropic') {
    const client = anthropicClient(cfg);
    const ids = [];
    try {
      for await (const m of client.models.list()) ids.push(m.id);
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new AiError('auth', 'Claude API 키가 올바르지 않아요.', e.message);
      throw new AiError('api', '모델 목록을 가져오지 못했어요.', String(e && e.message));
    }
    return ids;
  }
  if (cfg.kind === 'gemini') {
    const r = await httpJson(`${cfg.baseUrl}/models?pageSize=200`, { method: 'GET', headers: { 'x-goog-api-key': cfg.apiKey } });
    if (!r.ok) throw geminiError(r, cfg.model);
    return ((r.json && r.json.models) || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//, ''));
  }
  const r = await httpJson(`${cfg.baseUrl}/models`, { method: 'GET', headers: { authorization: `Bearer ${cfg.apiKey}` } });
  if (!r.ok) throw httpError(r, cfg.model);
  const ids = ((r.json && r.json.data) || []).map((m) => m.id).filter(Boolean);
  // OpenRouter는 무료 모델(:free)을 앞에 둔다
  return cfg.provider === 'openrouter' ? [...ids.filter((id) => id.endsWith(':free')), ...ids.filter((id) => !id.endsWith(':free'))] : ids;
}
