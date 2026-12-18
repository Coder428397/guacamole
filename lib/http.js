// 요청 처리 중 학생·교사에게 보여 줄 오류.
export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.extra = extra;
  }
}

export const bad = (message, extra) => new HttpError(400, message, extra);
export const denied = (message = '이 화면을 열 수 있는 권한이 없어요.') => new HttpError(403, message);
export const conflict = (message = '다른 기기에서 먼저 저장했어요. 새로 불러온 내용을 확인하고 다시 저장해 주세요.') =>
  new HttpError(409, message, { code: 'conflict' });
export const locked = (message) => new HttpError(409, message, { code: 'locked' });
