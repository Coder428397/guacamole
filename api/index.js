// Vercel에서 /api/* 요청을 받는 자리. 내 컴퓨터에서 `npm start`로 켤 때는 쓰이지 않는다.
// 주의: Vercel의 함수는 쉬는 동안 꺼졌다 켜지므로, 저장한 내용(/tmp)이 처음으로 돌아갈 수 있다.
import { handle } from '../server/index.js';

export default function handler(req, res) {
  return handle(req, res);
}
