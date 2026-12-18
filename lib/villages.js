import { createRequire } from 'node:module';
import { MODULES } from '../public/core/villages/index.js';

// 경로를 글자 그대로 적어야 Vercel이 설정 파일을 함수에 함께 담는다.
const require = createRequire(import.meta.url);
const RAW = [
  require('../config/villages/haru.json'),
  require('../config/villages/bora.json'),
  require('../config/villages/jungwoo.json'),
  require('../config/villages/sunja.json'),
  require('../config/villages/boksun.json'),
];

function validate(v) {
  const where = `config/villages/${v.id}.json`;
  if (!MODULES[v.id]) throw new Error(`${where}: 시뮬레이션 모듈이 없어요.`);
  for (const key of ['name', 'theme', 'resident', 'params', 'items', 'teacher', 'banned']) {
    if (v[key] == null) throw new Error(`${where}: '${key}' 값이 없어요.`);
  }
  if (!Number.isInteger(v.budget) || v.budget < 1) throw new Error(`${where}: budget은 1 이상의 정수여야 해요.`);
  const ids = new Set();
  for (const item of v.items) {
    if (!item.id || ids.has(item.id)) throw new Error(`${where}: 항목 id가 비었거나 겹쳐요 (${item.id}).`);
    ids.add(item.id);
    if (!Number.isInteger(item.cost) || item.cost < 0) throw new Error(`${where}: ${item.id}의 cost는 0 이상의 정수여야 해요.`);
    if (!['facility', 'operation'].includes(item.kind)) throw new Error(`${where}: ${item.id}의 kind는 facility나 operation이어야 해요.`);
  }
  for (const item of v.items) {
    for (const need of item.requires ?? []) {
      if (!ids.has(need)) throw new Error(`${where}: ${item.id}가 필요로 하는 ${need} 항목이 없어요.`);
    }
  }
  const spots = new Set(MODULES[v.id].spots.map((s) => s.id));
  for (const item of v.items) {
    if (item.spot && !spots.has(item.spot)) throw new Error(`${where}: ${item.id}의 spot '${item.spot}'이 모듈에 없어요.`);
  }
  return Object.freeze(v);
}

export const VILLAGES = RAW.map(validate).sort((a, b) => a.order - b.order);
const BY_ID = new Map(VILLAGES.map((v) => [v.id, v]));

export function getVillage(id) {
  return BY_ID.get(id) ?? null;
}

export function villageIds() {
  return VILLAGES.map((v) => v.id);
}

export function neighborNames(v) {
  return (v.neighbors ?? []).map((n) => n.name);
}

function publicItem(item) {
  return {
    id: item.id,
    label: item.label,
    cost: item.cost,
    kind: item.kind,
    spot: item.spot ?? null,
    description: item.description,
    requires: item.requires ?? [],
  };
}

// 시뮬레이터가 돌아가는 데 필요한 값. 해결 모둠은 문제를 확인받기 전까지 항목 목록을 받지 않는다.
export function simVillage(v, { items = true, budget = v.budget } = {}) {
  return {
    id: v.id,
    budget,
    resident: { ...v.resident },
    neighbors: (v.neighbors ?? []).map((n) => ({ ...n })),
    params: structuredClone(v.params),
    items: items ? v.items.map(publicItem) : [],
  };
}

// 엔진에 넣을 마을 값. 서버는 항상 전체 항목으로 다시 계산한다.
export function engineVillage(v, budget = v.budget) {
  return { id: v.id, budget, params: v.params, items: v.items };
}
