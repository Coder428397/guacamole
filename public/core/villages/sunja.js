import { DAYS, clock } from '../time.js';

export const spots = [
  { id: 'field', label: '순자네 밭' },
  { id: 'home', label: '순자네 집' },
  { id: 'store', label: '영식의 마을 가게' },
  { id: 'bus-stop', label: '버스 정류장' },
  { id: 'market', label: '읍내로 가는 길' },
  { id: 'stand', label: '집 앞 길가' },
  { id: 'storage', label: '마을 창고' },
  { id: 'notice', label: '마을 게시판' },
  { id: 'neighbors', label: '이웃집' },
];

const PLACE = { stand: '집 앞 판매대', market: '읍내 장터', store: '마을 가게', wholesale: '도매상' };
const ORDER = ['stand', 'market', 'store', 'wholesale'];

function dayLabel(day) {
  return day >= 7 ? `다음 주 ${DAYS[day % 7]}` : DAYS[day];
}

function dayList(days) {
  return `${days.map((d) => DAYS[d]).join('·')}요일`;
}

function fresh(p, plan) {
  return plan.has('cold-storage') ? p.coldFresh : p.fresh;
}

function storeDays(p, plan) {
  return plan.has('store-day') ? p.storeDaysMore : p.storeDays;
}

function carry(p, plan) {
  return Math.min(p.marketCap, plan.has('shared-truck') ? p.truck : p.bus);
}

// 싱싱한 동안 상추를 팔 수 있는 자리를 날짜와 시각 순으로 늘어놓는다.
function slots(p, plan, harvest) {
  const list = [];
  for (let day = harvest; day <= harvest + fresh(p, plan); day += 1) {
    const dow = day % 7;
    if (plan.has('unmanned-stand')) list.push({ kind: 'stand', day, t: p.standTime, cap: p.standCap });
    if (p.marketDays.includes(dow)) list.push({ kind: 'market', day, t: p.marketTime, cap: carry(p, plan) });
    if (storeDays(p, plan).includes(dow)) list.push({ kind: 'store', day, t: p.storeTime, cap: p.storeCap });
    if (plan.has('cold-storage') && dow === p.wholesaleDay) list.push({ kind: 'wholesale', day, t: p.wholesaleTime, cap: p.wholesaleCap });
  }
  return list.sort((a, b) => a.day - b.day || a.t - b.t);
}

function allocate(s, p, plan, harvest, kinds) {
  let left = p.boxes;
  const parts = [];
  for (const slot of slots(p, plan, harvest)) {
    if (!kinds.includes(slot.kind) || left <= 0) continue;
    const key = `${slot.kind}-${slot.day}`;
    const take = Math.min(left, slot.cap - (s.used[key] ?? 0));
    if (take <= 0) continue;
    parts.push({ ...slot, key, boxes: take });
    left -= take;
  }
  const trips = parts.filter((x) => x.kind === 'market' || x.kind === 'store').length;
  return { parts, sold: p.boxes - left, left, trips };
}

function describe(a) {
  if (!a.sold) return '싱싱할 때 팔 수 있는 곳이 없어요';
  const where = a.parts.map((x) => `${dayLabel(x.day)} ${PLACE[x.kind]} ${x.boxes}상자`).join(' · ');
  return `${where} → ${a.sold}상자 팔고 ${a.left}상자 남아요`;
}

const WHY_NOT = {
  store: '싱싱할 때 가게가 문을 여는 날이 없거나 더 맡길 수 없어요',
  market: '싱싱할 때 장터가 서지 않거나 더 실을 수 없어요',
  stand: '판매대에 더 내놓을 수 없어요',
  wholesale: '도매상이 오는 날까지 싱싱하지 않아요',
  all: '싱싱할 때 팔 수 있는 곳이 없어요',
};

