// Vercel에 올릴 때 한 번 도는 준비 작업.
// 내 컴퓨터에서는 서버가 node_modules의 three.js를 /vendor/three/ 로 내주지만,
// Vercel은 public/ 폴더의 파일만 내주므로 필요한 파일을 그 안에 복사해 둔다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const from = path.join(root, 'node_modules', 'three', 'build');
const to = path.join(root, 'public', 'vendor', 'three');
fs.mkdirSync(to, { recursive: true });
for (const name of ['three.module.js', 'three.core.js']) {
  fs.copyFileSync(path.join(from, name), path.join(to, name));
  console.log('복사:', path.join('public', 'vendor', 'three', name));
}
