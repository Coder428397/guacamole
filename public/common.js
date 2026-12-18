const $ = selector => document.querySelector(selector);

function element(tag, text, className) {
  const item = document.createElement(tag);
  if (text != null) item.textContent = text;
  if (className) item.className = className;
  return item;
}

function notify(message = '') {
  $('#notice').textContent = message;
}

let mode;
let storageId;
const storageKey = group => `village:${storageId}:${group}`;

async function storageMode() {
  const response = await fetch('/api/lesson', { cache: 'no-store' });
  if (!response.ok) throw new Error('저장 방식 확인 실패. 페이지를 다시 열어 주세요.');
  ({ storageId } = await response.json());
  if (storageId) {
    const notice = element('small', '시연용 · 이 브라우저에만 저장되며 재배포 시 초기화됩니다.');
    $('header').append(notice);
  }
}

async function post(route, input, headers = {}) {
  if (hasPrivateInfo(input)) throw new Error(privacyWarning);
  mode ??= storageMode();
  await mode;
  const key = storageId && input.group ? storageKey(input.group) : null;
  async function exchange() {
    const envelope = key ? localStorage.getItem(key) : undefined;
    const response = await fetch(`/api/lesson?action=${encodeURIComponent(route)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ ...input, envelope })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    if (key && data.envelope) {
      if (localStorage.getItem(key) !== envelope) throw new Error('새 편지가 도착했어요. 다시 시도해 주세요.');
      try {
        localStorage.setItem(key, data.envelope);
      } catch {
        throw new Error('시연 기록을 저장하지 못했습니다. 브라우저 저장 공간과 권한을 확인하세요.');
      }
      delete data.envelope;
    }
    return data;
  }
  return key && navigator.locks ? navigator.locks.request(key, exchange) : exchange();
}

function syncGroup(getGroup, refresh) {
  setInterval(() => {
    if (!storageId && !document.hidden) refresh();
  }, 3000);
  window.addEventListener('storage', event => {
    if (storageId && event.key === storageKey(getGroup())) refresh();
  });
  document.addEventListener('visibilitychange', () => {
    if (storageId && !document.hidden) refresh();
  });
}

async function run(button, action) {
  notify();
  button.disabled = true;
  try {
    await action();
  } catch (error) {
    notify(error instanceof TypeError ? '서버 연결을 확인하고 다시 시도해 주세요.' : error.message);
  } finally {
    button.disabled = false;
  }
}

document.addEventListener('input', event => {
  if (event.target.type !== 'password') notify(hasPrivateInfo(event.target.value) ? privacyWarning : '');
});
