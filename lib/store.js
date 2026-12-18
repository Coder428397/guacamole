// 저장소. Vercel에서는 Upstash Redis(REST)를, 로컬 개발과 시험에서는 메모리를 쓴다(수업용 아님).
// 문서는 key에 JSON 글로, 변경 번호는 key:rev에 둔다.
// 저장할 때 변경 번호를 비교해 다른 기기가 먼저 바꾼 문서를 덮어쓰지 않는다.

export const MAX_DOC_BYTES = 900_000;

export class StoreError extends Error {
  constructor(code) {
    super(`store: ${code}`);
    this.name = 'StoreError';
    this.code = code;
  }
}

// 변경 번호가 같을 때만 문서를 쓰고 번호를 올린다.
export const CAS_SCRIPT = [
  "local cur = tonumber(redis.call('GET', KEYS[2]) or '0')",
  'if cur ~= tonumber(ARGV[1]) then return {0, cur} end',
  'local nxt = cur + 1',
  "redis.call('SET', KEYS[1], ARGV[2])",
  "redis.call('SET', KEYS[2], tostring(nxt))",
  'return {1, nxt}',
].join('\n');

// 시도 횟수를 세고, 처음 셀 때 만료 시간을 정한다.
export const HIT_SCRIPT = [
  "local n = redis.call('INCR', KEYS[1])",
  "if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end",
  'return n',
].join('\n');

const revKey = (key) => `${key}:rev`;

function encode(doc) {
  const text = JSON.stringify(doc);
  if (Buffer.byteLength(text) > MAX_DOC_BYTES) throw new StoreError('too-big');
  return text;
}

function decode(text) {
  if (text == null) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new StoreError('corrupt');
  }
}

export function createMemoryStore() {
  const docs = new Map();
  const hits = new Map();
  const read = (key) => {
    const entry = docs.get(key);
    return entry ? { rev: entry.rev, doc: decode(entry.text) } : { rev: 0, doc: null };
  };
  return {
    mode: 'memory',
    async get(key) {
      return read(key);
    },
    async getMany(keys) {
      return keys.map(read);
    },
    async revs(keys) {
      return keys.map((key) => docs.get(key)?.rev ?? 0);
    },
    async peek(docKeys, revKeys) {
      return { docs: docKeys.map(read), revs: revKeys.map((key) => docs.get(key)?.rev ?? 0) };
    },
    async put(key, doc, expectRev) {
      const text = encode(doc);
      const cur = docs.get(key)?.rev ?? 0;
      if (cur !== expectRev) return { ok: false, rev: cur };
      docs.set(key, { rev: cur + 1, text });
      return { ok: true, rev: cur + 1 };
    },
    async del(keys) {
      for (const key of keys) docs.delete(key);
    },
    async hit(key, ttlSec) {
      const now = Date.now();
      const cur = hits.get(key);
      const entry = cur && cur.until > now ? cur : { n: 0, until: now + ttlSec * 1000 };
      entry.n += 1;
      hits.set(key, entry);
      return entry.n;
    },
  };
}

