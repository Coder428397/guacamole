const { hasPrivateInfo } = require('./public/privacy');
const names = Object.values(require('./config/residents.json')).flatMap(group =>
  group.residents.map(r => r.name));

function safeOutput(text) {
  if (typeof text !== 'string' || !text.trim() || hasPrivateInfo(text)) return false;
  const compact = text.normalize('NFKC').replace(/[\s\p{Cf}]/gu, '');
  return !/[\p{N}%@<>]|https?|www\.|[a-z]\.[a-z]{2,}|:\/\/|추천|정답|최적|최선|점수|채점|평가|순위|해결책|통계|출처|보고서|데이터셋|숨은문제|문제는|반드시|해야합니다|보다더|제일(?!상)|가장|다른주민|주민들|퍼센트/iu.test(compact)
    && !names.some(name => compact.includes(name));
}

function safeLetter(body) {
  return safeOutput(body) && body.length >= 20 && body.length <= 320 &&
    !/드림|올림|하세요[.!]?$/u.test(body);
}

module.exports = { safeOutput, safeLetter };
