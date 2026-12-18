// 학생과 교사가 보낸 글을 다듬고 길이와 개인정보를 확인한다.
import { privacyIssues, blocking } from '../public/core/checks.js';
import { bad, conflict } from './http.js';

// 제어 문자를 빼고 줄바꿈을 맞춘다.
export function clean(value) {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim();
}

export function takeText(value, { label, max }) {
  if (value != null && typeof value !== 'string' && typeof value !== 'number') throw bad(`'${label}' 칸의 값을 읽을 수 없어요.`);
  const text = clean(value);
  if (text.length > max) throw bad(`'${label}' 칸은 ${max}자 안으로 줄여 주세요. 지금 ${text.length}자예요.`);
  const issue = blocking(privacyIssues(text))[0];
  if (issue) throw bad(`'${label}' 칸: ${issue.message}`);
  return text;
}

export function takeFields(input, specs) {
  const src = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  return Object.fromEntries(specs.map((spec) => [spec.key, takeText(src[spec.key], spec)]));
}

export function emptyFields(specs) {
  return Object.fromEntries(specs.map((spec) => [spec.key, '']));
}

export function requireFields(values, specs) {
  const missing = specs.find((spec) => !String(values?.[spec.key] ?? '').trim());
  if (missing) throw bad(`'${missing.label}' 칸을 채워 주세요.`);
}

// 같은 칸을 다른 기기에서 먼저 저장했으면 덮어쓰지 않는다.
export function checkRev(section, rev) {
  if (!Number.isInteger(rev) || rev !== section.rev) throw conflict();
}

export function takeInt(value, { label, min, max }) {
  const n = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10);
  if (!Number.isInteger(n) || n < min || n > max) throw bad(`${label}은(는) ${min}에서 ${max} 사이의 정수로 정해 주세요.`);
  return n;
}
