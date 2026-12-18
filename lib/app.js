// 마을 민원 창구 서버. 모둠 화면과 교사 화면이 같은 저장소를 함께 쓴다.
import express from 'express';
import { fileURLToPath } from 'node:url';
import { createStore, StoreError, STORE_REASONS } from './store.js';
import { createLlm } from './ai/llm.js';
import { HttpError, bad } from './http.js';
import {
  TEACHER_COOKIE,
  GROUP_COOKIE,
  TEACHER_TTL,
  GROUP_TTL,
  teacherKey,
  sessionSecret,
  keyPrint,
  sameSecret,
  sign,
  verify,
  parseCookies,
  cookie,
  clearCookie,
  isSecure,
  clientIp,
  checkOrigin,
  limit,
} from './auth.js';
import { keys, ZONES, createClass, listClasses, loadClass, deleteClass, classAction, findJoin, notFound } from './classroom.js';
import { groupAction, teacherZoneAction } from './zone.js';
import { groupView, teacherView, exportView, groupZones } from './views.js';

const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));

// vercel.json의 headers와 같아야 한다(시험에서 확인).
export const SECURITY_HEADERS = {
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

const CLASS_ACTIONS = new Set([
  'class.rename',
  'class.lesson',
  'class.openTask',
  'class.assign',
  'class.roles',
  'class.budget',
  'class.codes.reset',
  'zone.reset',
]);
const ZONE_ACTIONS = new Set(['studio.review', 'finding.review', 'mayor.send', 'resident.confirm', 'report.resolve', 'agent.reset']);

const LOGIN_LIMIT = { max: 20, ttl: 600 };
const JOIN_LIMIT = { max: 120, ttl: 600 };

function parseOnly(value) {
  if (typeof value !== 'string' || !value) return ZONES;
  const wanted = new Set(value.split(','));
  return ZONES.filter((zone) => wanted.has(zone));
}

export function createApp({ env = process.env, store = createStore({ env }), llm = createLlm({ env }), now = () => Date.now() } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('etag', false);

  app.use((req, res, next) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    next();
  });

  const secure = (req) => isSecure(req, env);
  const readCookie = (req, name) => parseCookies(req.headers.cookie)[name];

  function teacherSession(req) {
    const key = teacherKey(env);
    const secret = sessionSecret(env);
    if (!key || !secret) return null;
    const data = verify(readCookie(req, TEACHER_COOKIE), secret, now());
    return data && data.r === 't' && data.k === keyPrint(key) ? data : null;
  }

  function requireTeacher(req) {
    if (!teacherKey(env)) throw new HttpError(503, '교사 열쇠(TEACHER_KEY)가 아직 설정되지 않았어요. README의 준비 순서를 확인해 주세요.', { code: 'setup' });
    if (!teacherSession(req)) throw new HttpError(401, '교사 열쇠를 다시 넣어 주세요.', { code: 'login' });
  }

  function groupSession(req) {
    const secret = sessionSecret(env);
    if (!secret) return null;
    const data = verify(readCookie(req, GROUP_COOKIE), secret, now());
    const ok = data && data.r === 'g' && typeof data.c === 'string' && Number.isInteger(data.g) && Number.isInteger(data.n);
    return ok ? data : null;
  }

  function kickGroup(req, res) {
    res.setHeader('Set-Cookie', clearCookie(GROUP_COOKIE, { secure: secure(req) }));
    return new HttpError(401, '입장 코드를 다시 넣어 주세요.', { code: 'join' });
  }

  // 모둠 쿠키를 확인하고 수업방을 읽는다. 선생님이 코드를 새로 만들었거나 수업방을 지웠으면 다시 입장해야 한다.
  async function requireGroup(req, res) {
    const data = groupSession(req);
    if (!data) throw kickGroup(req, res);
    let loaded;
    try {
      loaded = await loadClass(store, data.c);
    } catch (err) {
      if (err instanceof HttpError && err.status === 404) throw kickGroup(req, res);
      throw err;
    }
    if (loaded.cls.codesGen !== data.n) throw kickGroup(req, res);
    return { ...loaded, group: data.g };
  }

  async function groupState({ cls, rev, group }) {
    const zones = groupZones(cls, group);
    const list = await store.getMany(zones.map((zone) => keys.zone(cls.id, zone)));
    const docs = {};
    const revs = {};
    zones.forEach((zone, i) => {
      docs[zone] = list[i].doc;
      revs[zone] = list[i].rev;
    });
    return groupView({ cls, rev, group, docs, revs, llm, now: now() });
  }

  async function teacherState(id, only = ZONES) {
    const { cls, rev } = await loadClass(store, id);
    const list = await store.getMany(only.map((zone) => keys.zone(id, zone)));
    const docs = {};
    const revs = {};
    only.forEach((zone, i) => {
      docs[zone] = list[i].doc;
      revs[zone] = list[i].rev;
    });
    return teacherView({ cls, rev, docs, revs, llm, store, now: now(), only });
  }

  function sendError(res, err) {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...err.extra });
    if (err instanceof StoreError) {
      if (err.code === 'missing') {
        return res.status(503).json({ error: `저장소가 연결되지 않았어요. ${STORE_REASONS[store.reason] ?? ''}`.trim(), code: 'store' });
      }
      if (err.code === 'busy') return res.status(409).json({ error: '여러 기기에서 한꺼번에 저장하고 있어요. 잠시 뒤 다시 해 주세요.', code: 'busy' });
      if (err.code === 'too-big') return res.status(413).json({ error: '저장할 내용이 너무 많아요. 선생님께 알려 주세요.', code: 'too-big' });
      if (err.code === 'corrupt') {
        console.error('[mmc] store corrupt');
        return res.status(500).json({ error: '저장된 기록을 읽지 못했어요. 선생님께 알려 주세요.', code: 'store' });
      }
      console.error('[mmc] store', err.code);
      return res.status(503).json({ error: '저장소에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.', code: 'store' });
    }
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: '보낸 내용이 너무 길어요.' });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: '보낸 내용을 읽을 수 없어요.' });
    if (err?.expose && Number.isInteger(err.status) && err.status >= 400 && err.status < 500) {
      return res.status(err.status).json({ error: '요청을 처리할 수 없어요.' });
    }
    console.error('[mmc]', err?.name, err?.message);
    return res.status(500).json({ error: '서버에서 문제가 생겼어요. 잠시 뒤 다시 해 주세요.' });
  }

  const api = express.Router();
  api.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  api.use(express.json({ limit: '64kb' }));
  // 상태를 바꾸는 요청은 같은 사이트에서 JSON으로 보낸 것만 받는다.
  api.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') checkOrigin(req);
    next();
  });

  api.get('/health', (req, res) => {
    res.json({ ok: true, store: store.mode, llm: llm.enabled, teacher: Boolean(teacherKey(env)) });
  });

  api.get('/me', (req, res) => {
    const g = groupSession(req);
    res.json({
      teacher: Boolean(teacherSession(req)),
      group: g ? { classId: g.c, group: g.g } : null,
      setup: { teacherKey: Boolean(teacherKey(env)), store: store.mode, storeReason: STORE_REASONS[store.reason] ?? '' },
    });
  });

  // ---- 교사 ----

  api.post('/teacher/login', async (req, res) => {
    const key = teacherKey(env);
    if (!key) throw new HttpError(503, '교사 열쇠(TEACHER_KEY)가 아직 설정되지 않았어요. 12글자 이상으로 정해 주세요.', { code: 'setup' });
    await limit(store, `mmc:rl:login:${clientIp(req)}`, LOGIN_LIMIT.max, LOGIN_LIMIT.ttl);
    const given = req.body?.key;
    if (typeof given !== 'string' || !sameSecret(given, key)) throw new HttpError(401, '교사 열쇠가 맞지 않아요.');
    const token = sign({ r: 't', k: keyPrint(key), exp: now() + TEACHER_TTL }, sessionSecret(env));
    res.setHeader('Set-Cookie', cookie(TEACHER_COOKIE, token, { maxAgeMs: TEACHER_TTL, secure: secure(req) }));
    res.json({ ok: true });
  });

  api.post('/teacher/logout', (req, res) => {
    res.setHeader('Set-Cookie', clearCookie(TEACHER_COOKIE, { secure: secure(req) }));
    res.json({ ok: true });
  });

  api.get('/classes', async (req, res) => {
    requireTeacher(req);
    res.json({ classes: await listClasses(store) });
  });

  api.post('/classes', async (req, res) => {
    requireTeacher(req);
    const cls = await createClass(store, { name: req.body?.name, now: now() });
    res.status(201).json({ id: cls.id });
  });

  api.delete('/classes/:id', async (req, res) => {
    requireTeacher(req);
    await deleteClass(store, req.params.id);
    res.json({ ok: true });
  });

  api.get('/classes/:id/state', async (req, res) => {
    requireTeacher(req);
    res.json(await teacherState(req.params.id, parseOnly(req.query.only)));
  });

  // 바뀐 문서가 있는지만 알려 준다. 화면은 바뀐 구역만 다시 받는다.
  api.get('/classes/:id/poll', async (req, res) => {
    requireTeacher(req);
    const id = req.params.id;
    if (!/^[a-z0-9]{6,20}$/.test(id)) throw notFound();
    const revs = await store.revs([keys.cls(id), ...ZONES.map((zone) => keys.zone(id, zone))]);
    if (!revs[0]) throw notFound();
    res.json({ revs: { class: revs[0], zones: Object.fromEntries(ZONES.map((zone, i) => [zone, revs[i + 1]])) } });
  });

  api.get('/classes/:id/export', async (req, res) => {
    requireTeacher(req);
    const { cls } = await loadClass(store, req.params.id);
    const list = await store.getMany(ZONES.map((zone) => keys.zone(cls.id, zone)));
    const docs = Object.fromEntries(ZONES.map((zone, i) => [zone, list[i].doc]));
    const at = now();
    const day = new Date(at).toISOString().slice(0, 10);
    res.setHeader('Content-Disposition', `attachment; filename="class-record-${day}.json"`);
    res.json(exportView({ cls, docs, at }));
  });

  api.post('/classes/:id/actions', async (req, res) => {
    requireTeacher(req);
    const { cls } = await loadClass(store, req.params.id);
    const action = req.body && typeof req.body === 'object' ? req.body : {};
    const type = String(action.type ?? '');
    let result = {};
    if (CLASS_ACTIONS.has(type)) await classAction(store, cls, action);
    else if (ZONE_ACTIONS.has(type)) result = await teacherZoneAction({ store, llm, now, cls }, action);
    else throw bad('알 수 없는 요청이에요.');
    res.json({ result, view: await teacherState(cls.id) });
  });

  // ---- 모둠 ----

  api.post('/join', async (req, res) => {
    const secret = sessionSecret(env);
    if (!secret) throw new HttpError(503, '선생님이 아직 서버 준비를 마치지 않았어요.', { code: 'setup' });
    await limit(store, `mmc:rl:join:${clientIp(req)}`, JOIN_LIMIT.max, JOIN_LIMIT.ttl);
    const found = await findJoin(store, req.body?.code);
    if (!found) throw bad('입장 코드를 다시 확인해 주세요.');
    const token = sign({ r: 'g', c: found.cls.id, g: found.group, n: found.gen, exp: now() + GROUP_TTL }, secret);
    res.setHeader('Set-Cookie', cookie(GROUP_COOKIE, token, { maxAgeMs: GROUP_TTL, secure: secure(req) }));
    res.json({ ok: true, group: found.group, class: { id: found.cls.id, name: found.cls.name } });
  });

  api.post('/leave', (req, res) => {
    res.setHeader('Set-Cookie', clearCookie(GROUP_COOKIE, { secure: secure(req) }));
    res.json({ ok: true });
  });

  api.get('/state', async (req, res) => {
    const g = await requireGroup(req, res);
    res.json(await groupState(g));
  });

  // 한 번의 읽기로 수업방과 다섯 구역의 변경 번호를 확인한다.
  api.get('/poll', async (req, res) => {
    const data = groupSession(req);
    if (!data || !/^[a-z0-9]{6,20}$/.test(data.c)) throw kickGroup(req, res);
    const { docs, revs } = await store.peek([keys.cls(data.c)], ZONES.map((zone) => keys.zone(data.c, zone)));
    const cls = docs[0].doc;
    if (!cls || cls.codesGen !== data.n) throw kickGroup(req, res);
    const zones = groupZones(cls, data.g);
    res.json({ revs: { class: docs[0].rev, zones: Object.fromEntries(zones.map((zone) => [zone, revs[ZONES.indexOf(zone)]])) } });
  });

  api.post('/actions', async (req, res) => {
    const g = await requireGroup(req, res);
    const action = req.body && typeof req.body === 'object' ? req.body : {};
    const result = await groupAction({ store, llm, now, cls: g.cls, group: g.group }, action);
    res.json({ result, view: await groupState(g) });
  });

  api.use((req, res) => {
    res.status(404).json({ error: '없는 주소예요.' });
  });
  api.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    return sendError(res, err);
  });

  app.use('/api', api);
  app.use(
    express.static(PUBLIC_DIR, {
      setHeaders(res, file) {
        res.setHeader('Cache-Control', /[\\/]vendor[\\/]/.test(file) ? 'public, max-age=86400' : 'no-cache');
      },
    }),
  );
  return app;
}
