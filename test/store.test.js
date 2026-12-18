import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createMemoryStore,
  createUpstashStore,
  createStore,
  storeSettings,
  update,
  StoreError,
  CAS_SCRIPT,
  HIT_SCRIPT,
  MAX_DOC_BYTES,
} from '../lib/store.js';

// Upstash REST를 흉내 내는 가짜 서버. 요청 형식을 확인하고, 두 Lua 스크립트는 같은 뜻의 JS로 실행한다.
function fakeUpstash({ token = 'tok' } = {}) {
  const data = new Map();
  const ttl = new Map();
  const requests = [];
  const run = (cmd) => {
    const [name, ...args] = cmd;
    switch (name) {
      case 'MGET':
        return args.map((k) => data.get(k) ?? null);
      case 'DEL': {
        let n = 0;
        for (const k of args) n += data.delete(k) ? 1 : 0;
        return n;
      }
      case 'EVAL': {
        const [script, numkeys, ...rest] = args;
        assert.equal(typeof numkeys, 'string');
        const keys = rest.slice(0, Number(numkeys));
        const argv = rest.slice(Number(numkeys));
        if (script === CAS_SCRIPT) {
          const cur = Number(data.get(keys[1]) ?? '0');
          if (cur !== Number(argv[0])) return [0, cur];
          data.set(keys[0], argv[1]);
          data.set(keys[1], String(cur + 1));
          return [1, cur + 1];
        }
        if (script === HIT_SCRIPT) {
          const n = Number(data.get(keys[0]) ?? '0') + 1;
          data.set(keys[0], String(n));
          if (n === 1) ttl.set(keys[0], Number(argv[0]));
          return n;
        }
        throw new Error('모르는 스크립트');
      }
      default:
        throw new Error(`지원하지 않는 명령 ${name}`);
    }
  };
  const fetchImpl = async (url, init) => {
    requests.push({ url, init });
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'error');
    if (init.headers.authorization !== `Bearer ${token}`) return Response.json({ error: 'WRONGPASS' }, { status: 401 });
    const cmd = JSON.parse(init.body);
    assert.ok(Array.isArray(cmd) && cmd.every((part) => typeof part === 'string'), '명령은 글자 배열');
    try {
      return Response.json({ result: run(cmd) });
    } catch (err) {
      return Response.json({ error: err.message }, { status: 400 });
    }
  };
  return { data, ttl, requests, fetchImpl };
}

const makers = {
  memory: () => ({ store: createMemoryStore() }),
  upstash: () => {
    const fake = fakeUpstash();
    return { store: createUpstashStore({ url: 'https://demo.upstash.io/', token: 'tok', fetchImpl: fake.fetchImpl }), fake };
  },
};

for (const [name, make] of Object.entries(makers)) {
  test(`${name}: 변경 번호가 같을 때만 저장한다`, async () => {
    const { store, fake } = make();
    assert.deepEqual(await store.get('mmc:a'), { rev: 0, doc: null });
    assert.deepEqual(await store.put('mmc:a', { 이름: '나루', n: 1 }, 0), { ok: true, rev: 1 });
    assert.deepEqual(await store.put('mmc:a', { n: 2 }, 0), { ok: false, rev: 1 });
    assert.deepEqual(await store.get('mmc:a'), { rev: 1, doc: { 이름: '나루', n: 1 } });
    assert.deepEqual(await store.put('mmc:a', { n: 3 }, 1), { ok: true, rev: 2 });
    await store.put('mmc:b', ['x'], 0);
    assert.deepEqual(await store.getMany(['mmc:a', 'mmc:none', 'mmc:b']), [
      { rev: 2, doc: { n: 3 } },
      { rev: 0, doc: null },
      { rev: 1, doc: ['x'] },
    ]);
    assert.deepEqual(await store.revs(['mmc:a', 'mmc:b', 'mmc:none']), [2, 1, 0]);
    assert.deepEqual(await store.peek(['mmc:b'], ['mmc:a', 'mmc:none']), { docs: [{ rev: 1, doc: ['x'] }], revs: [2, 0] });
    if (fake) assert.deepEqual(JSON.parse(fake.requests.at(-1).init.body), ['MGET', 'mmc:b', 'mmc:b:rev', 'mmc:a:rev', 'mmc:none:rev']);
    assert.deepEqual(await store.getMany([]), []);
    await store.del(['mmc:a']);
    assert.deepEqual(await store.get('mmc:a'), { rev: 0, doc: null });
    assert.deepEqual(await store.revs(['mmc:b']), [1]);
  });

  test(`${name}: 시도 횟수를 센다`, async () => {
    const { store, fake } = make();
    assert.equal(await store.hit('mmc:rl:1.2.3.4', 600), 1);
    assert.equal(await store.hit('mmc:rl:1.2.3.4', 600), 2);
    if (fake) assert.equal(fake.ttl.get('mmc:rl:1.2.3.4'), 600);
  });

  test(`${name}: 동시에 고치면 다시 읽어서 고친다`, async () => {
    const { store } = make();
    await store.put('mmc:c', { list: [] }, 0);
    let first = true;
    const result = await update(store, 'mmc:c', async (doc) => {
      if (first) {
        first = false;
        // 이 요청이 읽은 뒤 다른 기기가 먼저 저장했다.
        const other = await store.get('mmc:c');
        await store.put('mmc:c', { list: [...other.doc.list, '다른 기기'] }, other.rev);
      }
      return { list: [...doc.list, '이 기기'] };
    });
    assert.equal(result.changed, true);
    assert.deepEqual((await store.get('mmc:c')).doc.list, ['다른 기기', '이 기기']);
    const same = await update(store, 'mmc:c', () => undefined);
    assert.equal(same.changed, false);
  });

  test(`${name}: 너무 큰 문서는 저장하지 않는다`, async () => {
    const { store } = make();
    await assert.rejects(store.put('mmc:big', { text: 'ㄱ'.repeat(MAX_DOC_BYTES / 2) }, 0), (err) => err.code === 'too-big');
  });
}

