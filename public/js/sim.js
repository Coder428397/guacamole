// 도토리 마을 시뮬레이터 — 서버와 브라우저가 같은 파일을 쓴다.
// 여기서는 '계산'만 한다: 조건 적용, 가능한 행동 판별, 시간·비용 계산.
// 주민의 말(편지)은 만들지 않는다. 그것은 AI 주민의 몫이고, 판단은 학생의 몫이다.

export const TOPICS = {
  housing: {
    no: '①', label: '주택 및 교통 문제',
    concept: '일자리를 찾아 인구가 모이면 집값과 통근 거리에 어떤 변화가 생길까?',
    guide: '주택가에서 가장 가까운 정류장을 지도에 표시하세요. 지도상 거리와 실제로 갈 수 있는 길의 거리가 같은지 확인하려면 어떤 자료가 더 필요할까요?',
    data: '공공데이터포털 · 전국버스정류소표준데이터',
    url: 'https://www.data.go.kr/data/15096280/standard.do',
  },
  environment: {
    no: '②', label: '환경 문제',
    concept: '공장과 자동차가 늘면 주변의 공기와 하천은 어떻게 달라질까?',
    guide: '두 측정소의 같은 시간대 자료를 비교하거나 한 측정소의 시간대별 변화를 살펴보세요. 미세먼지 농도만으로 어느 시설이 원인인지 알 수 있을까요?',
    data: '국립환경과학원 · 일반대기환경측정망 1시간 확정 자료',
    url: 'https://www.data.go.kr/data/15150375/fileData.do',
  },
  labor: {
    no: '③', label: '노동 문제',
    concept: '생산 방식과 근무 시간이 바뀌면 일하는 사람의 생활은 어떻게 달라질까?',
    guide: '한 지역의 근로시간이 시기에 따라 어떻게 달라졌는지 비교하세요. 통계에 포함된 노동자의 범위는 어디까지인가요? 평균값으로 개인의 근무표를 알아낼 수 있을까요?',
    data: '서울특별시 · 상용근로자 근로시간 및 월급여 통계',
    url: 'https://www.data.go.kr/data/15085381/fileData.do',
  },
  rural: {
    no: '④', label: '촌락의 쇠퇴',
    concept: '젊은 층이 떠난 촌락에서는 어떤 시설을 유지하기 어려워질까?',
    guide: '한 읍이나 면을 고른 뒤 두 시점의 연령별 인구를 비교하세요. 마을의 시설 운영이 바뀌었는지 확인하려면 어떤 지역 자료를 함께 보면 좋을까요?',
    data: "행정안전부 · 주민등록 인구통계 '연령별 인구현황'",
    url: 'https://jumin.mois.go.kr',
  },
  indifference: {
    no: '⑤', label: '타인에 대한 무관심과 이기주의',
    concept: '이웃 간 교류가 줄면 공동의 일을 나누어 맡는 데 어떤 어려움이 생길까?',
    guide: '어려울 때 도움을 청할 사람이 있는지 조사한 자료를 찾아보세요. 통계만으로 누군가를 이기적이라고 판단할 수 없습니다. 이웃의 참여를 가로막은 사정도 생각해 보세요.',
    data: '서울특별시 · 사회적 관계망 통계',
    url: 'https://www.data.go.kr/data/15084862/fileData.do',
  },
};

export const ZONES = ['A', 'B', 'C', 'D', 'E'];

// 사업을 켰을 때 마을 화면에 놓이는 소품 종류
/** 켠 사업의 소품을 마을 어디에 세울지. 비워 두면 종류와 마을 배경에 맞춰 알아서 놓는다. */
export const PLACES = { '': '알아서 놓기', home: '집 앞', stop: '길가·정류장', road: '찻길 위', landmark: '큰 건물 앞', park: '길 건너 공원', lot: '길 건너 빈터' };

export const PROPS = {
  bench: '의자·벤치', ramp: '경사로', bus: '버스', hall: '건물·회관', bridge: '다리',
  sign: '안내판·전광판', net: '안전망', fence: '울타리·구역', box: '상자·물품',
  shop: '가게·판매대', cooler: '보관함', truck: '트럭', table: '밥상·탁자',
  lamp: '가로등·불빛', tree: '나무·숲', shelter: '지붕·쉼터',
  person: '사람·돌보는 이', clock: '시계·시간 바꾸기', calendar: '달력·요일표', helmet: '안전모·보호구', coins: '지원금·도토리', sensor: '측정기',
};

// ───────────────────────── 시간 ─────────────────────────

