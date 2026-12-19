// 저장소 — data/db.json 한 파일. 수업 한 반(다섯 모둠) 규모라 이것으로 충분하다.
// API 키는 data/secrets.json에 따로 둔다. data/ 폴더는 .gitignore에 들어 있어 저장소에 올라가지 않는다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultDb, emptySolve, upgradeVillage } from './seed.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..');
// .env는 여기서 가장 먼저 읽는다. 다른 파일들(저장 위치, Supabase 연결)이 불러오자마자 환경 변수를 보기 때문이다.
try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* .env가 없어도 된다 */ }
// Vercel에서는 프로젝트 폴더에 쓸 수 없어 임시 폴더(/tmp)를 쓴다. 함수가 쉬었다 켜지면 비워진다.
export const HOSTED = !!process.env.VERCEL;
const DATA_DIR = process.env.DOTORI_DATA_DIR ? path.resolve(process.env.DOTORI_DATA_DIR)
  : HOSTED ? path.join(os.tmpdir(), 'dotori-data') : path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const SECRET_FILE = path.join(DATA_DIR, 'secrets.json');

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 1), 'utf8');
  fs.renameSync(tmp, file);
}

let db = null;
let secrets = null;

export function getDb() {
  if (!db) {
    db = readJson(DB_FILE, null);
    if (!db || !db.villages) {
      db = defaultDb();
      writeJson(DB_FILE, db);
    }
    // 예전 파일에 빠진 칸이 있으면 채운다
    const base = defaultDb();
    db.settings = { ...base.settings, ...(db.settings || {}) };
    db.reports = db.reports || [];
    db.aiLog = db.aiLog || [];
    for (const v of Object.values(db.villages)) { v.solve = { ...emptySolve(), ...(v.solve || {}) }; upgradeVillage(v); }
  }
  return db;
}

export function saveDb() {
  if (db) writeJson(DB_FILE, db);
}

export function resetDb() {
  db = defaultDb();
  saveDb();
  return db;
}

export function getSecrets() {
  if (!secrets) secrets = readJson(SECRET_FILE, {});
  return secrets;
}

export function saveSecrets(next) {
  secrets = next;
  writeJson(SECRET_FILE, secrets);
}

export function logAi(entry) {
  const d = getDb();
  d.aiLog.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: new Date().toISOString(), ...entry });
  if (d.aiLog.length > 150) d.aiLog.length = 150;
  saveDb();
}
