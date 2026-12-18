import { DAYS, clock } from '../time.js';
import { josa } from '../words.js';

export const spots = [
  { id: 'home', label: '복순네 집' },
  { id: 'shelter', label: '집 근처 빈 건물' },
  { id: 'bench', label: '골목 모퉁이' },
  { id: 'senior', label: '경로당' },
  { id: 'shuttle-stop', label: '큰길 정류장' },
  { id: 'misook', label: '미숙네 집' },
  { id: 'jihoon', label: '지훈네 집' },
];

const PLACE = { home: '집', shelter: '쉼터', bench: '골목 의자', senior: '경로당' };
const ORDER = ['shelter', 'bench', 'senior', 'home'];

function dayList(days) {
  return `${days.map((d) => DAYS[d]).join('·')}요일`;
}

function shelterDays(p, plan) {
  return plan.has('cleanup') ? p.days : p.shelterDays;
}

function shelterClose(p, plan) {
  return plan.has('hours-late') ? p.shelterLate : p.shelterClose;
}

// 정리를 맡는 날: 원래 쉼터가 닫던 날마다 미숙과 지훈이 번갈아 맡는다.
function duties(p, plan) {
  if (!plan.has('shelter') || !plan.has('cleanup')) return { misook: 0, jihoon: 0 };
  const extra = p.days.filter((d) => !p.shelterDays.includes(d)).length;
  return { misook: Math.ceil(extra / 2), jihoon: Math.floor(extra / 2) };
}

function people(p, plan, day, place) {
  if (place === 'home') return plan.has('visit') && p.visitDays.includes(day) ? ['안부 도우미'] : [];
  if (place === 'shelter') {
    const list = ['미숙'];
    if (plan.has('hours-late') && p.jihoonDays.includes(day)) list.push('지훈');
    return list;
  }
  if (place === 'bench') return p.misookWalk.includes(day) ? ['미숙'] : [];
  if (place === 'senior') return ['경로당 어르신들'];
  return [];
}