/** "08:50", "8:50", "오전 9시", "9시 10분" → 자정부터의 분. 해석할 수 없으면 null */
export function parseTime(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})\s*[:：]\s*(\d{2})$/);
  if (m) return +m[1] * 60 + +m[2];
  m = s.match(/(오전|오후|아침|낮|저녁|밤)?\s*(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분)?/);
  if (m) {
    let h = +m[2];
    if (/오후|저녁|밤/.test(m[1] || '') && h < 12) h += 12;
    return h * 60 + (+m[3] || 0);
  }
  return null;
}

/** 분 → "8:55" */
export function fmtClock(min) {
  if (min == null) return '';
  const h = Math.floor(min / 60), m = min % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

/** 분 → "8시 55분", "오후 6시 40분" */
export function fmtTimeK(min) {
  if (min == null) return '';
  const h = Math.floor(min / 60), m = min % 60;
  const head = h > 12 ? `오후 ${h - 12}시` : h === 12 ? '낮 12시' : `${h}시`;
  return m ? `${head} ${m}분` : head;
}

/** 조건 값이 시각이면 사람이 읽기 좋게 바꾼다 */
export function fmtCondValue(cond, value) {
  if (cond && cond.time) {
    const t = parseTime(value);
    if (t != null) return fmtTimeK(t);
  }
  return value;
}

// ───────────────────────── 조건과 사업 ─────────────────────────

/** 처음 조건에 켜진 사업을 차례로 적용한 현재 마을 상태 */
export function conditionState(village, projectIds = []) {
  const ids = new Set(projectIds);
  const active = (village.projects || []).filter((p) => ids.has(p.id));
  const map = {};
  const by = {};
  for (const c of village.conditions || []) map[c.id] = c.value;
  const conflicts = [];
  for (const p of active) {
    for (const s of p.sets || []) {
      if (!(s.cond in map)) continue;
      if (by[s.cond]) conflicts.push({ cond: s.cond, first: by[s.cond], second: p.id });
      map[s.cond] = s.value;
      by[s.cond] = p.id;
    }
  }
  const list = (village.conditions || []).map((c) => ({
    id: c.id,
    name: c.name,
    value: map[c.id],
    shown: fmtCondValue(c, map[c.id]),
    base: c.value,
    baseShown: fmtCondValue(c, c.value),
    changed: map[c.id] !== c.value,
    by: by[c.id] || null,
    kind: c.kind || 'assumed',
    time: !!c.time,
  }));
  const cost = active.reduce((sum, p) => sum + (Number(p.cost) || 0), 0);
  return { map, list, conflicts, cost, active };
}

export function projectCost(village, projectIds = []) {
  return conditionState(village, projectIds).cost;
}

// ───────────────────────── 주민 행동 ─────────────────────────

function evalAction(village, resident, action, state) {
  const blockedBy = [];
  for (const r of action.requires || []) {
    const need = Array.isArray(r.value) ? r.value : [r.value];
    const have = state.map[r.cond];
    if (!need.includes(have)) {
      const c = (village.conditions || []).find((x) => x.id === r.cond);
      blockedBy.push({
        cond: r.cond,
        name: c ? c.name : r.cond,
        have: c ? fmtCondValue(c, have) : have,
        need: need.map((v) => (c ? fmtCondValue(c, v) : v)),
      });
    }
  }
  const depart = parseTime(resident.depart);
  const speed = Number(resident.speed) || 0;
  const distance = Number(action.distance) || null;
  let minutes = null;
  if (action.minutes !== undefined && action.minutes !== null && action.minutes !== '') minutes = Number(action.minutes);
  else if (distance && speed) minutes = Math.ceil(distance / speed);
  let arrive = parseTime(action.arrive);
  if (arrive == null && depart != null && minutes != null) arrive = depart + minutes;
  const deadline = resident.deadlineCond ? parseTime(state.map[resident.deadlineCond]) : parseTime(resident.deadline);
  let onTime = null, spare = null, late = null;
  if (arrive != null && deadline != null) {
    onTime = arrive <= deadline;
    if (onTime) spare = deadline - arrive;
    else late = arrive - deadline;
  }
  const achieves = !!action.achieves;
  return {
    id: action.id,
    label: action.label,
    available: blockedBy.length === 0,
    blockedBy,
    distance,
    minutes,
    depart,
    arrive,
    deadline,
    onTime,
    spare,
    late,
    achieves,
    goalMet: achieves && onTime !== false,
    say: action.say || '',
  };
}

/**
 * 마을을 한 번 실행한다.
 * choices: { [주민 id]: { actionId, reason, lookedAt, by } } — AI 주민이 고른 행동.
 * 없으면 '규칙'대로 고른다: 목록에서 지금 가능한 첫 번째 행동(제작 모둠이 정한 선호 순서).
 */
export function simulate(village, projectIds = [], choices = {}) {
  const state = conditionState(village, projectIds);
  const residents = (village.residents || []).map((r) => {
    const options = (r.actions || []).map((a) => evalAction(village, r, a, state));
    const avail = options.filter((o) => o.available);
    const ruleId = avail.length ? avail[0].id : null;
    let chosenId = ruleId;
    let by = avail.length ? 'rule' : 'none';
    let reason = '';
    let lookedAt = [];
    const c = choices[r.id];
    if (c && avail.some((o) => o.id === c.actionId)) {
      chosenId = c.actionId;
      by = c.by || 'ai';
      reason = c.reason || '';
      lookedAt = Array.isArray(c.lookedAt) ? c.lookedAt : [];
    }
    return {
      id: r.id,
      name: r.name,
      profile: r.profile || '',
      goal: r.goal || '',
      deadlineLabel: r.deadlineLabel || '기준 시각',
      timeWord: r.timeWord || '도착',
      options,
      ruleId,
      chosenId,
      by,
      reason,
      lookedAt,
    };
  });
  return {
    projects: (village.projects || []).filter((p) => projectIds.includes(p.id)).map((p) => p.id),
    cost: state.cost,
    conditions: state.list,
    conflicts: state.conflicts,
    residents,
  };
}

export function chosenOption(runResident) {
  return runResident.options.find((o) => o.id === runResident.chosenId) || null;
}

/** 실행 결과 한 줄 요약에 쓰는 사실들: ["850m", "17분", "9시 7분 도착", "버스 출발보다 7분 늦음"] */
export function optionFacts(opt, runResident) {
  if (!opt) return [];
  const out = [];
  const word = runResident.timeWord || '도착';
  if (opt.distance) out.push(`${opt.distance.toLocaleString('ko-KR')}m`);
  if (opt.minutes != null) out.push(`${opt.minutes}분 걸림`);
  if (opt.arrive != null) out.push(`${fmtTimeK(opt.arrive)} ${word}`);
  if (opt.onTime === true) out.push(`${deadlineText(opt, runResident)}까지 ${opt.spare}분 남음`);
  if (opt.onTime === false) out.push(`${deadlineText(opt, runResident)}보다 ${opt.late}분 늦음`);
  return out;
}

/** 두 실행을 주민별로 나란히 놓는다 (초기 ↔ 수정본 비교) */
export function compareRuns(before, after) {
  if (!before || !after) return [];
  return after.residents.map((ra) => {
    const rb = before.residents.find((x) => x.id === ra.id);
    const a = chosenOption(ra);
    const b = rb ? chosenOption(rb) : null;
    return {
      id: ra.id,
      name: ra.name,
      before: b ? { label: b.label, facts: optionFacts(b, rb), goalMet: b.goalMet } : null,
      after: a ? { label: a.label, facts: optionFacts(a, ra), goalMet: a.goalMet } : null,
      changed: !b || !a || b.id !== a.id || b.arrive !== a.arrive || b.deadline !== a.deadline,
    };
  });
}

/** 제작한 마을에 빠진 것이 없는지 살핀다. 문제 목록을 돌려준다(없으면 빈 배열). */
export function validateVillage(v) {
  const issues = [];
  if (!v.name || !v.name.trim()) issues.push('가상 마을 이름을 적어 주세요.');
  if (!v.conditions || v.conditions.length === 0) issues.push('마을 조건을 한 가지 이상 만들어 주세요.');
  if (!v.residents || v.residents.length < 2) issues.push('주민은 두 사람이 필요해요. 같은 상황에서 서로 다르게 행동할 수 있어야 해요.');
  if (!v.projects || v.projects.length === 0) issues.push('해결 모둠이 바꿀 수 있는 조건(사업)을 한 가지 이상 만들어 주세요.');
  const condIds = new Set((v.conditions || []).map((c) => c.id));
  for (const p of v.projects || []) {
    if (!p.name || !p.name.trim()) issues.push('이름이 없는 사업이 있어요.');
    if (!(Number(p.cost) > 0)) issues.push(`'${p.name || '사업'}'의 비용(도토리)을 1 이상으로 적어 주세요.`);
    if (!p.sets || p.sets.length === 0) issues.push(`'${p.name || '사업'}'이 어떤 조건을 바꾸는지 정해 주세요.`);
    for (const s of p.sets || []) if (!condIds.has(s.cond)) issues.push(`'${p.name}'이 바꾸는 조건을 찾을 수 없어요.`);
  }
  for (const r of v.residents || []) {
    if (!r.name || !r.name.trim()) issues.push('이름이 없는 주민이 있어요.');
    if (!r.goal || !r.goal.trim()) issues.push(`${r.name || '주민'}의 목표를 적어 주세요.`);
    if (!r.actions || r.actions.length === 0) issues.push(`${r.name || '주민'}이 할 수 있는 행동을 적어 주세요.`);
    for (const a of r.actions || []) {
      for (const q of a.requires || []) if (!condIds.has(q.cond)) issues.push(`${r.name}의 행동 '${a.label}'에 없는 조건이 걸려 있어요.`);
    }
  }
  // 사업을 어떻게 조합해도 '아무 행동도 할 수 없는 주민'이 생기지 않아야 한다.
  if (!issues.length) {
    const ps = (v.projects || []).slice(0, 10);
    const stuck = new Set();
    for (let mask = 0; mask < 1 << ps.length; mask++) {
      const ids = ps.filter((_, i) => mask & (1 << i)).map((p) => p.id);
      for (const r of simulate(v, ids).residents) {
        if (!r.chosenId && !stuck.has(r.id)) {
          stuck.add(r.id);
          const names = ps.filter((p) => ids.includes(p.id)).map((p) => p.name).join(', ') || '처음 상태';
          issues.push(`${r.name}은(는) [${names}]일 때 할 수 있는 행동이 없어요. 언제나 할 수 있는 행동을 하나 넣어 주세요.`);
        }
      }
    }
  }
  return issues;
}

// ───────────────────────── 수업 흐름 ─────────────────────────

/** 실행 결과에서 '저녁 7시(오후 7시)'처럼 겹치는 표현을 피한다 */
export function deadlineText(opt, runResident) {
  const label = runResident.deadlineLabel || '기준 시각';
  return /\d\s*시/.test(label) ? label : `${label}(${fmtTimeK(opt.deadline)})`;
}

/** 해결 모둠이 지금 어느 단계인지 (학생 화면의 '지금 할 일'과 교사 화면의 진행표가 같이 쓴다) */
/** 화면 아래 띠에 보이는 다섯 큰 단계 */
export const PHASES = ['첫 편지', '문제 찾기', '1차 수정본', '두 편지 판단', '최종본'];
const PHASE_OF = {
  wait: 0, letter: 1, run: 2, problem: 2, waitTeacher: 2, recheck: 2, first: 3,
  visit: 4, waitLetter: 4, judgeComplaint: 4, waitCity: 4, judgeCity: 4, final: 5, done: 6,
};

/** 해결 모둠이 지금 어디에 있는지. phase는 다섯 큰 단계 가운데 몇 번째인지(끝났으면 6). */
export function solveStep(v) {
  const st = solveStepKey(v);
  return { ...st, phase: PHASE_OF[st.key] };
}

function solveStepKey(v) {
  if (!v || v.status !== 'approved') return { n: 0, key: 'wait', label: '마을 준비 중' };
  const s = v.solve || {};
  const p = s.problem || {};
  const j = s.judgments || {};
  const ver = s.versions || {};
  if (!s.letterRead) return { n: 1, key: 'letter', label: '첫 편지 읽기' };
  if (p.status === 'draft' || !p.status) {
    if (!s.initialRun) return { n: 2, key: 'run', label: '초기 마을 실행하기' };
    return { n: 3, key: 'problem', label: '문제를 한 문장으로 적기' };
  }
  if (p.status === 'requested') return { n: 4, key: 'waitTeacher', label: '교사 확인 기다리는 중' };
  if (p.status === 'recheck') return { n: 4, key: 'recheck', label: '다시 살펴보기' };
  if (!ver.first) return { n: 5, key: 'first', label: '마을 고치고 1차 수정본 저장' };
  if (!s.complaint) return { n: 6, key: 'visit', label: 'AI 주민의 이용 결과 듣기' };
  if (s.complaint.pending) return { n: 6, key: 'waitLetter', label: '교사가 대체 편지 확인하는 중' };
  if (!j.complaint) return { n: 7, key: 'judgeComplaint', label: '주민 편지 판단하기' };
  if (!s.cityLetter) return { n: 7, key: 'waitCity', label: '시청 편지 기다리는 중' };
  if (!j.city) return { n: 7, key: 'judgeCity', label: '시청 편지 판단하기' };
  if (!ver.final) return { n: 8, key: 'final', label: '다시 수정하고 최종본 저장' };
  return { n: 9, key: 'done', label: '시연 준비 완료' };
}
