// Supabase와 맞추기 — 여러 기기(또는 Vercel의 여러 서버)가 같은 진행 내용을 보게 한다.
// SUPABASE_URL과 SUPABASE_SECRET_KEY가 있을 때만 켜진다. 없으면 지금까지처럼 이 컴퓨터의 파일(data/db.json)만 쓴다.
//
// 저장 모양: 표 하나(dotori_state)에 마을마다 한 줄(village_A … village_E)과 settings, reports, aiLog, cityMerge.
// 마을을 따로 저장하므로 서로 다른 모둠이 동시에 저장해도 덮어쓰지 않는다.
// API 키(AI 연결)는 여기에 올리지 않는다. 그것은 이 컴퓨터의 data/secrets.json이나 서버의 환경 변수에만 둔다.
import crypto from 'node:crypto';
import { getDb, saveDb, HOSTED } from './store.js';
import { emptySolve, upgradeVillage } from './seed.js';
import { ZONES } from '../public/js/sim.js';

const BASE = String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const KEY = String(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '').trim();
const TABLE = String(process.env.SUPABASE_TABLE || 'dotori_state').trim();

export const SYNC = !!(BASE && KEY);
/** 교사실에 보여 줄 상태 */
export const syncStatus = { on: SYNC, ok: null, error: '', at: null };

// 마을에 딸리지 않은 것 (자물쇠 '*').
// AI 연결 확인 결과(aiTest)는 Vercel에서만 맞춘다. Vercel의 서버들은 같은 키를 쓰므로 결과를 함께 봐야 하지만,
// 내 컴퓨터는 키가 따로라서 Vercel의 결과가 보이면 틀린 말이 된다.
const STAR_KEYS = HOSTED ? ['settings', 'aiTest', 'cityMerge'] : ['settings', 'cityMerge'];
const LISTS = ['reports', 'aiLog'];                      // 줄이 덧붙는 목록 (합쳐서 맞춘다)
const ALL_KEYS = [...ZONES.map((z) => `village_${z}`), ...STAR_KEYS, ...LISTS];
const lockOf = (key) => (key.startsWith('village_') ? key.slice(8) : STAR_KEYS.includes(key) ? '*' : '');