test('upstash: 주소 끝의 / 를 떼고, 한 번에 한 명령만 보낸다', async () => {
  const fake = fakeUpstash();
  const store = createUpstashStore({ url: 'https://demo.upstash.io/', token: 'tok', fetchImpl: fake.fetchImpl });
  await store.getMany(['a', 'b', 'c']);
  assert.equal(fake.requests.length, 1);
  assert.equal(fake.requests[0].url, 'https://demo.upstash.io');
  assert.deepEqual(JSON.parse(fake.requests[0].init.body), ['MGET', 'a', 'a:rev', 'b', 'b:rev', 'c', 'c:rev']);
});

test('upstash: 토큰이 틀리거나 연결이 끊기면 StoreError', async () => {
  const fake = fakeUpstash({ token: 'other' });
  const store = createUpstashStore({ url: 'https://demo.upstash.io', token: 'tok', fetchImpl: fake.fetchImpl });
  await assert.rejects(store.get('a'), (err) => err instanceof StoreError && err.code === 'http-401');
  const down = createUpstashStore({
    url: 'https://demo.upstash.io',
    token: 'tok',
    fetchImpl: async () => {
      throw new TypeError('fetch failed');
    },
  });
  await assert.rejects(down.get('a'), (err) => err.code === 'network');
});

test('저장소 설정: Upstash 이름과 Vercel 연동 이름을 모두 읽는다', () => {
  assert.equal(storeSettings({}).mode, 'memory');
  assert.deepEqual(storeSettings({ VERCEL: '1' }), { mode: 'missing', reason: 'none' });
  assert.equal(storeSettings({ KV_REST_API_URL: 'https://kv.upstash.io', KV_REST_API_TOKEN: 't' }).mode, 'upstash');
  const both = storeSettings({
    UPSTASH_REDIS_REST_URL: 'https://own.upstash.io',
    UPSTASH_REDIS_REST_TOKEN: 'a',
    KV_REST_API_URL: 'https://kv.upstash.io',
    KV_REST_API_TOKEN: 'b',
  });
  assert.equal(both.url, 'https://own.upstash.io/');
  assert.equal(both.token, 'a');
  assert.deepEqual(storeSettings({ UPSTASH_REDIS_REST_URL: 'https://own.upstash.io' }), { mode: 'missing', reason: 'partial' });
  assert.deepEqual(storeSettings({ UPSTASH_REDIS_REST_URL: 'http://own.upstash.io', UPSTASH_REDIS_REST_TOKEN: 'a' }), { mode: 'missing', reason: 'url' });
});

test('배포에 저장소가 없으면 아무것도 저장하지 않는다', async () => {
  const store = createStore({ env: { VERCEL: '1' } });
  assert.equal(store.mode, 'missing');
  await assert.rejects(store.put('a', {}, 0), (err) => err.code === 'missing');
});