function headcount(list) {
  return list.reduce((sum, name) => sum + (name === '경로당 어르신들' ? 3 : 1), 0);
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
    const option = (id, label, feasible, why, result, dinner) => {
      const who = feasible ? people(p, plan, day, id) : [];
      return { id, label, feasible, why, result, data: { who, dinner: dinner && who.length > 0 } };
    };
    const options = [];
    if (plan.has('shelter')) {
      const open = shelterDays(p, plan).includes(day);
      const who = people(p, plan, day, 'shelter');
      options.push(option('shelter', '마을 쉼터에 가기', open, open ? '' : '오늘은 쉼터가 문을 열지 않아요',
        `${clock(p.shelterOpen)}~${clock(shelterClose(p, plan))} · ${josa(who.join(', '), '과/와')} 함께 저녁을 먹어요`, true));
    }
    if (plan.has('bench')) {
      const who = people(p, plan, day, 'bench');
      options.push(option('bench', '골목 의자에 나가 앉아 있기', true, '', who.length ? `${josa(who.join(', '), '이/가')} 산책하다 들러요 · 저녁은 집에서 혼자 먹어요` : '지나가는 사람이 없어요', false));
    }
    const shuttle = plan.has('shuttle') && p.shuttleDays.includes(day);
    options.push(option('senior', '경로당에 가기', shuttle,
      shuttle ? '' : plan.has('shuttle') ? '오늘은 셔틀이 다니지 않아요' : `경로당까지 ${p.seniorDistance} m라 걸어가기 어려워요`,
      plan.has('shuttle') ? `${clock(p.shuttleTime)} 셔틀 · ${clock(p.seniorClose)}에 문을 닫아요 · 저녁은 집에서 혼자 먹어요` : `걸어서 ${p.seniorDistance} m · ${clock(p.seniorClose)}에 문을 닫아요`, false));
    const visitor = people(p, plan, day, 'home');
    options.push(option('home', '집에 있기', true, '', visitor.length ? `${clock(p.visitTime)}에 안부 도우미가 들러요 · 저녁은 혼자 먹어요` : '혼자 저녁을 먹어요', false));
    return {
      id: `evening-${day}`,
      day,
      t: p.start,
      when: `${DAYS[day]}요일 저녁 ${clock(p.start)}`,
      title: '저녁 시간을 보낼 곳 고르기',
      observed: [
        `${clock(p.dinner)}쯤 저녁을 먹어요`,
        `무릎이 아파 한 번에 ${p.walk} m쯤 걸을 수 있어요`,
        `경로당까지 ${p.seniorDistance} m · ${clock(p.seniorClose)}에 닫아요`,
        p.misookWalk.includes(day) ? '오늘은 미숙이 산책하는 날이에요' : null,
        plan.has('shelter') ? `마을 쉼터까지 ${p.near} m · ${dayList(shelterDays(p, plan))} ${clock(p.shelterOpen)}~${clock(shelterClose(p, plan))}` : null,
        shuttle ? `${clock(p.shuttleTime)}에 경로당 셔틀이 와요` : null,
        visitor.length ? '오늘은 안부 도우미가 오는 날이에요' : null,
      ].filter(Boolean),
      options,
      data: { day },
    };
  },

  // 함께 저녁을 먹을 수 있는 곳을 먼저, 그다음 이야기할 사람이 많은 곳을 고른다.
  rule(d) {
    const best = d.options.filter((o) => o.feasible)
      .sort((a, b) => Number(b.data.dinner) - Number(a.data.dinner)
        || headcount(b.data.who) - headcount(a.data.who)
        || ORDER.indexOf(a.id) - ORDER.indexOf(b.id))[0];
    if (best.data.dinner) return { id: best.id, why: '누군가와 함께 저녁을 먹을 수 있는 곳으로 갔어요.' };
    if (best.data.who.length) return { id: best.id, why: '이야기를 나눌 사람이 있는 곳을 골랐어요.' };
    return { id: 'home', why: '갈 수 있는 곳에 이야기할 사람이 없어서 집에 있었어요.' };
  },

  apply(s, d, option, v, plan) {
    const p = v.params;
    const { day } = d.data;
    const { who, dinner } = option.data;
    s.log.push({ day, place: option.id, who, dinner });
    s.i += 1;
    const events = [];
    if (option.id === 'shelter') {
      events.push({ day, t: p.shelterOpen, text: `마을 쉼터에서 ${josa(who.filter((n) => n !== '지훈').join(', '), '을/를')} 만났어요`, at: 'shelter' });
      events.push({ day, t: p.dinner, text: '쉼터에서 이웃과 함께 저녁을 먹었어요', at: 'shelter' });
      if (who.includes('지훈')) events.push({ day, t: p.jihoonFree, text: '지훈이 일을 마치고 쉼터에 들렀어요', at: 'shelter' });
      events.push({ day, t: shelterClose(p, plan), text: '쉼터 문을 닫을 때 집으로 돌아왔어요', at: 'home' });
    } else if (option.id === 'bench') {
      events.push({ day, t: p.start, text: '골목 의자에 나가 앉았어요', at: 'bench' });
      events.push({ day, t: p.start + 20, text: who.length ? '산책하던 미숙과 이야기를 나눴어요' : '지나가는 사람 없이 앉아 있다 들어왔어요', at: 'bench' });
      events.push({ day, t: p.dinner, text: '집에서 혼자 저녁을 먹었어요', at: 'home' });
    } else if (option.id === 'senior') {
      events.push({ day, t: p.shuttleTime, text: '셔틀을 타고 경로당에 갔어요', at: 'senior', via: ['shuttle-stop'] });
      events.push({ day, t: p.shuttleTime + 10, text: '경로당에서 어르신들과 이야기를 나눴어요', at: 'senior' });
      events.push({ day, t: p.seniorClose, text: '경로당이 문을 닫아 셔틀을 타고 돌아왔어요', at: 'home', via: ['shuttle-stop'] });
      events.push({ day, t: p.dinner + 10, text: '집에서 혼자 저녁을 먹었어요', at: 'home' });
    } else {
      if (who.length) events.push({ day, t: p.visitTime, text: '안부 도우미가 들러 이야기를 나눴어요', at: 'home' });
      events.push({ day, t: p.dinner, text: '집에서 혼자 저녁을 먹었어요', at: 'home' });
    }
    return events;
  },

  summary(s, v, plan) {
    const p = v.params;
    const count = (place) => s.log.filter((e) => e.place === place).length;
    const names = [];
    for (const e of s.log) for (const n of e.who) if (!names.includes(n)) names.push(n);
    const duty = duties(p, plan);
    return {
      days: s.log.length,
      talk: s.log.filter((e) => e.who.length > 0).length,
      dinner: s.log.filter((e) => e.dinner).length,
      alone: s.log.filter((e) => e.who.length === 0).length,
      names,
      places: Object.fromEntries(ORDER.map((k) => [k, count(k)])),
      visits: s.log.filter((e) => e.place === 'home' && e.who.length > 0).length,
      misook: s.log.filter((e) => e.who.includes('미숙')).length,
      jihoon: s.log.filter((e) => e.who.includes('지훈')).length,
      duty,
    };
  },

  outcomes(s) {
    const rows = [
      { key: 'talk', label: '누군가와 이야기를 나눈 저녁', value: `${s.talk}일 / ${s.days}일` },
      { key: 'dinner', label: '함께 저녁을 먹은 날', value: `${s.dinner}일` },
      { key: 'alone', label: '아무와도 이야기하지 못한 저녁', value: `${s.alone}일` },
      { key: 'people', label: '이야기를 나눈 사람', value: s.names.length ? s.names.join(' · ') : '없음' },
      { key: 'places', label: '저녁을 보낸 곳', value: ORDER.filter((k) => s.places[k] > 0).map((k) => `${PLACE[k]} ${s.places[k]}일`).join(' · ') },
    ];
    const duty = s.duty.misook + s.duty.jihoon;
    if (duty) rows.push({ key: 'duty', label: '이웃이 맡은 쉼터 정리', value: `${duty}번` });
    return rows;
  },

  neighbors(s, v, plan) {
    const p = v.params;
    const list = [];
    const misook = [s.misook ? `복순과 저녁 시간을 ${s.misook}번 함께 보내요` : `${dayList(p.misookWalk)} 저녁에 혼자 산책해요`, s.duty.misook ? `쉼터 정리를 ${s.duty.misook}번 맡아요` : null].filter(Boolean);
    list.push({ name: '미숙', text: misook.join(' · '), tone: s.duty.misook ? (s.misook ? 'mixed' : 'burden') : s.misook ? 'help' : 'same' });
    const jihoon = [s.jihoon ? `일을 마치고 쉼터에서 복순을 ${s.jihoon}번 만나요` : null, s.duty.jihoon ? `쉼터 정리를 ${s.duty.jihoon}번 맡아요` : null].filter(Boolean);
    list.push({
      name: '지훈',
      text: jihoon.length ? jihoon.join(' · ') : `${dayList(p.jihoonDays)} ${clock(p.jihoonFree)} 이후에 시간이 있어요`,
      tone: s.duty.jihoon ? (s.jihoon ? 'mixed' : 'burden') : s.jihoon ? 'help' : 'same',
    });
    if (plan.has('visit')) list.push({ name: '안부 도우미', text: `${dayList(p.visitDays)} 저녁에 복순네 집에 들러요`, tone: 'same' });
    return list;
  },

  conditions(v, plan) {
    const p = v.params;
    const rows = [
      { key: 'boksun', label: '복순', value: `혼자 살아요 · 무릎이 아파 한 번에 ${p.walk} m쯤 걸어요` },
      { key: 'dinner', label: '저녁 식사', value: `${clock(p.dinner)}쯤` },
      { key: 'senior', label: '경로당', value: `집에서 ${p.seniorDistance} m · ${clock(p.seniorClose)}에 닫아요${plan.has('shuttle') ? ` · ${dayList(p.shuttleDays)} ${clock(p.shuttleTime)} 셔틀` : ''}` },
      { key: 'misook', label: '미숙', value: `이웃 · ${dayList(p.misookWalk)} 저녁에 산책해요` },
      { key: 'jihoon', label: '지훈', value: `이웃 · ${dayList(p.jihoonDays)} ${clock(p.jihoonFree)} 이후에 시간이 있어요` },
      { key: 'single', label: '마을 1인 가구', value: `${p.yearsAgo}년 전 ${p.singleBefore}가구 → 지금 ${p.singleNow}가구` },
    ];
    if (plan.has('shelter')) {
      rows.push({ key: 'shelter', label: '마을 쉼터', value: `집에서 ${p.near} m · ${dayList(shelterDays(p, plan))} ${clock(p.shelterOpen)}~${clock(shelterClose(p, plan))}${plan.has('cleanup') ? ' · 이웃이 돌아가며 정리' : ''}` });
    }
    if (plan.has('bench')) rows.push({ key: 'bench', label: '골목 의자', value: `집에서 ${p.near} m · 미숙의 산책길` });
    if (plan.has('visit')) rows.push({ key: 'visit', label: '안부 도우미', value: `${dayList(p.visitDays)} ${clock(p.visitTime)}에 들러요` });
    return rows;
  },

  facts(s, base, v) {
    const p = v.params;
    const lines = [];
    lines.push(s.talk ? `이번 주 저녁 ${s.days}번 중 ${s.talk}번은 누군가와 이야기를 나눴어요.` : `이번 주에도 저녁 ${s.days}번을 모두 혼자 보냈어요.`);
    if (s.dinner) lines.push(`${s.dinner}번은 쉼터에서 이웃과 함께 저녁을 먹었어요.`);
    if (s.places.bench && s.misook) lines.push('골목 의자에 앉아 있으면 산책하던 미숙이 말을 걸어 줬어요.');
    if (s.places.senior) lines.push(`${s.places.senior}번은 셔틀을 타고 경로당에 다녀왔어요.`);
    if (s.visits) lines.push(`안부 도우미가 ${s.visits}번 집에 들렀어요.`);
    if (base && base.talk !== s.talk) lines.push(`전에는 이야기를 나눈 저녁이 ${base.talk}번이었어요.`);
    if (!s.talk) {
      lines.push(`경로당까지는 ${p.seniorDistance} m라 무릎이 아파 걸어가기 어려웠어요.`);
      lines.push('저녁을 먹으며 오늘 하루가 어땠는지 이야기할 사람이 없었어요.');
    } else if (s.alone) lines.push(`아직 ${s.alone}번은 아무와도 이야기하지 못했어요.`);
    else if (s.dinner < s.days) lines.push('저녁밥은 아직 혼자 먹는 날이 있어요.');
    else lines.push('저녁마다 오늘 하루 이야기를 나눌 사람이 있었어요.');
    return lines;
  },
};