function read(key) {
  const db = getDb();
  if (key.startsWith('village_')) return db.villages[key.slice(8)];
  return db[key] === undefined ? null : db[key];
}
function write(key, value) {
  const db = getDb();
  if (key.startsWith('village_')) {
    if (value && typeof value === 'object') db.villages[key.slice(8)] = upgradeVillage({ ...value, solve: { ...emptySolve(), ...(value.solve || {}) } });
  } else if (key === 'settings') db.settings = { ...db.settings, ...(value || {}) };
  else db[key] = value;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const byNewest = (list) => [...list].sort((a, b) => String(b.at).localeCompare(String(a.at)));
/** 목록 한 줄의 '맞춘 모습' */
const listBase = (rev, list) => ({ rev, ids: new Set(list.map((e) => e.id)), json: JSON.stringify(list) });
const newRev = () => crypto.randomBytes(8).toString('hex');
/** 마지막으로 Supabase와 맞춘 모습: key → { rev, json, ids } */
const base = new Map();

async function rest(method, query, body, prefer) {
  const headers = { apikey: KEY };
  if (KEY.startsWith('eyJ')) headers.authorization = `Bearer ${KEY}`;   // 예전 방식(service_role) 키만 이 머리말이 더 필요하다
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (prefer) headers.prefer = prefer;
  let res;
  try {
    res = await fetch(`${BASE}/rest/v1/${TABLE}${query}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(9000) });
  } catch (e) {
    throw new Error(`Supabase에 연결하지 못했어요. (${e.name === 'TimeoutError' ? '응답이 너무 늦어요' : '주소와 인터넷 연결을 확인해 주세요'})`);
  }
  if (!res.ok) {
    const text = (await res.text().catch(() => '')).slice(0, 200);
    const why = res.status === 401 || res.status === 403 ? '키가 맞지 않거나 표에 권한이 없어요. supabase.sql을 실행했는지, 비밀 키(sb_secret_…)를 넣었는지 확인해 주세요.'
      : res.status === 404 ? `표 ${TABLE}을 찾지 못했어요. supabase.sql을 SQL Editor에서 실행해 주세요.` : '잠시 뒤에 다시 해 주세요.';
    throw new Error(`Supabase가 ${res.status}로 답했어요. ${why} ${text}`.trim());
  }
  if (res.status === 204) return [];
  const text = await res.text();
  return text ? JSON.parse(text) : [];
}

const note = (e) => { syncStatus.ok = false; syncStatus.error = e.message; syncStatus.at = new Date().toISOString(); console.error('[supabase]', e.message); };
const fine = () => { syncStatus.ok = true; syncStatus.error = ''; syncStatus.at = new Date().toISOString(); };

// ───────────────────────── 자물쇠: 같은 마을을 고치는 요청은 한 줄로 세운다 ─────────────────────────

const tails = new Map();
const held = new Set();
async function locked(keys, fn) {
  const before = Promise.all(keys.map((k) => tails.get(k) || Promise.resolve()));
  let release;
  const mine = before.then(() => new Promise((r) => { release = r; }));
  for (const k of keys) tails.set(k, mine.catch(() => {}));
  await before;
  for (const k of keys) held.add(k);
  try {
    return await fn();
  } finally {
    for (const k of keys) held.delete(k);
    release();
  }
}

// ───────────────────────── 받아 오기 ─────────────────────────

function applyRemote(key, value, rev) {
  if (LISTS.includes(key)) {
    const remote = Array.isArray(value) ? value : [];
    const known = (base.get(key) || {}).ids || new Set();
    const pending = (read(key) || []).filter((e) => e && !known.has(e.id) && !remote.some((r) => r.id === e.id));   // 아직 올리지 못한 줄
    const merged = byNewest([...pending, ...remote]);
    write(key, key === 'aiLog' ? merged.slice(0, 150) : merged);
    base.set(key, listBase(rev, byNewest(remote)));
  } else {
    write(key, value);
    base.set(key, { rev, json: JSON.stringify(read(key)) });
  }
}

let lastPull = 0;
let pulling = null;
/** Supabase에서 달라진 줄만 받아 온다. own: 내가 잡고 있는 자물쇠 (남이 고치는 중인 마을은 건드리지 않는다) */
async function pull({ own = [], ttl = 0 } = {}) {
  if (ttl && Date.now() - lastPull < ttl) return;
  if (ttl && pulling) return pulling;
  const work = (async () => {
    const rows = await rest('GET', '?select=key,rev');
    const free = (key) => { const l = lockOf(key); return !l || !held.has(l) || own.includes(l); };
    const missing = ALL_KEYS.filter((k) => !rows.some((r) => r.key === k) && free(k));
    const stale = rows.filter((r) => ALL_KEYS.includes(r.key) && free(r.key) && (base.get(r.key) || {}).rev !== r.rev).map((r) => r.key);
    let changed = false;
    if (stale.length) {
      const got = await rest('GET', `?select=key,value,rev&key=in.(${stale.join(',')})`);
      for (const r of got) { applyRemote(r.key, r.value, r.rev); changed = true; }
    }
    // Supabase에 아직 없는 줄은 지금 이 서버가 가진 내용으로 채운다 (처음 연결했을 때)
    if (missing.length) {
      const up = missing.map((k) => ({ key: k, value: read(k), rev: newRev() }));
      await rest('POST', '', up, 'resolution=merge-duplicates,return=minimal');
      for (const r of up) base.set(r.key, LISTS.includes(r.key) ? listBase(r.rev, r.value || []) : { rev: r.rev, json: JSON.stringify(r.value) });
    }
    if (changed) saveDb();
    lastPull = Date.now();
    fine();
  })();
  // 같은 때 들어온 읽기 요청은 이 받아 오기 하나를 함께 기다린다 (실패는 처음 부른 쪽이 알린다)
  if (ttl) { const shared = work.catch(() => {}).finally(() => { pulling = null; }); pulling = shared; }
  return work;
}

// ───────────────────────── 올리기 ─────────────────────────

/** 내가 고친 칸은 내 것, 나머지는 그사이 다른 서버가 올린 것을 따른다 (마을 한 곳, solve 안쪽까지) */
function merge3(was, mine, theirs) {
  if (!was || !theirs) return mine;
  const out = { ...theirs };
  for (const f of Object.keys(mine)) {
    if (same(mine[f], was[f])) continue;
    if (f === 'solve' && theirs.solve && was.solve) {
      out.solve = { ...theirs.solve };
      for (const g of Object.keys(mine.solve)) if (!same(mine.solve[g], was.solve[g])) out.solve[g] = mine.solve[g];
    } else out[f] = mine[f];
  }
  return out;
}

async function push(keys, { force = false, slow = false } = {}) {
  const dirty = keys.filter((k) => {
    const b = base.get(k);
    return !b || JSON.stringify(read(k)) !== b.json;
  });
  if (!dirty.length) return;
  // 오래 걸린 요청(AI를 부른 경우)이거나 목록을 고친 경우에는, 그사이 다른 서버가 올린 것이 있는지 먼저 본다
  const check = force ? [] : dirty.filter((k) => LISTS.includes(k) || slow);
  if (check.length) {
    const theirs = await rest('GET', `?select=key,value,rev&key=in.(${check.join(',')})`);
    for (const t of theirs) {
      const b = base.get(t.key) || {};
      if (LISTS.includes(t.key)) {
        const mine = read(t.key) || [];
        const known = b.ids || new Set();
        const remote = Array.isArray(t.value) ? t.value : [];
        // 내 줄(새로 덧붙였거나 내가 고친 것)을 먼저 두고, 남이 새로 올린 줄을 보탠다
        const extra = remote.filter((r) => !mine.some((e) => e.id === r.id) && !known.has(r.id));
        const merged = byNewest([...mine, ...extra]);
        write(t.key, t.key === 'aiLog' ? merged.slice(0, 150) : merged);
      } else if (t.rev !== b.rev && b.json) {
        write(t.key, merge3(JSON.parse(b.json), read(t.key), t.value));
      }
    }
  }
  const up = dirty.map((k) => ({ key: k, value: read(k), rev: newRev() }));
  await rest('POST', '', up, 'resolution=merge-duplicates,return=minimal');
  for (const r of up) base.set(r.key, LISTS.includes(r.key) ? listBase(r.rev, r.value || []) : { rev: r.rev, json: JSON.stringify(r.value) });
  fine();
}

// ───────────────────────── 서버가 부르는 것 ─────────────────────────

/** 읽기만 하는 요청 앞에서: 다른 기기가 바꾼 것이 있으면 받아 온다 (0.7초에 한 번까지만) */
export async function refresh() {
  if (!SYNC) return;
  try { await pull({ ttl: 700 }); } catch (e) { note(e); }
}

/**
 * 고치는 요청을 감싼다: 자물쇠 → 최신 내용 받기 → 요청 처리 → 바뀐 줄 올리기.
 * scope: { zones: ['A'], star: false, force: false }  (force: 초기화처럼 통째로 바꾼 경우. 합치지 않고 덮어쓴다)
 */
export async function synced(scope, fn) {
  if (!SYNC) return fn();
  const locks = [...scope.zones, ...(scope.star ? ['*'] : [])];
  return locked(locks, async () => {
    const t0 = Date.now();
    try { await pull({ own: locks }); } catch (e) { note(e); }
    let out;
    let failed = null;
    try { out = await fn(); } catch (e) { failed = e; }
    const keys = [...scope.zones.map((z) => `village_${z}`), ...(scope.star ? STAR_KEYS : []), ...LISTS];
    try { await push(keys, { force: !!scope.force, slow: Date.now() - t0 > 1500 }); } catch (e) { note(e); }
    if (failed) throw failed;
    return out;
  });
}

/** 어느 요청이 무엇을 고치는지: 마을 하나 / 전체(초기화 · 설정) / 마을 밖의 것(AI 설정, 신고, 하나의 도시) */
export function scopeOf(pathname, body) {
  const m = pathname.match(/^\/api\/(?:village|make)\/([^/]+)/);
  const zone = String((m ? decodeURIComponent(m[1]) : (body && body.zone) || '')).toUpperCase();
  if (m && ZONES.includes(zone)) return { zones: [zone], star: false };
  if (pathname === '/api/teacher/reset') return { zones: [...ZONES], star: true, force: true };
  if (pathname === '/api/teacher/settings') return { zones: [...ZONES], star: true };
  if (/^\/api\/teacher\/(review|confirm|city-letter|complaint)$/.test(pathname) && ZONES.includes(zone)) return { zones: [zone], star: false };
  return { zones: [], star: true };
}
