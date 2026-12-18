// 수업방: 차시, 구역 배정, 예산, 모둠 입장 코드. 구역의 마을 배정은 수업방 문서가 기준이다.
import { randomInt } from 'node:crypto';
import { update } from './store.js';
import { getVillage, villageIds } from './villages.js';
import { randomCode, randomId } from './auth.js';
import { HttpError, bad, locked, conflict } from './http.js';
import { takeText, takeInt } from './fields.js';

export const ZONES = ['A', 'B', 'C', 'D', 'E'];
export const GROUPS = [1, 2, 3, 4, 5];
export const LESSONS = 6;
// 최종본 12쪽: 도토리시 전체 예산은 100 도토리
export const TOTAL_BUDGET = 100;
export const MAX_CLASSES = 40;

export const keys = {
  classes: 'mmc:classes',
  cls: (id) => `mmc:class:${id}`,
  zone: (id, zone) => `mmc:zone:${id}:${zone}`,
  join: (code) => `mmc:join:${code}`,
};

export const notFound = () => new HttpError(404, '수업방을 찾을 수 없어요.');

export function shuffled(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// 구역 k는 k모둠이 해결하고, 그 마을의 첫 편지는 k-1모둠이 쓴다(구역 A는 5모둠).
export function defaultRoles() {
  return Object.fromEntries(ZONES.map((zone, i) => [zone, { maker: i === 0 ? GROUPS.length : i, solver: i + 1 }]));
}

export function zoneOfGroup(cls, group, role) {
  return ZONES.find((zone) => cls.zones[zone][role] === group) ?? null;
}

function defaultBudgets(villages) {
  const list = villages.map((id) => getVillage(id).budget);
  const sum = list.reduce((a, b) => a + b, 0);
  const even = Math.floor(TOTAL_BUDGET / ZONES.length);
  return Object.fromEntries(ZONES.map((zone, i) => [zone, sum <= TOTAL_BUDGET ? list[i] : even]));
}

export function takeName(value) {
  const name = takeText(value, { label: '수업방 이름', max: 40 }).replace(/\s+/g, ' ');
  if (!name) throw bad('수업방 이름을 적어 주세요.');
  return name;
}

// 모둠마다 6글자 입장 코드를 만든다. 코드 키를 변경 번호 0으로 써서 다른 수업방과 겹치지 않게 한다.
async function issueCodes(store, classId, gen) {
  const codes = {};
  const made = [];
  try {
    for (const group of GROUPS) {
      let code = null;
      for (let attempt = 0; attempt < 8 && !code; attempt += 1) {
        const candidate = randomCode(6);
        const res = await store.put(keys.join(candidate), { classId, group, gen }, 0);
        if (res.ok) code = candidate;
      }
      if (!code) throw new HttpError(503, '입장 코드를 만들지 못했어요. 다시 해 주세요.');
      codes[group] = code;
      made.push(code);
    }
  } catch (err) {
    await store.del(made.map(keys.join)).catch(() => {});
    throw err;
  }
  return codes;
}

export async function listClasses(store) {
  return (await store.get(keys.classes)).doc?.list ?? [];
}

export async function createClass(store, { name, now }) {
  const list = await listClasses(store);
  if (list.length >= MAX_CLASSES) throw locked(`수업방은 ${MAX_CLASSES}개까지 만들 수 있어요. 끝난 수업방을 지워 주세요.`);
  const title = takeName(name);
  const id = randomId(10);
  const villages = shuffled(villageIds());
  const roles = defaultRoles();
  const codes = await issueCodes(store, id, 1);
  const doc = {
    id,
    name: title,
    createdAt: now,
    lesson: 1,
    zones: Object.fromEntries(ZONES.map((zone, i) => [zone, { village: villages[i], ...roles[zone] }])),
    budgets: defaultBudgets(villages),
    codes,
    codesGen: 1,
    openTask: false,
  };
  const res = await store.put(keys.cls(id), doc, 0);
  if (!res.ok) throw new HttpError(409, '수업방을 만들지 못했어요. 다시 해 주세요.');
  await update(store, keys.classes, (d) => ({ list: [...(d?.list ?? []).filter((c) => c.id !== id), { id, name: title, createdAt: now }] }));
  return doc;
}

export async function loadClass(store, id) {
  if (typeof id !== 'string' || !/^[a-z0-9]{6,20}$/.test(id)) throw notFound();
  const { rev, doc } = await store.get(keys.cls(id));
  if (!doc) throw notFound();
  return { rev, cls: doc };
}

export async function deleteClass(store, id) {
  const { cls } = await loadClass(store, id);
  await store.del([keys.cls(id), ...ZONES.map((zone) => keys.zone(id, zone)), ...Object.values(cls.codes).map(keys.join)]);
  await update(store, keys.classes, (d) => ({ list: (d?.list ?? []).filter((c) => c.id !== id) }));
}

// 아직 아무도 손대지 않은 구역인지. 마을 배정이 바뀐 구역의 옛 문서는 쓰지 않는다.
export function isClean(cls, zone, doc) {
  return !doc || !doc.touched || doc.village !== cls.zones[zone].village;
}

function takePermutation(map, allowed, label) {
  if (!map || typeof map !== 'object') throw bad(`${label}을(를) 구역마다 정해 주세요.`);
  const list = ZONES.map((zone) => map[zone]);
  const seen = new Set(list);
  if (list.some((x) => !allowed.includes(x)) || seen.size !== allowed.length) throw bad(`${label}은(는) 구역마다 하나씩, 겹치지 않게 정해 주세요.`);
  return Object.fromEntries(ZONES.map((zone, i) => [zone, list[i]]));
}

async function mutateClass(store, id, fn) {
  let out;
  const res = await update(store, keys.cls(id), (doc) => {
    if (!doc) throw notFound();
    out = fn(doc);
    return out === false ? undefined : doc;
  });
  return res.doc;
}

async function zoneDocs(store, cls) {
  const list = await store.getMany(ZONES.map((zone) => keys.zone(cls.id, zone)));
  return Object.fromEntries(ZONES.map((zone, i) => [zone, list[i].doc]));
}

function versionCost(doc) {
  if (!doc) return 0;
  return Math.max(0, ...['rev1', 'rev2', 'final'].map((k) => doc.versions?.[k]?.cost ?? 0));
}

// 교사가 수업방 전체를 바꾸는 일
export async function classAction(store, cls, action) {
  const id = cls.id;
  switch (action.type) {
    case 'class.rename': {
      const name = takeName(action.name);
      await mutateClass(store, id, (doc) => {
        doc.name = name;
      });
      await update(store, keys.classes, (d) => ({ list: (d?.list ?? []).map((c) => (c.id === id ? { ...c, name } : c)) }));
      return;
    }
    case 'class.lesson': {
      const lesson = takeInt(action.lesson, { label: '차시', min: 1, max: LESSONS });
      await mutateClass(store, id, (doc) => {
        doc.lesson = lesson;
        if (lesson < LESSONS) doc.openTask = false;
      });
      return;
    }
    case 'class.openTask': {
      const open = Boolean(action.open);
      await mutateClass(store, id, (doc) => {
        if (open && doc.lesson < LESSONS) throw locked('열린 과제는 6차시에 열 수 있어요.');
        doc.openTask = open;
      });
      return;
    }
    case 'class.assign': {
      const ids = villageIds();
      const docs = await zoneDocs(store, cls);
      await mutateClass(store, id, (doc) => {
        const current = Object.fromEntries(ZONES.map((zone) => [zone, doc.zones[zone].village]));
        let next;
        if (action.shuffle) {
          // 손댄 구역은 그대로 두고 나머지 구역끼리 섞는다.
          const fixed = ZONES.filter((zone) => !isClean(doc, zone, docs[zone]));
          const free = ZONES.filter((zone) => !fixed.includes(zone));
          const pool = shuffled(free.map((zone) => current[zone]));
          next = { ...current, ...Object.fromEntries(free.map((zone, i) => [zone, pool[i]])) };
        } else {
          next = takePermutation(action.villages, ids, '마을');
        }
        const changed = ZONES.filter((zone) => next[zone] !== current[zone]);
        const busy = changed.find((zone) => !isClean(doc, zone, docs[zone]));
        if (busy) throw locked(`구역 ${busy}는 이미 모둠이 작업을 시작해서 마을을 바꿀 수 없어요. 먼저 구역을 비워 주세요.`);
        // 마을별 예산은 마을을 따라간다.
        const byVillage = Object.fromEntries(ZONES.map((zone) => [current[zone], doc.budgets[zone]]));
        for (const zone of ZONES) {
          doc.zones[zone].village = next[zone];
          doc.budgets[zone] = byVillage[next[zone]];
        }
        return changed.length ? undefined : false;
      });
      return;
    }
    case 'class.roles': {
      const makers = takePermutation(action.makers, GROUPS, '제작 모둠');
      const solvers = takePermutation(action.solvers, GROUPS, '해결 모둠');
      const same = ZONES.find((zone) => makers[zone] === solvers[zone]);
      if (same) throw bad(`구역 ${same}의 제작 모둠과 해결 모둠이 같아요. 자기 마을의 첫 편지는 쓰지 않아요.`);
      await mutateClass(store, id, (doc) => {
        for (const zone of ZONES) {
          doc.zones[zone].maker = makers[zone];
          doc.zones[zone].solver = solvers[zone];
        }
      });
      return;
    }
    case 'class.budget': {
      const src = action.budgets ?? {};
      const budgets = Object.fromEntries(ZONES.map((zone) => [zone, takeInt(src[zone], { label: `구역 ${zone} 예산`, min: 0, max: TOTAL_BUDGET })]));
      const sum = ZONES.reduce((a, zone) => a + budgets[zone], 0);
      if (sum > TOTAL_BUDGET) throw bad(`마을 예산을 모두 더하면 ${sum} 도토리예요. 도토리시 전체 예산 ${TOTAL_BUDGET} 안으로 맞춰 주세요.`);
      const docs = await zoneDocs(store, cls);
      await mutateClass(store, id, (doc) => {
        for (const zone of ZONES) {
          const z = docs[zone]?.village === doc.zones[zone].village ? docs[zone] : null;
          const used = versionCost(z);
          if (budgets[zone] < used) throw bad(`구역 ${zone}는 이미 저장한 수정본에 ${used} 도토리를 썼어요. 그보다 적게 정할 수 없어요.`);
        }
        doc.budgets = budgets;
      });
      return;
    }
    case 'class.codes.reset': {
      const gen = (cls.codesGen ?? 1) + 1;
      const fresh = await issueCodes(store, id, gen);
      let old = null;
      try {
        await mutateClass(store, id, (doc) => {
          if (doc.codesGen !== gen - 1) throw conflict('다른 기기에서 먼저 코드를 새로 만들었어요. 새로 불러온 코드를 확인해 주세요.');
          old = { ...doc.codes };
          doc.codes = fresh;
          doc.codesGen = gen;
        });
      } catch (err) {
        await store.del(Object.values(fresh).map(keys.join)).catch(() => {});
        throw err;
      }
      await store.del(Object.values(old).map(keys.join));
      return;
    }
    case 'zone.reset': {
      const zone = ZONES.includes(action.zone) ? action.zone : null;
      if (!zone) throw bad('구역을 골라 주세요.');
      await store.del([keys.zone(id, zone)]);
      return;
    }
    default:
      throw bad('알 수 없는 요청이에요.');
  }
}

// 입장 코드로 모둠을 찾는다. 코드를 새로 만들면 이전 코드와 쿠키는 쓸 수 없다.
export async function findJoin(store, raw) {
  const code = String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z0-9]{6}$/.test(code)) return null;
  const { doc: join } = await store.get(keys.join(code));
  if (!join) return null;
  const { doc: cls } = await store.get(keys.cls(join.classId));
  if (!cls || cls.codes?.[join.group] !== code || cls.codesGen !== join.gen) return null;
  return { cls, group: join.group, gen: join.gen };
}
