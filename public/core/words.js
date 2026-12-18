// 받침에 맞는 조사를 붙인다. pair는 '은/는', '이/가', '을/를', '과/와', '으로/로'처럼 받침 있는 형태를 앞에 둔다.
const DIGIT_FINAL = { 0: 21, 1: 8, 2: 0, 3: 16, 4: 0, 5: 0, 6: 1, 7: 8, 8: 8, 9: 0 };

function finalConsonant(word) {
  const last = String(word).trim().slice(-1);
  if (/\d/.test(last)) return DIGIT_FINAL[last];
  const code = last.charCodeAt(0) - 0xac00;
  if (code < 0 || code > 11171) return 0;
  return code % 28;
}

export function josa(word, pair) {
  const [withFinal, withoutFinal] = pair.split('/');
  const final = finalConsonant(word);
  if (pair === '으로/로') return word + (final === 0 || final === 8 ? withoutFinal : withFinal);
  return word + (final ? withFinal : withoutFinal);
}

export function listJoin(words) {
  const list = words.filter(Boolean);
  if (list.length <= 1) return list.join('');
  return `${list.slice(0, -1).join(', ')}, ${list.at(-1)}`;
}
