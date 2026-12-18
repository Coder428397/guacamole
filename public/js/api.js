// 서버와 주고받기 + 이 기기가 누구인지(모둠 · 교사 여부)

const saved = (() => {
  try { return JSON.parse(localStorage.getItem('dotori.session') || '{}'); } catch { return {}; }
})();

export const session = {
  group: [1, 2, 3, 4, 5].includes(saved.group) ? saved.group : 0,
  role: 'student',
  pin: sessionStorage.getItem('dotori.pin') || '',
};
if (session.pin) session.role = 'teacher';

export function setGroup(n) {
  session.group = n;
  localStorage.setItem('dotori.session', JSON.stringify({ group: n }));
}

export function setTeacher(pin) {
  session.pin = pin || '';
  session.role = pin ? 'teacher' : 'student';
  if (pin) sessionStorage.setItem('dotori.pin', pin);
  else sessionStorage.removeItem('dotori.pin');
}

export async function api(method, path, body) {
  const headers = {};
  if (session.pin) headers['x-teacher-pin'] = session.pin;
  let url = path;
  const init = { method, headers };
  if (method === 'GET') {
    url += (url.includes('?') ? '&' : '?') + 'group=' + (session.group || 0);
  } else {
    headers['content-type'] = 'application/json';
    init.body = JSON.stringify({ group: session.group || 0, ...(body || {}) });
  }
  let res;
  try {
    res = await fetch(url, init);
  } catch {
    throw new Error('서버에 연결하지 못했어요. 와이파이와 서버가 켜져 있는지 확인해 주세요.');
  }
  let data = null;
  try { data = await res.json(); } catch { /* 본문 없음 */ }
  if (!res.ok) {
    const err = new Error((data && data.error) || '문제가 생겼어요.');
    err.status = res.status;
    err.kind = data && data.kind;
    throw err;
  }
  return data;
}

export const get = (path) => api('GET', path);
export const post = (path, body) => api('POST', path, body);
export const put = (path, body) => api('PUT', path, body);
