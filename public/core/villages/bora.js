import { DAYS, clock } from '../time.js';

export const spots = [
  { id: 'home', label: '보라네 집' },
  { id: 'playground', label: '운동장과 전광판' },
  { id: 'factory', label: '공장' },
  { id: 'river-road', label: '먼 다리로 가는 강가 길' },
  { id: 'footbridge', label: '운동장 옆 강가' },
  { id: 'park', label: '강 건너 공원' },
  { id: 'gym', label: '실내 체육관' },
];

function air(p, plan, day) {
  const base = Math.round(p.playground[day] * (plan.has('buffer') ? p.bufferRate : 1));
  const cut = (plan.has('factory-hours') ? p.factoryCut : 0) + (plan.has('dust') ? p.dustCut : 0);
  return Math.max(10, base - cut);
}

function grade(p, value) {
  if (value >= p.bad) return '나쁨';
  if (value >= p.fair) return '보통';
  return '좋음';
}

function oneWay(p, plan) {
  return plan.has('footbridge') ? p.bridgeWalk : p.parkWalk;
}

export default {
  spots,

  start() {
    return { i: 0, log: [] };
  },

  next(s, v, plan) {
    const p = v.params;
    if (s.i >= p.days.length) return null;
    const day = p.days[s.i];
    const here = air(p, plan, day);
    const there = p.park[day];
    const walk = oneWay(p, plan);
    const parkPlay = p.minutes - walk * 2;
    const options = [
      { id: 'playground', label: '운동장에서 놀기', feasible: true, why: '', result: `${p.minutes}분 · 미세먼지 ${here} (${grade(p, here)})`, data: { play: p.minutes } },
      {
        id: 'park', label: '강 건너 공원에 가기', feasible: parkPlay >= p.minPlay,
        why: parkPlay >= p.minPlay ? '' : `왕복 ${walk * 2}분이 걸려 놀 시간이 ${parkPlay}분뿐이에요`,
        result: `왕복 ${walk * 2}분 · 공원에서 ${parkPlay}분 · 미세먼지 ${there} (${grade(p, there)})`, data: { play: parkPlay },
      },
    ];
    if (plan.has('gym')) options.push({ id: 'gym', label: '실내 체육관에 가기', feasible: true, why: '', result: `실내에서 ${p.minutes}분`, data: { play: p.minutes } });
    options.push({ id: 'home', label: '그냥 집으로 돌아가기', feasible: true, why: '', result: '오늘은 놀지 않아요', data: { play: 0 } });
    return {
      id: `evening-${day}`,
      day,
      t: p.start,
      when: `${DAYS[day]}요일 저녁 ${clock(p.start)}`,
      title: '아이와 놀 곳 고르기',
      observed: [
        `운동장 입구 전광판 미세먼지 ${here} (${grade(p, here)})`,
        plan.has('sign-park') ? `전광판에 강 건너 공원 값도 나와요: ${there} (${grade(p, there)})` : '강 건너 공원의 지금 값은 여기서 볼 수 없어요',
        `강 건너 공원까지 걸어서 편도 ${walk}분${plan.has('footbridge') ? ' (보행교)' : ''}`,
        plan.has('gym') ? '실내 체육관이 저녁에 열려 있어요' : null,
        `아이와 한 번에 ${p.minPlay}분 넘게 놀고 싶어요`,
      ].filter(Boolean),
      options,
      data: { day, here, there, walk, parkPlay },
    };
  },

  rule(d, s, v) {
    const p = v.params;
    const can = (id) => d.options.find((o) => o.id === id)?.feasible;
    if (d.data.here < p.bad) return { id: 'playground', why: '전광판 값이 나쁨이 아니라서 운동장에서 놀았어요.' };
    if (can('park') && d.data.there < p.bad) return { id: 'park', why: '운동장 공기가 나빠서 강 건너 공원으로 갔어요.' };
    if (can('gym')) return { id: 'gym', why: '바깥 공기가 나빠서 실내 체육관으로 갔어요.' };
    return { id: 'home', why: '운동장 공기가 나쁘고 다른 곳은 다녀오기에 너무 멀어서 돌아왔어요.' };
  },

  apply(s, d, option, v, plan) {
    const p = v.params;
    const { day, here, walk, parkPlay } = d.data;
    s.i += 1;
    s.log.push({ day, place: option.id, air: here, play: option.data.play });
    const events = [{ day, t: p.start, text: `운동장 입구 전광판에서 미세먼지 ${here} (${grade(p, here)})를 봤어요`, at: 'playground' }];
    if (option.id === 'playground') events.push({ day, t: p.start + 1, text: `운동장에서 아이와 ${p.minutes}분 놀았어요`, at: 'playground' });
    if (option.id === 'park') {
      const via = plan.has('footbridge') ? ['footbridge'] : ['river-road'];
      events.push({ day, t: p.start + walk, text: `강 건너 공원까지 ${walk}분 걸어갔어요`, at: 'park', via });
      events.push({ day, t: p.start + walk + parkPlay, text: `공원에서 아이와 ${parkPlay}분 놀았어요`, at: 'park' });
      events.push({ day, t: p.start + p.minutes, text: '집으로 돌아왔어요', at: 'home', via: [...via].reverse() });
    }
    if (option.id === 'gym') events.push({ day, t: p.start + 5, text: `실내 체육관에서 아이와 ${p.minutes}분 놀았어요`, at: 'gym' });
    if (option.id === 'home') events.push({ day, t: p.start + 5, text: '아이와 그냥 집으로 돌아왔어요', at: 'home' });
    return events;
  },

  summary(s, v, plan) {
    const p = v.params;
    const count = (place) => s.log.filter((e) => e.place === place).length;
    const walk = oneWay(p, plan);
    return {
      days: s.log.length,
      playground: count('playground'),
      park: count('park'),
      gym: count('gym'),
      home: count('home'),
      outdoor: count('playground') + count('park'),
      badOutdoor: s.log.filter((e) => e.place === 'playground' && e.air >= p.bad).length,
      badDays: p.days.filter((day) => air(p, plan, day) >= p.bad).length,
      walk,
      travel: count('park') * walk * 2,
    };
  },

  outcomes(s, v, plan) {
    return [
      { key: 'outdoor', label: '바깥에서 논 저녁', value: `${s.outdoor}일 / ${s.days}일` },
      { key: 'park', label: '그중 강 건너 공원에 간 저녁', value: `${s.park}일` },
      plan.has('gym') ? { key: 'gym', label: '실내 체육관에서 논 저녁', value: `${s.gym}일` } : null,
      { key: 'home', label: '그냥 돌아온 저녁', value: `${s.home}일` },
      { key: 'travel', label: '공원을 오가는 데 쓴 시간', value: `${s.travel}분` },
      { key: 'bad', label: "'나쁨'일 때 운동장에서 논 저녁", value: `${s.badOutdoor}일` },
    ].filter(Boolean);
  },

  neighbors(s, v, plan) {
    const p = v.params;
    const list = [{
      name: '민수',
      text: plan.has('factory-hours') ? `공장 저녁 가동이 줄어 근무가 ${clock(p.factoryCutStart)}부터로 당겨져요` : `지금처럼 ${clock(p.factoryEnd)}까지 공장에서 일해요`,
      tone: plan.has('factory-hours') ? 'burden' : 'same',
    }];
    if (plan.has('gym')) list.push({ name: '체육관 관리인', text: '저녁에 2시간 더 체육관 문을 지켜요', tone: 'burden' });
    const before = p.days.filter((day) => p.playground[day] >= p.bad).length;
    if (s.badDays !== before) list.push({ name: '동네 아이들', text: `운동장 공기가 '나쁨'인 저녁이 ${before}일에서 ${s.badDays}일로 바뀌어요`, tone: 'help' });
    return list;
  },

  conditions(v, plan) {
    const p = v.params;
    const rows = [
      { key: 'time', label: '보라가 아이와 나가는 시간', value: `평일 저녁 ${clock(p.start)}부터 ${p.minutes}분` },
      { key: 'playground', label: '운동장 전광판 미세먼지', value: p.days.map((d) => `${DAYS[d]} ${air(p, plan, d)}`).join(' · ') },
      { key: 'park', label: '강 건너 공원 미세먼지', value: p.days.map((d) => `${DAYS[d]} ${p.park[d]}`).join(' · ') },
      { key: 'grade', label: '전광판 기준', value: `${p.bad} 이상 '나쁨' · ${p.fair}~${p.bad - 1} '보통'` },
      { key: 'walk', label: '강 건너 공원까지', value: `걸어서 편도 ${oneWay(p, plan)}분${plan.has('footbridge') ? ' (보행교)' : ''}` },
      { key: 'play', label: '보라가 바라는 놀이 시간', value: `한 번에 ${p.minPlay}분 넘게` },
      { key: 'factory', label: '마을 공장', value: plan.has('factory-hours') ? `${clock(p.factoryCutEnd)}까지 가동해요` : `${clock(p.factoryEnd)}까지 가동해요` },
      { key: 'minsu', label: '민수', value: plan.has('factory-hours') ? `이웃 · 공장 근무가 ${clock(p.factoryCutStart)}부터예요` : `이웃 · 공장에서 ${clock(p.factoryEnd)}까지 일해요` },
    ];
    if (plan.has('gym')) rows.push({ key: 'gym', label: '실내 체육관', value: `저녁 ${clock(p.start)}~${clock(p.start + 120)} 개방` });
    if (plan.has('buffer')) rows.push({ key: 'buffer', label: '공장과 운동장 사이', value: '나무를 심은 완충 녹지' });
    if (plan.has('dust')) rows.push({ key: 'dust', label: '공장 설비', value: '먼지를 거르는 설비를 달았어요' });
    return rows;
  },

  facts(s, base) {
    const lines = [];
    lines.push(s.outdoor ? `이번 주 저녁 ${s.days}번 중 ${s.outdoor}번은 아이와 밖에서 놀았어요.` : '이번 주에는 저녁에 아이와 밖에서 한 번도 놀지 못했어요.');
    if (s.park) lines.push(`그중 ${s.park}번은 강 건너 공원까지 ${s.walk}분씩 걸어갔어요.`);
    if (s.gym) lines.push(`${s.gym}번은 실내 체육관에서 놀았어요.`);
    if (s.home) lines.push(`${s.home}번은 운동장 입구 전광판을 보고 그냥 돌아왔어요.`);
    if (base && base.outdoor !== s.outdoor) lines.push(`전에는 밖에서 논 저녁이 ${base.outdoor}번이었어요.`);
    if (s.home) lines.push('아직도 전광판을 보고 발길을 돌리는 저녁이 있어요.');
    else if (s.badOutdoor) lines.push(`공기가 나쁜 날에도 ${s.badOutdoor}번은 운동장에서 놀아서 마음이 쓰였어요.`);
    else if (s.travel) lines.push(`공원을 오가느라 이번 주에 ${s.travel}분을 걸었어요.`);
    else lines.push('이번 주에는 아이와 저녁마다 놀 수 있었어요.');
    return lines;
  },
};
