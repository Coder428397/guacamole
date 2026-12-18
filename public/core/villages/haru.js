import { clock } from '../time.js';

export const spots = [
  { id: 'home', label: '하루네 집' },
  { id: 'east-gate', label: '동쪽 입구' },
  { id: 'west-gate', label: '서쪽 입구' },
  { id: 'stop', label: '버스 정류장' },
  { id: 'school', label: '학교 가는 버스' },
];

function buses(p, plan) {
  return [plan.has('bus-later') ? p.busLater : p.bus, p.nextBus];
}

function route(p, plan, id) {
  const dist = id === 'east' ? p.eastDistance : p.westDistance;
  const mins = Math.ceil(dist / p.speed);
  const arrive = p.depart + mins;
  const list = buses(p, plan);
  const bus = list.find((b) => b >= arrive) ?? null;
  return { dist, mins, arrive, bus, target: list[0], missed: bus !== list[0] };
}

function myeongja(p, plan) {
  const bus = buses(p, plan).find((b) => b >= p.myeongjaArrive);
  return { wait: bus - p.myeongjaArrive, seated: plan.has('bench'), roof: plan.has('shelter') };
}

export default {
  spots,

  start() {
    return { route: null };
  },

  next(s, v, plan) {
    if (s.route) return null;
    const p = v.params;
    const eastOk = plan.has('ramp-east');
    const option = (id, label, feasible, why) => {
      const r = route(p, plan, id);
      const bus = r.bus == null ? '탈 수 있는 버스가 없어요'
        : r.missed ? `${clock(r.target)} 버스는 떠난 뒤 · ${clock(r.bus)} 버스` : `${clock(r.bus)} 버스를 탈 수 있어요`;
      return { id, label, feasible, why, result: `${r.mins}분 걸려 ${clock(r.arrive)} 도착 · ${bus}`, data: r };
    };
    return {
      id: 'route',
      t: p.depart,
      when: clock(p.depart),
      title: '정류장으로 가는 길 고르기',
      observed: [
        `동쪽 길 ${p.eastDistance} m · 입구에 계단${eastOk ? '과 경사로' : ''}`,
        `서쪽 길 ${p.westDistance} m · 입구가 경사로${plan.has('handrail') ? ' · 난간' : ''}`,
        `휠체어로 분당 ${p.speed} m를 가요`,
        `타려는 버스 ${clock(buses(p, plan)[0])} · 다음 버스 ${clock(p.nextBus)}`,
        plan.has('sign') ? '정류장 안내판에 버스가 오는 시각이 나와요' : null,
      ].filter(Boolean),
      options: [
        option('east', `동쪽 길로 가기 (${p.eastDistance} m)`, eastOk, eastOk ? '' : '입구가 계단이라 휠체어로 지나갈 수 없어요'),
        option('west', `서쪽 길로 가기 (${p.westDistance} m)`, true, ''),
      ],
    };
  },

  rule(d) {
    const best = d.options.filter((o) => o.feasible).sort((a, b) => a.data.arrive - b.data.arrive)[0];
    return { id: best.id, why: '버스를 놓치지 않으려고 갈 수 있는 길 중 가장 빨리 도착하는 길로 갔어요.' };
  },

  apply(s, d, option, v) {
    const p = v.params;
    const r = option.data;
    Object.assign(s, r, { route: option.id });
    const side = option.id === 'east' ? '동쪽' : '서쪽';
    const events = [
      { t: p.depart, text: '집에서 출발했어요', at: 'home' },
      { t: r.arrive, text: `${side} 길 ${r.dist} m를 ${r.mins}분 동안 지나 정류장에 도착했어요`, at: 'stop', via: [`${option.id}-gate`] },
    ];
    if (r.missed) events.push({ t: r.arrive, text: `${clock(r.target)} 버스는 이미 떠났어요`, at: 'stop' });
    if (r.bus != null) {
      const school = r.bus + p.ride;
      const late = Math.max(0, school - p.classStart);
      events.push({ t: r.bus, text: `${clock(r.bus)} 버스를 탔어요 · 정류장에서 ${r.bus - r.arrive}분 기다렸어요`, at: 'school' });
      events.push({ t: school, text: `학교에 ${clock(school)}에 도착했어요 · 수업 시작 ${clock(p.classStart)}${late ? ` · ${late}분 늦었어요` : ''}`, at: 'school' });
    }
    return events;
  },

  summary(s, v, plan) {
    const p = v.params;
    const school = s.bus == null ? null : s.bus + p.ride;
    return {
      route: s.route,
      dist: s.dist,
      mins: s.mins,
      arrive: s.arrive,
      bus: s.bus,
      target: s.target,
      missed: s.missed,
      wait: s.bus == null ? null : s.bus - s.arrive,
      school,
      late: school == null ? null : Math.max(0, school - p.classStart),
      myeongja: myeongja(p, plan),
    };
  },

  outcomes(s) {
    return [
      { key: 'route', label: '하루가 지나간 길', value: s.route === 'east' ? `동쪽 길 (${s.dist} m)` : `서쪽 길 (${s.dist} m)` },
      { key: 'arrive', label: '하루가 정류장에 도착한 시각', value: clock(s.arrive) },
      { key: 'bus', label: '하루가 탄 버스', value: s.missed ? `${clock(s.bus)} 버스 (${clock(s.target)} 버스는 놓침)` : `${clock(s.bus)} 버스` },
      { key: 'wait', label: '하루가 정류장에서 기다린 시간', value: `${s.wait}분` },
      { key: 'school', label: '학교 도착', value: `${clock(s.school)}${s.late ? ` (수업 시작보다 ${s.late}분 늦음)` : ' (수업 시작 전)'}` },
      { key: 'myeongja', label: '명자가 버스를 기다린 방법', value: `${s.myeongja.wait}분 동안 ${s.myeongja.seated ? '앉아서' : '서서'}` },
    ];
  },

  neighbors(s, v, plan) {
    const p = v.params;
    const m = s.myeongja;
    const later = plan.has('bus-later');
    const list = [{
      name: '명자',
      text: `${clock(p.myeongjaArrive)}에 정류장에 도착해 버스가 올 때까지 ${m.wait}분 동안 ${m.seated ? '의자에 앉아' : '서서'} 기다려요${m.roof ? ' · 지붕 아래' : ''}`,
      tone: later ? (m.seated ? 'mixed' : 'burden') : m.seated ? 'help' : 'same',
    }];
    if (later) {
      list.push({ name: '버스 승객', text: `${clock(p.bus)} 버스로 다니던 승객은 ${p.busLater - p.bus}분 늦게 출발해요`, tone: 'burden' });
    }
    return list;
  },

  conditions(v, plan) {
    const p = v.params;
    const stop = [plan.has('bench') ? '의자' : null, plan.has('shelter') ? '지붕' : null, plan.has('sign') ? '도착 안내판' : null].filter(Boolean);
    return [
      { key: 'depart', label: '하루가 집에서 나서는 시각', value: clock(p.depart) },
      { key: 'speed', label: '하루의 이동', value: `휠체어 · 분당 ${p.speed} m` },
      { key: 'east', label: '동쪽 길', value: `${p.eastDistance} m · 입구 계단${plan.has('ramp-east') ? ' · 계단 옆 경사로' : ''}` },
      { key: 'west', label: '서쪽 길', value: `${p.westDistance} m · 입구 경사로${plan.has('handrail') ? ' · 난간' : ''}` },
      { key: 'bus', label: '버스 출발', value: buses(p, plan).map(clock).join(', ') },
      { key: 'ride', label: '버스로 학교까지', value: `${p.ride}분 · 수업 시작 ${clock(p.classStart)}` },
      { key: 'myeongja', label: '명자', value: `같은 단지 · 동쪽 길로 ${clock(p.myeongjaArrive)}에 정류장 도착 · 오래 서 있기 어려워요` },
      { key: 'stop', label: '정류장', value: stop.length ? stop.join(' · ') : '버스 표지판' },
    ];
  },

  facts(s, base) {
    const lines = [];
    lines.push(s.route === 'east' ? `오늘은 동쪽 길로 ${s.mins}분 만에 정류장에 도착했어요.` : `오늘도 서쪽 길로 ${s.mins}분 동안 돌아서 갔어요.`);
    lines.push(s.missed ? `정류장에 ${clock(s.arrive)}에 도착했을 때 ${clock(s.target)} 버스는 이미 떠난 뒤였어요.` : `${clock(s.arrive)}에 도착해서 ${clock(s.bus)} 버스를 탔어요.`);
    if (base && base.arrive !== s.arrive) lines.push(`전에는 ${clock(base.arrive)}에 정류장에 도착했어요.`);
    lines.push(s.late ? `학교에는 수업이 시작하고 ${s.late}분 뒤에 도착했어요.` : '수업이 시작하기 전에 학교에 도착했어요.');
    if (s.late) lines.push('아직도 아침마다 수업에 늦을까 봐 마음이 급해요.');
    else if (s.wait >= 10) lines.push(`정류장에서 ${s.wait}분을 기다리는 건 여전히 길게 느껴져요.`);
    else lines.push('이 길로 계속 다닐 수 있으면 좋겠어요.');
    return lines;
  },
};
