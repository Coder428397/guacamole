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

async function post(route, input, headers = {}) {
  const body = JSON.stringify(input);
  if (hasPrivateInfo(input)) throw new Error(privacyWarning);
  const response = await fetch(`/api/${route}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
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
