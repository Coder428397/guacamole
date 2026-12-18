import { pathToFileURL } from 'node:url';
import { createApp } from './lib/app.js';

// Vercel은 기본 내보내기한 Express 앱을 함수로 실행한다.
const app = createApp();
export default app;

const runDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (runDirectly && !process.env.VERCEL) {
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => {
    console.log(`마을 민원 창구: http://localhost:${port} (교사 화면: /teacher.html)`);
  });
}
