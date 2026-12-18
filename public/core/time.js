export const DAYS = ['월', '화', '수', '목', '금', '토', '일'];

// 자정부터 센 분을 '9시 7분'처럼 읽는다.
export function clock(min) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h}시 ${m}분` : `${h}시`;
}

export function hhmm(min) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function minutes(n) {
  if (n < 60) return `${n}분`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m ? `${h}시간 ${m}분` : `${h}시간`;
}

export function dayName(day) {
  return day >= 7 ? `다음 주 ${DAYS[day % 7]}요일` : `${DAYS[day]}요일`;
}

export function when(event) {
  const parts = [];
  if (event.day != null) parts.push(dayName(event.day));
  if (event.t != null) parts.push(clock(event.t));
  return parts.join(' ');
}
