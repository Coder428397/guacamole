// Chat Completions 호환 API 연결. 꺼져 있거나 설정이 모자라면 호출하지 않는다.
// 보낸 글과 받은 글은 로그에 남기지 않는다.

export class LlmError extends Error {
  constructor(code) {
    super(code);
    this.name = 'LlmError';
    this.code = code;
  }

  // 키나 주소가 틀린 경우처럼 다시 보내도 소용없는 오류
  get permanent() {
    const m = /^http-(\d+)$/.exec(this.code);
    if (m) {
      const status = Number(m[1]);
      return status >= 400 && status < 500 && status !== 408 && status !== 429;
    }
    return this.code === 'off';
  }
}

function intIn(value, min, max, fallback) {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export function llmSettings(env = process.env) {
  if (String(env.ENABLE_FREE_LLM ?? '').trim().toLowerCase() !== 'true') return { enabled: false, reason: 'off' };
  const url = String(env.LLM_URL ?? '').trim();
  const model = String(env.LLM_MODEL ?? '').trim();
  const key = String(env.LLM_API_KEY ?? '').trim();
  if (!url || !model || !key) return { enabled: false, reason: 'missing' };
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { enabled: false, reason: 'url' };
  }
  if (parsed.protocol !== 'https:') return { enabled: false, reason: 'https' };
  if (parsed.username || parsed.password) return { enabled: false, reason: 'url' };
  return {
    enabled: true,
    reason: null,
    url: parsed.href,
    model,
    key,
    timeoutMs: intIn(env.LLM_TIMEOUT_MS, 2000, 60000, 15000),
    budgetMs: intIn(env.AI_REQUEST_BUDGET_MS, 5000, 240000, 40000),
  };
}

export const LLM_REASONS = {
  off: 'AI 주민 연결이 꺼져 있어요(ENABLE_FREE_LLM=false). 예시 편지와 목표 규칙으로 진행해요.',
  missing: 'LLM_URL, LLM_MODEL, LLM_API_KEY 중 비어 있는 값이 있어요.',
  url: 'LLM_URL을 주소로 읽을 수 없어요.',
  https: 'LLM_URL은 https 주소여야 해요.',
};

// 생각 과정(<think>)을 함께 돌려주는 모델이 있어 걷어 낸다.
export function cleanContent(text) {
  return String(text ?? '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^[\s\S]*<\/think>/i, '')
    .trim();
}

export function createLlm({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const s = llmSettings(env);
  return {
    enabled: s.enabled,
    reason: s.reason,
    model: s.enabled ? s.model : null,
    timeoutMs: s.timeoutMs ?? 15000,
    budgetMs: s.budgetMs ?? 40000,

    async chat(messages, { temperature = 0.6, maxTokens = 600, timeoutMs } = {}) {
      if (!s.enabled) throw new LlmError('off');
      const limit = Math.max(1000, Math.min(timeoutMs ?? s.timeoutMs, s.timeoutMs));
      let res;
      try {
        res = await fetchImpl(s.url, {
          method: 'POST',
          redirect: 'error',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
            authorization: `Bearer ${s.key}`,
          },
          body: JSON.stringify({ model: s.model, messages, temperature, max_tokens: maxTokens, stream: false }),
          signal: AbortSignal.timeout(limit),
        });
      } catch (err) {
        throw new LlmError(err?.name === 'TimeoutError' || err?.name === 'AbortError' ? 'timeout' : 'network');
      }
      if (!res.ok) {
        await res.body?.cancel?.().catch(() => {});
        throw new LlmError(`http-${res.status}`);
      }
      let data;
      try {
        data = await res.json();
      } catch {
        throw new LlmError('json');
      }
      const content = cleanContent(data?.choices?.[0]?.message?.content);
      if (!content) throw new LlmError('empty');
      return content.slice(0, 4000);
    },
  };
}
