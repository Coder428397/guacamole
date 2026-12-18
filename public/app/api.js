// 서버 API 호출. 오류는 { error, code } 모양으로 온다.
export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error || `요청을 처리하지 못했어요. (${status})`);
    this.status = status;
    this.code = body?.code ?? null;
    this.body = body;
  }
}

async function call(method, path, body) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? { accept: 'application/json' } : { accept: 'application/json', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, { error: '서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.', code: 'network' });
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export const api = {
  get: (path) => call('GET', path),
  post: (path, body = {}) => call('POST', path, body),
  del: (path) => call('DELETE', path),
};

export function errorText(err) {
  if (err instanceof ApiError) return err.message;
  return '알 수 없는 문제가 생겼어요. 화면을 새로 고쳐 주세요.';
}
