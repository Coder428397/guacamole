// node_modules에 설치한 Three.js와 OFL 글꼴을 public/vendor로 복사한다.
// Vercel은 public/** 파일만 CDN으로 제공하므로 복사한 파일을 저장소에 함께 둔다.
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vendor = join(root, 'public', 'vendor');
const modules = join(root, 'node_modules');

rmSync(vendor, { recursive: true, force: true });
mkdirSync(join(vendor, 'three'), { recursive: true });
for (const file of ['three.module.min.js', 'three.core.min.js']) {
  cpSync(join(modules, 'three', 'build', file), join(vendor, 'three', file));
}
cpSync(join(modules, 'three', 'LICENSE'), join(vendor, 'three', 'LICENSE'));

for (const font of ['gowun-dodum', 'jua']) {
  const source = join(modules, '@fontsource', font);
  const target = join(vendor, 'fonts', font);
  mkdirSync(join(target, 'files'), { recursive: true });
  for (const file of readdirSync(join(source, 'files'))) {
    if (file.endsWith('.woff2')) cpSync(join(source, 'files', file), join(target, 'files', file));
  }
  // woff 대체 파일은 복사하지 않으므로 CSS에서도 woff2만 남긴다.
  const css = readFileSync(join(source, 'index.css'), 'utf8')
    .replace(/,\s*url\([^)]*\.woff\)\s*format\('woff'\)/g, '');
  writeFileSync(join(target, 'index.css'), css);
  cpSync(join(source, 'LICENSE'), join(target, 'LICENSE'));
}
console.log('public/vendor를 새로 만들었습니다.');