export default {
  spots,

  start() {
    return { i: 0, used: {}, sold: {}, unsold: 0, shared: 0, trips: 0, byKind: { stand: 0, market: 0, store: 0, wholesale: 0 } };
  },

  next(s, v, plan) {
    const p = v.params;
    if (s.i >= p.harvests.length) return null;
    const harvest = p.harvests[s.i];
    const make = (id, label, kinds) => {
      const a = allocate(s, p, plan, harvest, kinds);
      return { id, label, feasible: a.sold > 0, why: a.sold > 0 ? '' : WHY_NOT[id], result: describe(a), data: a };
    };
    const truck = plan.has('shared-truck');
    const options = [
      make('store', '영식의 가게에 맡기기', ['store']),
      make('market', truck ? '공동 트럭으로 장터에 보내기' : '버스로 장터에 가져가기', ['market']),
    ];
    if (plan.has('unmanned-stand')) options.push(make('stand', '집 앞 판매대에 내놓기', ['stand']));
    if (plan.has('cold-storage')) options.push(make('wholesale', '저온 창고에 두었다가 도매상에게 넘기기', ['wholesale']));
    options.push(make('all', '팔 수 있는 곳에 나눠 팔기', ORDER));
    options.push({ id: 'share', label: '이웃에게 나눠 주기', feasible: true, why: '', result: `${p.boxes}상자를 나눠 줘요 · 파는 상추는 없어요`, data: { parts: [], sold: 0, left: p.boxes, trips: 0 } });
    const f = fresh(p, plan);
    return {
      id: `harvest-${harvest}`,
      day: harvest,
      t: p.harvestTime,
      when: `${DAYS[harvest]}요일 아침 ${clock(p.harvestTime)}`,
      title: '딴 상추를 어디에 팔지 고르기',
      observed: [
        `상추 ${p.boxes}상자를 땄어요`,
        `딴 날부터 ${f}일 동안 싱싱해요 (${dayLabel(harvest)}~${dayLabel(harvest + f)})`,
        `마을 가게는 ${dayList(storeDays(p, plan))}에 열어요 · 하루 ${p.storeCap}상자까지 맡아요`,
        `읍내 장터는 ${dayList(p.marketDays)} · ${truck ? '공동 트럭' : '버스'}로 한 번에 ${carry(p, plan)}상자`,
        plan.has('unmanned-stand') ? `집 앞 판매대에 하루 ${p.standCap}상자씩 내놓을 수 있어요` : null,
        plan.has('cold-storage') ? `저온 창고에서는 ${p.coldFresh}일 동안 싱싱해요 · ${DAYS[p.wholesaleDay]}요일에 도매상이 ${p.wholesaleCap}상자까지 가져가요` : null,
        plan.has('notice') ? '마을 게시판에 상추 파는 날을 붙여 두었어요' : null,
      ].filter(Boolean),
      options,
      data: { harvest, last: harvest + f },
    };
  },

  rule(d) {
    const sells = d.options.filter((o) => o.feasible && o.id !== 'share');
    if (!sells.length) return { id: 'share', why: '싱싱할 때 팔 수 있는 곳이 없어서 이웃에게 나눠 줬어요.' };
    const best = [...sells].sort((a, b) => b.data.sold - a.data.sold || a.data.trips - b.data.trips)[0];
    const tie = sells.some((o) => o !== best && o.data.sold === best.data.sold && o.data.trips > best.data.trips);
    return { id: best.id, why: tie ? '같은 양을 팔 수 있다면 덜 오가는 방법을 골랐어요.' : '상추를 가장 많이 팔 수 있는 방법을 골랐어요.' };
  },

  apply(s, d, option, v, plan) {
    const p = v.params;
    const { harvest, last } = d.data;
    const a = option.data;
    const truck = plan.has('shared-truck');
    const events = [{ day: harvest, t: p.harvestTime, text: `밭에서 상추 ${p.boxes}상자를 땄어요`, at: 'field' }];
    for (const part of a.parts) {
      s.used[part.key] = (s.used[part.key] ?? 0) + part.boxes;
      s.byKind[part.kind] += part.boxes;
      const e = { day: part.day, t: part.t };
      if (part.kind === 'market') Object.assign(e, { text: `${truck ? '공동 트럭' : '버스'}에 ${part.boxes}상자를 싣고 장터에서 팔았어요`, at: 'market', via: [truck ? 'store' : 'bus-stop'] });
      if (part.kind === 'store') Object.assign(e, { text: `영식의 가게에 ${part.boxes}상자를 맡겨 팔았어요`, at: 'store' });
      if (part.kind === 'stand') Object.assign(e, { text: `집 앞 판매대에 ${part.boxes}상자를 내놓아 팔았어요`, at: 'stand' });
      if (part.kind === 'wholesale') Object.assign(e, { text: `도매상이 저온 창고에서 ${part.boxes}상자를 가져갔어요`, at: 'storage' });
      events.push(e);
    }
    s.trips += a.trips;
    s.sold[harvest] = a.sold;
    if (option.id === 'share') {
      s.shared += p.boxes;
      events.push({ day: harvest, t: p.harvestTime + 60, text: `이웃에게 상추 ${p.boxes}상자를 나눠 줬어요`, at: 'neighbors' });
    } else if (a.left > 0) {
      s.unsold += a.left;
      events.push({ day: last, t: p.wiltTime, text: `팔지 못한 ${a.left}상자가 시들었어요`, at: 'home' });
    }
    s.i += 1;
    return events;
  },

  summary(s, v) {
    const p = v.params;
    const byHarvest = p.harvests.map((day) => ({ day, sold: s.sold[day] ?? 0 }));
    return {
      total: p.boxes * p.harvests.length,
      sold: byHarvest.reduce((sum, h) => sum + h.sold, 0),
      unsold: s.unsold,
      shared: s.shared,
      trips: s.trips,
      byHarvest,
      byKind: { ...s.byKind },
    };
  },

  outcomes(s) {
    const where = ORDER.filter((k) => s.byKind[k] > 0).map((k) => `${PLACE[k]} ${s.byKind[k]}상자`).join(' · ');
    const rows = [
      { key: 'sold', label: '판 상추', value: `${s.sold}상자 / ${s.total}상자` },
      ...s.byHarvest.map((h) => ({ key: `harvest-${h.day}`, label: `${DAYS[h.day]}요일에 딴 상추 중 판 양`, value: `${h.sold}상자` })),
      { key: 'unsold', label: '팔지 못하고 시든 상추', value: `${s.unsold}상자` },
      { key: 'where', label: '판 곳', value: where || '없음' },
      { key: 'trips', label: '상추를 팔러 오간 횟수', value: `${s.trips}번` },
    ];
    if (s.shared) rows.push({ key: 'shared', label: '이웃에게 나눠 준 상추', value: `${s.shared}상자` });
    return rows;
  },

  neighbors(s, v, plan) {
    const p = v.params;
    const more = plan.has('store-day');
    const truck = plan.has('shared-truck');
    const work = [more ? `${dayList(p.storeDaysMore)}에 가게 문을 열어요` : null, truck ? `${dayList(p.marketDays)}에 공동 트럭을 몰고 장터에 가요` : null].filter(Boolean);
    const list = [{
      name: '영식',
      text: work.length ? `${work.join(' · ')} · 일하는 시간이 늘어요` : `지금처럼 ${dayList(p.storeDays)}에만 가게 문을 열어요`,
      tone: work.length ? 'burden' : 'same',
    }];
    if (more || plan.has('unmanned-stand')) {
      list.push({ name: '마을 어르신들', text: more ? '가게에서 장을 볼 수 있는 날이 늘어요' : '집 앞 판매대에서 상추를 살 수 있어요', tone: 'help' });
    }
    if (s.shared) list.push({ name: '이웃', text: `상추 ${s.shared}상자를 나눠 받아요`, tone: 'help' });
    return list;
  },

  conditions(v, plan) {
    const p = v.params;
    const rows = [
      { key: 'harvest', label: '순자가 상추를 따는 날', value: `${dayList(p.harvests)} 아침 · 한 번에 ${p.boxes}상자` },
      { key: 'fresh', label: '상추가 싱싱한 기간', value: `딴 날부터 ${p.fresh}일${plan.has('cold-storage') ? ` · 저온 창고에 두면 ${p.coldFresh}일` : ''}` },
      { key: 'store', label: '영식의 마을 가게', value: `${dayList(storeDays(p, plan))}에 열어요 · 하루 ${p.storeCap}상자까지 맡아요` },
      { key: 'store-before', label: '예전 가게 문 여는 날', value: `${p.storeBefore} (주민이 많던 때)` },
      { key: 'market', label: '읍내 장터', value: `${dayList(p.marketDays)} · 하루 ${p.marketCap}상자까지 팔 수 있어요` },
      { key: 'carry', label: '장터까지 가는 방법', value: plan.has('shared-truck') ? `공동 트럭 · 한 번에 ${carry(p, plan)}상자` : `버스 · 한 번에 ${p.bus}상자` },
      { key: 'people', label: '마을 주민 수', value: `${p.yearsAgo}년 전 ${p.peopleBefore}명 → 지금 ${p.peopleNow}명` },
    ];
    if (plan.has('unmanned-stand')) rows.push({ key: 'stand', label: '집 앞 무인 판매대', value: `하루 ${p.standCap}상자` });
    if (plan.has('cold-storage')) rows.push({ key: 'cold', label: '저온 창고', value: `${p.coldFresh}일 동안 싱싱 · ${DAYS[p.wholesaleDay]}요일 도매상이 ${p.wholesaleCap}상자까지` });
    if (plan.has('notice')) rows.push({ key: 'notice', label: '마을 게시판', value: '상추 파는 날 안내' });
    return rows;
  },

  facts(s, base) {
    const lines = [`이번 주에 딴 상추 ${s.total}상자 중 ${s.sold}상자를 팔았어요.`];
    lines.push(s.byHarvest.map((h, i) => `${DAYS[h.day]}요일에 딴 상추는 ${h.sold}상자${i === s.byHarvest.length - 1 ? '를 팔았어요.' : ','}`).join(' '));
    if (s.unsold) lines.push(`팔지 못한 ${s.unsold}상자는 시들어 버렸어요.`);
    if (s.shared) lines.push(`${s.shared}상자는 이웃에게 나눠 줬어요.`);
    if (base && base.sold !== s.sold) lines.push(`전에는 ${base.sold}상자를 팔았어요.`);
    if (s.unsold) lines.push('애써 키운 상추가 시드는 걸 보면 아직 마음이 아파요.');
    else if (s.trips >= 4) lines.push(`상추를 팔러 ${s.trips}번 오가느라 다리가 아팠어요.`);
    else lines.push('이번 주에는 딴 상추를 버리지 않았어요.');
    return lines;
  },
};
