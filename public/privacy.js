const privacyWarning = '전화번호, 이메일, 주민등록번호, 상세 주소는 빼고 적어 주세요.';

function hasPrivateInfo(value) {
  if (value && typeof value === 'object') return Object.values(value).some(hasPrivateInfo);
  const text = String(value).normalize('NFKC').replace(/[\s\p{Cf}]/gu, '');
  const compact = text.replace(/[.()‐‑–—-]/g, '');
  return /(?:0\d{1,2}|\+82\d{1,2})\d{7,8}|\d{13}/.test(compact)
    || /[\w가-힣.+-]+@[\w가-힣.-]+\.[a-z가-힣]{2,}/i.test(text)
    || /[가-힣\d](?:대로|로|길|동|읍|면|리|가)(?:산)?\d+(?![\d명대시분%])/.test(text);
}

if (typeof module !== 'undefined') module.exports = { hasPrivateInfo, privacyWarning };
