import { clock } from '../time.js';

export const spots = [
  { id: 'gate', label: '현장 입구' },
  { id: 'site-below', label: '건물 아래 자재 구역' },
  { id: 'upper', label: '위층 작업 구역' },
  { id: 'yard', label: '장비 마당' },
  { id: 'rest', label: '마당 한쪽' },
  { id: 'truck', label: '자재 납품 트럭' },
];

function upperTimes(p, plan) {
  return plan.has('split-hours') ? p.splitUpper : p.upper;
}

function active(p, plan, [a, b]) {
  return upperTimes(p, plan).some(([s, e]) => s < b && a < e);
}

function hours([a, b]) {
  return (b - a) / 60;
}

function spans(list) {
  return list.map(([a, b]) => `${clock(a)}~${clock(b)}`).join(', ');
}

export default {
  spots,

  start(v) {
    const p = v.params;
    return { i: 0, sortLeft: p.sortHours, equipLeft: p.equipHours, exposure: 0, protectedHours: 0, paused: 0, idle: 0, sortDone: null, delivered: null, overtime: 0 };
  },

  next(s, v, plan) {
    const p = v.params;
    if (s.i >= p.blocks.length) return null;
    const block = p.blocks[s.i];
    const h = hours(block);
    const on = active(p, plan, block);
    const net = plan.has('net');
    const officer = plan.has('safety-officer');
    const zone = plan.has('zone-control');
    const sortH = Math.min(h, s.sortLeft);
    const equipH = Math.min(h, s.equipLeft);
    const where = !on ? '위층 작업 없음' : net ? '방지망 아래 · 위층 작업 중' : officer ? '그동안 위층 작업을 멈춰요' : '위층 작업이 이어지는 아래';
    const blocked = zone && on;
    return {
      id: `block-${s.i + 1}`,
      t: block[0],
      when: `${clock(block[0])}~${clock(block[1])}`,
      title: '이 시간에 할 일 고르기',
      observed: [
        on ? '위층에서 작업이 이어지고 있어요' : '위층은 조용해요',
        `자재 정리 남은 일 ${s.sortLeft}시간 · 납품 ${clock(p.delivery)}`,
        `장비 정리 남은 일 ${s.equipLeft}시간`,
        net ? '건물 아래에 낙하물 방지망이 있어요' : null,
        blocked ? '위층 작업 중이라 아래 구역 출입이 막혀 있어요' : null,
        officer ? '안전 관리자가 위층과 아래 작업 순서를 맞춰요' : null,
      ].filter(Boolean),
      options: [
        {
          id: 'sort', label: '건물 아래에서 자재 정리하기', feasible: s.sortLeft > 0 && !blocked,
          why: s.sortLeft <= 0 ? '자재 정리를 이미 마쳤어요' : blocked ? '위층 작업 중에는 아래 구역에 들어갈 수 없어요' : '',
          result: `${sortH}시간 · ${where}`, data: { hours: sortH },
        },
        {
          id: 'equip', label: '마당에서 장비 정리하기', feasible: s.equipLeft > 0,
          why: s.equipLeft > 0 ? '' : '장비 정리를 이미 마쳤어요', result: `${equipH}시간`, data: { hours: equipH },
        },
        { id: 'wait', label: plan.has('rest-area') ? '쉬는 곳에서 기다리기' : '마당에서 기다리기', feasible: true, why: '', result: `${h}시간`, data: { hours: 0 } },
      ],
      data: { block, h, on, safe: !on || net || officer },
    };
  },

  rule(d, s, v, plan) {
    const p = v.params;
    const can = (id) => d.options.find((o) => o.id === id).feasible;
    const zone = plan.has('zone-control');
    const later = p.blocks.slice(s.i + 1)
      .filter((b) => b[1] <= p.delivery && !(zone && active(p, plan, b)))
      .reduce((sum, b) => sum + hours(b), 0);
    const must = s.sortLeft > 0 && d.data.block[1] <= p.delivery && later < s.sortLeft;
    if (can('sort') && d.data.safe) return { id: 'sort', why: d.data.on ? '보호를 받을 수 있어서 자재를 정리했어요.' : '위층 작업이 없는 동안 자재를 정리했어요.' };
    if (can('sort') && must) return { id: 'sort', why: '납품 시각까지 자재 정리를 마치려면 지금 해야 했어요.' };
    if (can('equip')) return { id: 'equip', why: d.data.on ? '위층 작업 중이라 건물 아래 대신 마당에서 장비를 정리했어요.' : '장비 정리를 먼저 했어요.' };
    if (can('sort')) return { id: 'sort', why: '남은 자재 정리를 마치려고 했어요.' };
    return { id: 'wait', why: '지금 할 수 있는 일이 없어 기다렸어요.' };
  },

  apply(s, d, option, v, plan) {
    const p = v.params;
    const { block, h, on } = d.data;
    const net = plan.has('net');
    const officer = plan.has('safety-officer');
    const rest = plan.has('rest-area');
    const events = [];
    if (s.i === 0 && plan.has('helmet-check')) events.push({ t: block[0], text: '안전모와 안전화를 점검받았어요', at: 'gate' });
    const done = option.data.hours;
    if (option.id === 'sort') {
      s.sortLeft -= done;
      const note = !on ? '' : net ? ' · 방지망 아래였어요' : officer ? ' · 그동안 위층 작업이 멈췄어요' : ' · 위층에서는 작업이 이어졌어요';
      events.push({ t: block[0], text: `건물 아래에서 자재를 ${done}시간 정리했어요${note}`, at: 'site-below' });
      if (on && net) s.protectedHours += done;
      else if (on && officer) s.paused += done;
      else if (on) s.exposure += done;
      if (s.sortLeft === 0) {
        s.sortDone = block[0] + done * 60;
        events.push({ t: s.sortDone, text: '자재 정리를 마쳤어요', at: 'site-below' });
      }
    } else if (option.id === 'equip') {
      s.equipLeft -= done;
      events.push({ t: block[0], text: `마당에서 장비를 ${done}시간 정리했어요`, at: 'yard' });
    } else {
      events.push({ t: block[0], text: `${rest ? '쉬는 곳' : '마당'}에서 ${h}시간 기다렸어요`, at: rest ? 'rest' : 'yard' });
    }
    s.idle += h - done;
    s.i += 1;
    const last = s.i === p.blocks.length;
    if (last && s.sortLeft > 0) {
      s.overtime = s.sortLeft;
      s.sortDone = p.workEnd + s.sortLeft * 60;
      events.push({ t: p.workEnd, text: `남은 자재 정리를 ${s.sortLeft}시간 더 했어요`, at: 'site-below' });
      s.sortLeft = 0;
    }
    if (s.delivered == null && s.sortLeft === 0 && (block[1] >= p.delivery || last)) {
      s.delivered = Math.max(p.delivery, s.sortDone);
      events.push({
        t: s.delivered,
        text: s.delivered > p.delivery ? `자재 정리가 늦어 ${clock(s.delivered)}에 납품했어요` : `${clock(p.delivery)}에 자재를 납품했어요`,
        at: 'truck',
      });
    }
    if (last) {
      const leave = p.workEnd + s.overtime * 60;
      if (s.equipLeft > 0) events.push({ t: leave, text: `장비 정리 ${s.equipLeft}시간은 내일로 미뤘어요`, at: 'yard' });
      events.push({ t: leave, text: `${clock(leave)}에 퇴근했어요`, at: 'gate' });
    }
    return events;
  },

  summary(s, v, plan) {
    const p = v.params;
    const extraDay = plan.has('split-hours') || s.paused >= 2 ? 1 : 0;
    return {
      exposure: s.exposure,
      protectedHours: s.protectedHours,
      paused: s.paused,
      idle: s.idle,
      sortDone: s.sortDone,
      delivered: s.delivered,
      late: Math.max(0, s.delivered - p.delivery) / 60,
      leave: p.workEnd + s.overtime * 60,
      equipLeft: s.equipLeft,
      extraDay,
      days: p.remainingDays + extraDay,
      upper: spans(upperTimes(p, plan)),
    };
  },

  outcomes(s) {
    return [
      { key: 'exposure', label: '위층 작업이 이어지는 동안 건물 아래에서 일한 시간', value: `${s.exposure + s.protectedHours}시간${s.protectedHours ? ` (그중 방지망 아래 ${s.protectedHours}시간)` : ''}` },
      { key: 'sortDone', label: '자재 정리를 마친 시각', value: clock(s.sortDone) },
      { key: 'delivery', label: '자재 납품', value: s.late ? `${clock(s.delivered)} (${s.late}시간 늦음)` : `${clock(s.delivered)} (제시간)` },
      { key: 'idle', label: '할 일 없이 기다린 시간', value: `${s.idle}시간` },
      { key: 'leave', label: '정우의 퇴근 시각', value: clock(s.leave) },
      { key: 'period', label: '남은 공사 기간', value: `${s.days}일${s.extraDay ? ' (하루 늘어남)' : ''}` },
    ];
  },

  neighbors(s, v, plan) {
    const list = [];
    if (plan.has('split-hours')) list.push({ name: '태식', text: `위층 작업을 ${s.upper}에 해요 · 퇴근이 늦어져요`, tone: 'burden' });
    else if (s.paused) list.push({ name: '태식', text: `아래에서 일하는 동안 위층 작업이 ${s.paused}시간 멈춰요`, tone: 'burden' });
    else list.push({ name: '태식', text: `${s.upper}에 위층에서 일해요`, tone: 'same' });
    if (s.late) list.push({ name: '운송 기사', text: `${s.late}시간 더 기다렸다가 자재를 실어요`, tone: 'burden' });
    return list;
  },

  conditions(v, plan) {
    const p = v.params;
    const rows = [
      { key: 'tasks', label: '정우가 맡은 일', value: `건물 아래 자재 정리 ${p.sortHours}시간 · 마당 장비 정리 ${p.equipHours}시간` },
      { key: 'hours', label: '근무 시간', value: `${clock(p.blocks[0][0])}~${clock(p.workEnd)} · 점심 ${clock(p.lunch[0])}~${clock(p.lunch[1])}` },
      { key: 'delivery', label: '자재 납품', value: `${clock(p.delivery)} · 자재 정리를 마쳐야 실을 수 있어요` },
      { key: 'upper', label: '위층 작업 시간', value: spans(upperTimes(p, plan)) },
      { key: 'below', label: '건물 아래 자재 구역', value: [plan.has('net') ? '낙하물 방지망' : null, plan.has('zone-control') ? '위층 작업 중 출입 통제' : '누구나 드나들어요'].filter(Boolean).join(' · ') },
      { key: 'taesik', label: '태식', value: '위층에서 일하는 동료' },
      { key: 'period', label: '남은 공사 기간', value: `${p.remainingDays}일` },
    ];
    const manage = [plan.has('safety-officer') ? '안전 관리자' : null, plan.has('helmet-check') ? '안전모 점검' : null, plan.has('rest-area') ? '쉬는 곳' : null].filter(Boolean);
    if (manage.length) rows.push({ key: 'manage', label: '현장 관리', value: manage.join(' · ') });
    return rows;
  },

  facts(s, base) {
    const lines = [];
    if (s.exposure) lines.push(`오늘도 위층 작업이 이어지는 동안 건물 아래에서 ${s.exposure}시간 자재를 정리했어요.`);
    else if (s.protectedHours) lines.push('오늘은 방지망 아래에서 자재를 정리했어요.');
    else if (s.paused) lines.push('오늘은 위층 작업이 멈춘 동안 자재를 정리했어요.');
    else lines.push('오늘은 위층 작업이 없는 시간에 자재를 정리했어요.');
    lines.push(`자재 정리는 ${clock(s.sortDone)}에 마쳤어요.`);
    if (s.late) lines.push(`자재 납품이 ${s.late}시간 늦어졌어요.`);
    if (s.idle) lines.push(`할 일이 없어 ${s.idle}시간을 기다렸어요.`);
    if (base && base.exposure !== s.exposure) lines.push(`전에는 위층 작업 아래에서 ${base.exposure}시간을 일했어요.`);
    if (s.exposure) lines.push('내일도 같은 자리에서 일해야 해서 마음이 놓이지 않아요.');
    else if (s.late) lines.push('납품이 늦어져 퇴근길에 마음이 무거웠어요.');
    else lines.push('오늘은 마음 놓고 일했어요.');
    return lines;
  },
};