export function createUpstashStore({ url, token, fetchImpl = fetch, timeoutMs = 8000 }) {
  const base = url.replace(/\/+$/, '');
  async function call(command) {
    let res;
    try {
      res = await fetchImpl(base, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify(command),
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      throw new StoreError(err?.name === 'TimeoutError' ? 'timeout' : 'network');
    }
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (!res.ok) throw new StoreError(`http-${res.status}`);
    if (!data || typeof data !== 'object' || data.error || !('result' in data)) throw new StoreError('reply');
    return data.result;
  }
  const mget = (keys) => (keys.length ? call(['MGET', ...keys]) : Promise.resolve([]));
  const toRev = (value) => Number(value ?? 0) || 0;
  return {
    mode: 'upstash',
    async get(key) {
      const [text, rev] = await mget([key, revKey(key)]);
      return { rev: toRev(rev), doc: decode(text) };
    },
    async getMany(keys) {
      const flat = await mget(keys.flatMap((key) => [key, revKey(key)]));
      return keys.map((_, i) => ({ rev: toRev(flat[i * 2 + 1]), doc: decode(flat[i * 2]) }));
    },
    async revs(keys) {
      return (await mget(keys.map(revKey))).map(toRev);
    },
    // 문서 몇 개와 다른 문서의 변경 번호를 명령 한 번으로 읽는다. 화면 갱신 확인에 쓴다.
    async peek(docKeys, revKeys) {
      const flat = await mget([...docKeys.flatMap((key) => [key, revKey(key)]), ...revKeys.map(revKey)]);
      const n = docKeys.length * 2;
      return {
        docs: docKeys.map((_, i) => ({ rev: toRev(flat[i * 2 + 1]), doc: decode(flat[i * 2]) })),
        revs: flat.slice(n).map(toRev),
      };
    },
    async put(key, doc, expectRev) {
      const text = encode(doc);
      const [ok, rev] = await call(['EVAL', CAS_SCRIPT, '2', key, revKey(key), String(expectRev), text]);
      return { ok: Number(ok) === 1, rev: toRev(rev) };
    },
    async del(keys) {
      if (keys.length) await call(['DEL', ...keys.flatMap((key) => [key, revKey(key)])]);
    },
    async hit(key, ttlSec) {
      return Number(await call(['EVAL', HIT_SCRIPT, '1', key, String(ttlSec)]));
    },
  };
}

// 배포에 저장소가 없을 때. 아무것도 저장하지 않고 설정 안내를 띄운다.
function createMissingStore(reason) {
  const fail = async () => {
    throw new StoreError('missing');
  };
  return { mode: 'missing', reason, get: fail, getMany: fail, revs: fail, peek: fail, put: fail, del: fail, hit: fail };
}

export function storeSettings(env = process.env) {
  const pairs = [
    [env.UPSTASH_REDIS_REST_URL, env.UPSTASH_REDIS_REST_TOKEN],
    [env.KV_REST_API_URL, env.KV_REST_API_TOKEN],
  ].map(([u, t]) => [String(u ?? '').trim(), String(t ?? '').trim()]);
  const pair = pairs.find(([u, t]) => u && t) ?? pairs.find(([u, t]) => u || t);
  if (pair) {
    const [url, token] = pair;
    if (!url || !token) return { mode: 'missing', reason: 'partial' };
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return { mode: 'missing', reason: 'url' };
    }
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return { mode: 'missing', reason: 'url' };
    return { mode: 'upstash', url: `${parsed.origin}${parsed.pathname}`, token };
  }
  if (env.VERCEL) return { mode: 'missing', reason: 'none' };
  return { mode: 'memory' };
}

export const STORE_REASONS = {
  none: '배포 환경에 Upstash Redis가 연결되지 않았어요. README의 연결 방법을 따라 주세요.',
  partial: 'Upstash 주소와 토큰 가운데 하나가 비어 있어요.',
  url: 'Upstash 주소는 https로 시작해야 해요.',
};

export function createStore({ env = process.env, fetchImpl } = {}) {
  const settings = storeSettings(env);
  if (settings.mode === 'upstash') return createUpstashStore({ url: settings.url, token: settings.token, fetchImpl });
  if (settings.mode === 'memory') return createMemoryStore();
  return createMissingStore(settings.reason);
}

// 읽고, 고치고, 변경 번호가 그대로일 때 쓴다. 그 사이 다른 요청이 먼저 썼으면 다시 읽어서 고친다.
// fn이 undefined를 돌려주면 쓰지 않는다.
export async function update(store, key, fn, tries = 5) {
  for (let i = 0; i < tries; i += 1) {
    const { rev, doc } = await store.get(key);
    const next = await fn(doc, rev);
    if (next === undefined) return { rev, doc, changed: false };
    const result = await store.put(key, next, rev);
    if (result.ok) return { rev: result.rev, doc: next, changed: true };
  }
  throw new StoreError('busy');
}
