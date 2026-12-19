// 예시 마을 다섯 곳. 수업안 「다섯 가지 문제와 주민 편지 예시」「주민과 교사의 피드백 사례」를 옮긴 것이다.
// 마을 이름·주민·거리·시각·비용은 모두 수업을 위해 정한 가상 값이다. 실제 통계 값은 넣지 않았다(학생이 조사해 채운다).
import { TOPICS } from '../public/js/sim.js';

export function emptySolve() {
  return {
    letterRead: false,
    working: [],                    // 지금 켜 둔 사업
    lastRun: null,                  // 마지막 시험 실행
    initialRun: null,               // 초기 마을 실행 기록
    problem: {                      // 교사에게 확인받는 문제 한 문장과 단서 (나머지 기록은 종이 기록지에)
      statement: '', clueLetter: '', clueScreen: '',
      status: 'draft',              // draft → requested → ok | recheck → rechecked
      teacherNote: '', recheck: '', confirmedAt: null,
    },
    versions: { first: null, final: null }, // { projects, run, savedAt }
    aiRun: null,                    // 4차시: AI 주민이 1차 수정본을 이용한 기록
    complaint: null,                // 4차시 주민 편지 한 통
    cityLetter: null,               // 4차시 시청 편지 한 통 (교사가 직접 씀)
    judgments: { complaint: null, city: null }, // { decision, reason, at }
  };
}

function record(topic, extra) {
  const t = TOPICS[topic];
  return {
    region: '',
    question: '',
    sourceName: t.data,
    sourceBase: '',
    sourceUrl: t.url.replace('https://', ''),
    compared: '',
    realValue: '',
    whyData: '',
    limits: '',
    fromReal: '',
    converted: '',
    assumed: '',
    diff: '',
    problem: '',
    scene: '',
    changeable: '',
    editNote: '',
    checkRan: true,
    checkNoAnswer: true,
    ...extra,
  };
}

const NOTE = '예시 마을 · 수업을 위해 정한 가상 값';

export function seedVillages() {
  const list = [
    // ① 주택 및 교통 문제 — 나루마을
    {
      zone: 'A', makerGroup: 1, solverGroup: 2, topic: 'housing', name: '나루마을', limit: 20,
      setting: '역 근처 임차료가 올라 외곽 주택으로 이사한 하루는 휠체어를 이용한다. 새 주택가에서 정류장으로 가는 두 길의 거리와 입구 모양이 다르다.',
      checkPoint: '집의 위치와 이용할 수 있는 길에 따라 같은 버스를 탈 수 있는지 달라지는가?',
      record: record('housing', {
        question: '지도에서 가까운 정류장이 실제로도 가까운 길일까?',
        limits: '지도상 거리만으로는 계단이나 경사로 같은 길의 모양을 알 수 없다.',
        converted: '거리, 시각, 이동 속도, 비용은 모두 수업을 위해 정한 가상 값이다.',
        assumed: '하루는 휠체어를 이용하고 분당 50m로 이동한다. 명자는 오래 서 있기 어렵다.',
        diff: '집에서 정류장으로 가는 두 길 가운데 이용할 수 있는 길이 사람마다 다르다.',
        problem: '외곽 주택가로 이사한 하루는 가까운 동쪽 길에 계단만 있어 850m를 돌아가야 하고, 그래서 버스를 놓친다.',
        scene: '초기 마을을 실행하면 하루가 서쪽 길로 17분 걸려 9시 7분에 도착한다.',
        changeable: '정류장 의자 6도토리, 동쪽 계단 옆 경사로 14도토리, 버스 출발 10분 늦추기 10도토리',
      }),
      conditions: [
        { id: 'east', name: '동쪽 입구 길 (정류장까지 250m)', value: '계단만 있음', options: ['계단만 있음', '계단 옆 경사로 있음'], kind: 'assumed', note: NOTE },
        { id: 'west', name: '서쪽 길 (정류장까지 850m)', value: '경사로 있음', options: ['경사로 있음'], kind: 'assumed', note: NOTE },
        { id: 'seat', name: '정류장 의자', value: '없음', options: ['없음', '있음'], kind: 'assumed', note: NOTE },
        { id: 'bus', name: '버스 출발 시각', value: '09:00', options: ['09:00', '09:10'], kind: 'assumed', time: true, note: NOTE },
      ],
      projects: [
        { id: 'p_seat', name: '정류장에 의자 놓기', cost: 6, prop: 'bench', sets: [{ cond: 'seat', value: '있음' }] },
        { id: 'p_ramp', name: '동쪽 계단 옆에 경사로 놓기', cost: 14, prop: 'ramp', sets: [{ cond: 'east', value: '계단 옆 경사로 있음' }] },
        { id: 'p_bus', name: '버스 출발을 10분 늦추기', cost: 10, prop: 'bus', sets: [{ cond: 'bus', value: '09:10' }] },
      ],
      residents: [
        {
          id: 'haru', name: '하루', look: 'wheelchair',
          profile: '휠체어를 이용한다. 외곽 주택가로 이사했다. 오전 8시 50분에 집에서 출발하고 분당 50m로 이동한다.',
          goal: '버스를 타고 아침 수업에 가기',
          depart: '08:50', speed: 50, deadlineCond: 'bus', deadlineLabel: '버스 출발',
          actions: [
            { id: 'east', label: '동쪽 입구로 나가 정류장으로 간다', requires: [{ cond: 'east', value: '계단 옆 경사로 있음' }], distance: 250, achieves: true, say: '동쪽 입구 경사로로 나가 정류장까지 갔어요.' },
            { id: 'west', label: '서쪽 길로 단지 뒤를 돌아 정류장으로 간다', requires: [], distance: 850, achieves: true, say: '오늘도 단지 뒤로 돌아갔어요.' },
          ],
        },
        {
          id: 'myeongja', name: '명자', look: 'elder',
          profile: '하루와 같은 단지에 산다. 오래 서 있기 어렵다. 동쪽 길로 걸어서 8시 56분에 정류장에 도착한다.',
          goal: '버스가 올 때까지 앉아서 기다리기',
          deadlineCond: 'bus', deadlineLabel: '버스 출발',
          actions: [
            { id: 'sit', label: '정류장 의자에 앉아 버스를 기다린다', requires: [{ cond: 'seat', value: '있음' }], arrive: '08:56', achieves: true, say: '정류장에 의자가 있어서 앉아서 버스를 기다렸어요.' },
            { id: 'stand', label: '정류장에서 서서 버스를 기다린다', requires: [], arrive: '08:56', achieves: false, say: '정류장에 앉을 곳이 없어서 서서 버스를 기다렸어요.' },
          ],
        },
      ],
      firstLetter: {
        residentId: 'haru',
        text: '이사 오기 전처럼 아침 수업에 가고 싶어요. 집에서 정류장 표지판이 보이는데도 친구가 먼저 도착해서 한참 기다려 줘요. 저는 늘 단지 뒤쪽을 지나가요.',
      },
    },

    // ② 환경 문제 — 버들마을
    {
      zone: 'B', makerGroup: 2, solverGroup: 3, topic: 'environment', name: '버들마을', limit: 20,
      setting: '공장과 주택이 가까워진 마을에서 보라는 퇴근 후 아이와 운동장에 간다. 운동장과 강 건너 공원의 같은 시간대 대기 측정 기록을 비교할 수 있다.',
      checkPoint: '두 곳의 측정 기록과 이용 시간은 어떻게 다른가? 추가로 조사할 원인은 무엇인가?',
      record: record('environment', {
        question: '같은 저녁 시간에 두 곳의 대기 측정 기록은 얼마나 다를까?',
        limits: '측정 기록만으로는 어느 시설이 원인인지 알 수 없다.',
        converted: '전광판 등급, 거리, 시각, 비용은 모두 수업을 위해 정한 가상 값이다.',
        assumed: '보라는 공장 가까운 주택가에, 동생 미래는 강 건너 공원 옆에 산다. 두 사람 모두 저녁 6시 30분에 아이와 집을 나선다.',
        diff: '사는 곳에 따라 저녁에 갈 수 있는 놀이 장소의 전광판 표시가 다르다.',
        problem: '공장과 가까운 주택가의 운동장은 저녁마다 전광판에 "나쁨"이 떠서 보라가 아이와 놀지 못하고 돌아온다.',
        scene: '초기 마을을 실행하면 보라는 집으로 돌아가고 미래는 공원에서 논다.',
        changeable: '체육관 저녁 개방 8도토리, 보행교 16도토리, 측정 지점 늘리기 6도토리',
      }),
      conditions: [
        { id: 'board', name: '운동장 입구 전광판 (저녁 6~7시)', value: '나쁨 · 바깥 활동 자제', options: ['나쁨 · 바깥 활동 자제', '보통'], kind: 'assumed', note: NOTE },
        { id: 'park', name: '강 건너 공원 전광판 (저녁 6~7시)', value: '보통', options: ['보통'], kind: 'assumed', note: NOTE },
        { id: 'gym', name: '운동장 옆 체육관', value: '저녁에는 닫힘', options: ['저녁에는 닫힘', '저녁 8시까지 열림'], kind: 'assumed', note: NOTE },
        { id: 'bridge', name: '강 건너 공원으로 가는 길', value: '큰 다리로 돌아감 (2,400m)', options: ['큰 다리로 돌아감 (2,400m)', '보행교로 건넘 (600m)'], kind: 'assumed', note: NOTE },
        { id: 'probe', name: '운동장 주변 대기 측정 지점', value: '입구 1곳', options: ['입구 1곳', '공장 쪽·도로 쪽을 더해 3곳'], kind: 'assumed', note: NOTE },
      ],
      projects: [
        { id: 'p_gym', name: '체육관을 저녁 8시까지 열기', cost: 8, prop: 'hall', sets: [{ cond: 'gym', value: '저녁 8시까지 열림' }] },
        { id: 'p_bridge', name: '강 위에 보행교 놓기', cost: 16, prop: 'bridge', sets: [{ cond: 'bridge', value: '보행교로 건넘 (600m)' }] },
        { id: 'p_probe', name: '측정 지점을 3곳으로 늘리기', cost: 6, prop: 'sensor', sets: [{ cond: 'probe', value: '공장 쪽·도로 쪽을 더해 3곳' }] },
      ],
      residents: [
        {
          id: 'bora', name: '보라', look: 'parent',
          profile: '공장과 가까운 주택가에 산다. 퇴근 후 저녁 6시 30분에 아이와 집을 나서고, 아이와 함께 분당 60m로 걷는다.',
          goal: '저녁 7시 전에 도착해 아이와 공놀이하기',
          depart: '18:30', speed: 60, deadline: '19:00', deadlineLabel: '저녁 7시',
          actions: [
            { id: 'field', label: '운동장에서 아이와 공놀이를 한다', requires: [{ cond: 'board', value: '보통' }], distance: 300, achieves: true, say: '운동장에서 아이와 공놀이를 했어요.' },
            { id: 'gym', label: '운동장 옆 체육관에서 아이와 공놀이를 한다', requires: [{ cond: 'gym', value: '저녁 8시까지 열림' }], distance: 300, achieves: true, say: '운동장 입구 전광판을 보고 옆 체육관으로 들어가 아이와 공놀이를 했어요.' },
            { id: 'footbridge', label: '보행교를 건너 강 건너 공원에서 논다', requires: [{ cond: 'bridge', value: '보행교로 건넘 (600m)' }], distance: 600, achieves: true, say: '보행교를 건너 강 건너 공원에서 아이와 놀았어요.' },
            { id: 'home', label: '운동장 입구 전광판을 보고 집으로 돌아간다', requires: [], achieves: false, say: '운동장 입구 전광판을 보고 그냥 집으로 돌아왔어요.' },
            { id: 'detour', label: '큰 다리로 돌아서 강 건너 공원까지 간다', requires: [{ cond: 'bridge', value: '큰 다리로 돌아감 (2,400m)' }], distance: 2400, achieves: true, say: '큰 다리로 돌아서 강 건너 공원까지 걸어갔어요.' },
          ],
        },
        {
          id: 'mirae', name: '미래', look: 'parent',
          profile: '보라의 동생이다. 강 건너 공원 옆에 산다. 저녁 6시 30분에 아이와 집을 나서고 분당 60m로 걷는다.',
          goal: '저녁 7시 전에 도착해 아이와 놀기',
          depart: '18:30', speed: 60, deadline: '19:00', deadlineLabel: '저녁 7시',
          actions: [
            { id: 'park', label: '집 앞 공원에서 아이와 논다', requires: [{ cond: 'park', value: '보통' }], distance: 120, achieves: true, say: '집 앞 공원에서 아이와 놀았어요.' },
            { id: 'stay', label: '집에 머문다', requires: [], achieves: false, say: '아이와 집에 있었어요.' },
          ],
        },
      ],
      firstLetter: {
        residentId: 'bora',
        text: '저녁마다 아이와 공을 들고 나가요. 이번 주에는 운동장 입구 전광판을 보고 그냥 돌아온 날이 많았어요. 강 건너에 사는 동생은 그날도 아이랑 놀았다더군요.',
      },
    },

    // ③ 노동 문제 — 솔빛마을
    {
      zone: 'C', makerGroup: 3, solverGroup: 4, topic: 'labor', name: '솔빛마을', limit: 20,
      setting: '도시 개발로 아파트와 상업시설 건설이 증가하면서 공사 기간을 단축하기 위해 여러 작업이 동시에 진행되고 있다. 그러나 안전시설과 작업 환경이 충분히 갖추어지지 않아 건설 노동자들이 다치는 사고가 반복되고 있다.',
      checkPoint: '공사 현장에서 사고가 반복되는 원인은 무엇인가? 한정된 예산으로 건설 노동자의 안전을 확보하려면 어떤 시설과 작업 환경을 우선적으로 개선해야 하는가?',
      record: record('labor', {
        question: '공사가 몰리는 시기에 일하는 시간과 방식은 어떻게 달라질까?',
        limits: '평균값으로는 한 사람의 근무표나 현장의 안전시설을 알 수 없다.',
        converted: '작업 시각, 걸리는 시간, 비용은 모두 수업을 위해 정한 가상 값이다.',
        assumed: '정우는 건물 아래에서 자재를 정리하고, 민지는 같은 건물 위층에서 일한다. 민지는 오후 5시에 일을 마쳐야 한다.',
        diff: '같은 현장에서도 일하는 자리(위층·아래층)에 따라 겪는 위험과 부담이 다르다.',
        problem: '공사 기간을 줄이려고 위층 작업과 아래층 정리를 같은 시간에 하는데 낙하물을 막는 시설이 없어, 아래에서 일하는 정우가 위험하다.',
        scene: '초기 마을을 실행하면 정우가 위층 작업 소리를 들으며 건물 바로 아래에서 자재를 정리한다.',
        changeable: '낙하물 방지망 12도토리, 작업 시간 나누기 4도토리, 정리 구역 옮기기 8도토리, 새 안전모 5도토리',
      }),
      conditions: [
        { id: 'net', name: '건물 둘레 낙하물 방지망', value: '없음', options: ['없음', '설치됨'], kind: 'assumed', note: NOTE },
        { id: 'shift', name: '위층 작업과 아래층 자재 정리', value: '같은 시간에 진행', options: ['같은 시간에 진행', '시간을 나누어 진행'], kind: 'assumed', note: NOTE },
        { id: 'yard', name: '자재 정리 구역', value: '건물 바로 아래', options: ['건물 바로 아래', '건물에서 떨어진 빈터'], kind: 'assumed', note: NOTE },
        { id: 'gear', name: '안전모', value: '낡은 것을 함께 씀', options: ['낡은 것을 함께 씀', '새것을 한 사람씩 받음'], kind: 'assumed', note: NOTE },
        { id: 'due', name: '하루 작업 마감', value: '17:00', options: ['17:00'], kind: 'assumed', time: true, note: NOTE },
      ],
      projects: [
        { id: 'p_net', name: '건물 둘레에 낙하물 방지망 치기', cost: 12, prop: 'net', sets: [{ cond: 'net', value: '설치됨' }] },
        { id: 'p_shift', name: '위층 작업과 아래층 정리 시간 나누기', cost: 4, prop: 'clock', sets: [{ cond: 'shift', value: '시간을 나누어 진행' }] },
        { id: 'p_yard', name: '자재 정리 구역을 빈터로 옮기기', cost: 8, prop: 'fence', sets: [{ cond: 'yard', value: '건물에서 떨어진 빈터' }] },
        { id: 'p_gear', name: '새 안전모 나눠 주기', cost: 5, prop: 'helmet', sets: [{ cond: 'gear', value: '새것을 한 사람씩 받음' }] },
      ],
      residents: [
        {
          id: 'jeongu', name: '정우', look: 'worker',
          profile: '건설 현장 아래층에서 자재를 정리한다. 오후 1시에 정리를 시작한다.',
          goal: '머리 위를 걱정하지 않고 작업 마감 전에 자재 정리 마치기',
          depart: '13:00', deadlineCond: 'due', deadlineLabel: '작업 마감', timeWord: '마침',
          actions: [
            { id: 'undernet', label: '방지망 아래에서 자재를 정리한다', requires: [{ cond: 'net', value: '설치됨' }, { cond: 'yard', value: '건물 바로 아래' }], minutes: 180, achieves: true, say: '머리 위에 방지망이 쳐진 자리에서 자재를 정리했어요.' },
            { id: 'yard', label: '건물에서 떨어진 빈터에서 자재를 정리한다', requires: [{ cond: 'yard', value: '건물에서 떨어진 빈터' }], minutes: 230, achieves: true, say: '건물에서 떨어진 빈터까지 자재를 옮겨 가며 정리했어요.' },
            { id: 'after', label: '위층 작업이 없는 시간에 건물 아래에서 자재를 정리한다', requires: [{ cond: 'shift', value: '시간을 나누어 진행' }, { cond: 'yard', value: '건물 바로 아래' }], minutes: 180, achieves: true, say: '위층 작업이 없는 시간에 건물 아래에서 자재를 정리했어요.' },
            { id: 'under', label: '위층 작업 소리를 들으며 건물 아래에서 자재를 정리한다', requires: [{ cond: 'yard', value: '건물 바로 아래' }], minutes: 180, achieves: false, say: '오늘도 위층에서 작업하는 소리를 들으며 건물 아래에서 자재를 정리했어요.' },
          ],
        },
        {
          id: 'minji', name: '민지', look: 'worker',
          profile: '같은 현장 위층에서 일한다. 아이를 데리러 가야 해서 작업 마감에는 일을 끝내야 한다.',
          goal: '작업 마감 전에 위층 작업 끝내기',
          deadlineCond: 'due', deadlineLabel: '작업 마감', timeWord: '마침',
          actions: [
            { id: 'split', label: '아래층 정리가 끝나기를 기다렸다가 위층 작업을 한다', requires: [{ cond: 'shift', value: '시간을 나누어 진행' }], arrive: '18:10', achieves: true, say: '아래층 정리가 끝나기를 기다렸다가 위층 작업을 시작했어요.' },
            { id: 'same', label: '아래층 정리와 같은 시간에 위층 작업을 한다', requires: [{ cond: 'shift', value: '같은 시간에 진행' }], arrive: '16:40', achieves: true, say: '평소처럼 오후 내내 위층 작업을 했어요.' },
          ],
        },
      ],
      firstLetter: {
        residentId: 'jeongu',
        text: '어제는 건물 아래에서 자재를 정리하고 있었어요. 위층에서 작업하는 소리가 들리더니 제가 조금 전까지 서 있던 자리에 쇠붙이 하나가 떨어졌어요. 다행히 다치지는 않았지만, 오늘도 같은 곳에서 일해야 한다고 생각하니 가족들 얼굴이 자꾸 떠올라요.',
      },
    },

    // ④ 촌락의 쇠퇴 — 들꽃마을
    {
      zone: 'D', makerGroup: 4, solverGroup: 5, topic: 'rural', name: '들꽃마을', limit: 20,
      setting: '청년들이 도시로 이주한 뒤 장을 보러 오는 사람이 줄었다. 가게를 운영하는 영식과 농산물을 맡기는 순자의 거래 기록을 비교한다.',
      checkPoint: '주민 수의 변화와 가게 운영일, 농산물 판매 기회가 어떻게 연결되는가?',
      record: record('rural', {
        question: '젊은 층이 떠난 뒤 마을의 가게는 어떻게 달라졌을까?',
        limits: '인구 통계만으로는 가게가 언제 문을 여는지 알 수 없다.',
        converted: '실제 인구가 20% 줄었다면 가상 마을은 100명에서 80명으로 바꾼다. 요일, 시각, 비용은 수업을 위해 정한 가상 값이다.',
        assumed: '순자는 월요일 아침에 상추를 딴다. 영식은 손님이 줄어 가게 문 여는 날을 줄였다.',
        diff: '같은 가게를 두고 물건을 맡기는 사람과 가게를 지키는 사람의 사정이 다르다.',
        problem: '주민이 줄어 가게가 수요일에만 열리자, 월요일에 상추를 따는 순자는 팔 곳이 없다.',
        scene: '초기 마을을 실행하면 순자가 상추를 집에 두고 수요일을 기다린다.',
        changeable: '가게 운영일 약속 3도토리, 운영비 지원 12도토리, 저온 보관함 7도토리, 수거 트럭 9도토리',
      }),
      conditions: [
        { id: 'pop', name: '마을 주민 수', value: '80명 (예전에는 100명)', options: ['80명 (예전에는 100명)'], kind: 'assumed', note: '실제 감소 비율을 100명 기준으로 옮기는 방식의 예시' },
        { id: 'open', name: '마을 가게가 문 여는 날', value: '수요일만', options: ['수요일만', '월·수·금'], kind: 'assumed', note: NOTE },
        { id: 'aid', name: '가게 운영비 지원', value: '없음', options: ['없음', '있음'], kind: 'assumed', note: NOTE },
        { id: 'cool', name: '마을 공동 저온 보관함', value: '없음', options: ['없음', '있음'], kind: 'assumed', note: NOTE },
        { id: 'truck', name: '읍내 장터 수거 트럭', value: '오지 않음', options: ['오지 않음', '월요일 아침에 옴'], kind: 'assumed', note: NOTE },
        { id: 'market', name: '읍내 아침 장터 마감', value: '08:00', options: ['08:00'], kind: 'assumed', time: true, note: NOTE },
      ],
      projects: [
        { id: 'p_open', name: '가게를 월·수·금 열기로 약속하기', cost: 3, prop: 'calendar', sets: [{ cond: 'open', value: '월·수·금' }] },
        { id: 'p_aid', name: '가게 운영비 지원하기', cost: 12, prop: 'coins', sets: [{ cond: 'aid', value: '있음' }] },
        { id: 'p_cool', name: '공동 저온 보관함 놓기', cost: 7, prop: 'cooler', sets: [{ cond: 'cool', value: '있음' }] },
        { id: 'p_truck', name: '월요일 아침 수거 트럭 부르기', cost: 9, prop: 'truck', sets: [{ cond: 'truck', value: '월요일 아침에 옴' }] },
      ],
      residents: [
        {
          id: 'sunja', name: '순자', look: 'elder',
          profile: '상추 농사를 짓는다. 월요일 아침 6시 30분에 딴 상추를 들고 집을 나선다.',
          goal: '월요일에 딴 상추를 시들기 전에 팔 곳에 맡기기',
          depart: '06:30', deadlineCond: 'market', deadlineLabel: '읍내 장터 마감',
          actions: [
            { id: 'shop', label: '월요일 아침 마을 가게에 상추를 맡긴다', requires: [{ cond: 'open', value: '월·수·금' }], achieves: true, say: '월요일 아침에 딴 상추를 바로 마을 가게에 맡겼어요.' },
            { id: 'truck', label: '월요일 아침 수거 트럭에 상추를 싣는다', requires: [{ cond: 'truck', value: '월요일 아침에 옴' }], achieves: true, say: '월요일 아침에 온 수거 트럭에 상추를 실어 보냈어요.' },
            { id: 'cool', label: '상추를 저온 보관함에 넣어 두었다가 수요일에 가게에 맡긴다', requires: [{ cond: 'cool', value: '있음' }], achieves: true, say: '상추를 저온 보관함에 넣어 두었다가 수요일에 가게에 맡겼어요.' },
            { id: 'keep', label: '상추를 집에 두고 가게가 열리는 수요일을 기다린다', requires: [], achieves: false, say: '월요일에 딴 상추를 집에 두고 가게가 열리는 수요일을 기다렸어요.' },
            { id: 'town', label: '버스를 타고 읍내 장터까지 상추를 가져간다', requires: [], minutes: 110, achieves: true, say: '버스를 타고 읍내 장터까지 상추를 가져갔어요.' },
          ],
        },
        {
          id: 'yeongsik', name: '영식', look: 'shopkeeper',
          profile: '마을에 하나 남은 가게를 운영한다. 손님이 줄어 문 여는 날을 줄였다.',
          goal: '손해를 보지 않고 가게를 계속 열기',
          actions: [
            { id: 'aid3', label: '운영비 지원을 받아 월·수·금 가게를 연다', requires: [{ cond: 'open', value: '월·수·금' }, { cond: 'aid', value: '있음' }], achieves: true, say: '운영비 지원을 받아 월·수·금에 가게 문을 열었어요.' },
            { id: 'open3', label: '손님이 적은 날에도 월·수·금 가게를 연다', requires: [{ cond: 'open', value: '월·수·금' }], achieves: false, say: '약속대로 월·수·금에 문을 열었지만 손님이 적은 날에는 손해를 봤어요.' },
            { id: 'wed', label: '수요일에만 가게를 연다', requires: [{ cond: 'open', value: '수요일만' }], achieves: true, say: '이번 주에도 수요일에만 가게 문을 열었어요.' },
          ],
        },
      ],
      firstLetter: {
        residentId: 'sunja',
        text: '예전에는 아침마다 마을 가게에 채소를 맡겼어요. 이제는 수요일에만 문이 열려요. 월요일에 딴 상추를 어디에 가져다줄지 고민이에요.',
      },
    },

    // ⑤ 타인에 대한 무관심과 이기주의 — 별빛마을
    {
      zone: 'E', makerGroup: 5, solverGroup: 1, topic: 'indifference', name: '별빛마을', limit: 20,
      setting: '도시화로 인해 1인 가구가 증가하고 이웃 간의 교류가 줄어들면서 홀로 생활하는 노인들의 사회적 고립 문제가 나타나고 있다. 마을에는 노인들이 함께 시간을 보내거나 일상생활에 필요한 도움을 받을 수 있는 시설이 부족하다.',
      checkPoint: '독거노인들이 지역사회에서 고립되는 원인은 무엇인가? 한정된 예산으로 독거노인들의 외로움을 줄이고 이웃 간의 교류를 활성화하기 위해 어떤 시설을 마련하고 어떻게 운영해야 하는가?',
      record: record('indifference', {
        question: '어려울 때 도움을 청할 이웃이 있는 사람은 얼마나 될까?',
        limits: '통계만으로는 이웃이 왜 참여하지 못했는지 알 수 없다.',
        converted: '시각, 걸리는 시간, 비용은 모두 수업을 위해 정한 가상 값이다.',
        assumed: '옥순은 혼자 사는 어르신이다. 현우는 같은 골목에 혼자 사는 직장인이고 저녁 7시 30분에 퇴근해 집에 온다.',
        diff: '시설을 이용하는 사람과 시설을 돌보는 사람이 쓸 수 있는 시간이 다르다.',
        problem: '이웃이 함께 쓸 공간과 그 공간을 돌볼 사람이 없어, 혼자 사는 옥순은 며칠씩 아무와도 이야기하지 못한다.',
        scene: '초기 마을을 실행하면 옥순이 집에서 혼자 저녁을 먹는다.',
        changeable: '사랑방 8도토리, 저녁 밥상 모임 4도토리, 이웃 당번제 2도토리, 관리인 10도토리, 당번 시간 늘리기 2도토리, 안부 방문 3도토리',
      }),
      conditions: [
        { id: 'room', name: '이웃이 함께 쓰는 사랑방', value: '없음', options: ['없음', '있음'], kind: 'assumed', note: NOTE },
        { id: 'meal', name: '사랑방 저녁 밥상 모임', value: '없음', options: ['없음', '화·목 저녁 6시'], kind: 'assumed', note: NOTE },
        { id: 'keeper', name: '사랑방 문 열기와 정리', value: '맡은 사람 없음', options: ['맡은 사람 없음', '이웃 당번제', '관리인'], kind: 'assumed', note: NOTE },
        { id: 'dutyend', name: '정리 당번 마감', value: '20:00', options: ['20:00', '21:00'], kind: 'assumed', time: true, note: NOTE },
        { id: 'visit', name: '이웃 안부 방문', value: '없음', options: ['없음', '주 1회'], kind: 'assumed', note: NOTE },
      ],
      projects: [
        { id: 'p_room', name: '빈 가게를 고쳐 사랑방 만들기', cost: 8, prop: 'hall', sets: [{ cond: 'room', value: '있음' }] },
        { id: 'p_meal', name: '화·목 저녁 밥상 모임 열기', cost: 4, prop: 'table', sets: [{ cond: 'meal', value: '화·목 저녁 6시' }] },
        { id: 'p_duty', name: '이웃 당번제로 문 열기와 정리 맡기', cost: 2, prop: 'calendar', sets: [{ cond: 'keeper', value: '이웃 당번제' }] },
        { id: 'p_keeper', name: '사랑방 관리인 두기', cost: 10, prop: 'person', sets: [{ cond: 'keeper', value: '관리인' }] },
        { id: 'p_late', name: '정리 당번 마감을 밤 9시로 늦추기', cost: 2, prop: 'clock', sets: [{ cond: 'dutyend', value: '21:00' }] },
        { id: 'p_visit', name: '이웃 안부 방문 약속하기', cost: 3, prop: 'person', place: 'home', sets: [{ cond: 'visit', value: '주 1회' }] },
      ],
      residents: [
        {
          id: 'oksun', name: '옥순', look: 'elder',
          profile: '혼자 사는 어르신이다. 예전에는 이웃과 함께 밥을 먹고 이야기를 나누곤 했다.',
          goal: '저녁을 먹으며 누군가와 이야기 나누기',
          actions: [
            { id: 'meal', label: '사랑방 저녁 밥상 모임에서 이웃과 저녁을 먹는다', requires: [{ cond: 'room', value: '있음' }, { cond: 'meal', value: '화·목 저녁 6시' }, { cond: 'keeper', value: ['이웃 당번제', '관리인'] }], achieves: true, say: '사랑방 저녁 밥상 모임에서 이웃과 저녁을 먹으며 이야기를 나눴어요.' },
            { id: 'locked', label: '사랑방에 가 보지만 문이 잠겨 있어 돌아온다', requires: [{ cond: 'room', value: '있음' }, { cond: 'keeper', value: '맡은 사람 없음' }], achieves: false, say: '사랑방에 가 봤지만 문이 잠겨 있어서 그냥 돌아왔어요.' },
            { id: 'visit', label: '안부를 물으러 온 이웃과 이야기를 나눈다', requires: [{ cond: 'visit', value: '주 1회' }], achieves: false, say: '이번 주에 이웃이 한 번 찾아와 이야기를 나눴어요. 저녁은 혼자 먹었어요.' },
            { id: 'alone', label: '집에서 혼자 저녁을 먹는다', requires: [], achieves: false, say: '오늘도 집에서 혼자 저녁을 먹었어요.' },
          ],
        },
        {
          id: 'hyeonu', name: '현우', look: 'office',
          profile: '같은 골목에 혼자 사는 직장인이다. 저녁 7시 30분에 퇴근해 집에 온다. 사랑방 정리에는 40분이 걸린다.',
          goal: '퇴근 후에 할 수 있는 시간이라면 이웃 일에 참여하기',
          depart: '19:30', deadlineCond: 'dutyend', deadlineLabel: '정리 당번 마감', timeWord: '마침',
          actions: [
            { id: 'duty', label: '퇴근 후 사랑방 정리 당번을 맡는다', requires: [{ cond: 'room', value: '있음' }, { cond: 'keeper', value: '이웃 당번제' }], minutes: 40, achieves: true, say: '퇴근하고 바로 사랑방 정리 당번을 했어요.' },
            { id: 'rest', label: '당번에 나가지 않고 집에서 쉰다', requires: [], achieves: false, say: '퇴근하고 집에서 쉬었어요. 사랑방 일에는 참여하지 않았어요.' },
          ],
        },
      ],
      firstLetter: {
        residentId: 'oksun',
        text: '예전에는 이웃들과 함께 밥도 먹고 이런저런 이야기를 나누곤 했어요. 요즘은 집에 혼자 있는 시간이 많아졌어요. 지난주에는 며칠 동안 아무와도 이야기를 나누지 못했어요. 가끔은 저녁을 먹으며 오늘 하루가 어땠는지 물어봐 주는 사람이 있었으면 좋겠어요.',
      },
    },
  ];

  const villages = {};
  for (const v of list) {
    villages[v.zone] = {
      ...v,
      example: true,
      status: 'approved',           // draft → submitted → approved | returned
      firstLetter: { ...v.firstLetter, draft: '', source: 'example', check: null },
      review: { checks: [true, true, true, true, true], note: '수업안 예시 마을', changes: '', at: null },
      solve: emptySolve(),
    };
  }
  return villages;
}

// 예시 마을에서 사업 내용과 맞지 않던 소품을 바꾼 것: 사업 id → [예전 소품, 새 소품, 새 자리]
const PROP_FIX = {
  B: { p_probe: ['sign', 'sensor'] },
  C: { p_shift: ['sign', 'clock'], p_gear: ['box', 'helmet'] },
  D: { p_open: ['shop', 'calendar'], p_aid: ['box', 'coins'] },
  E: { p_duty: ['sign', 'calendar'], p_keeper: ['lamp', 'person'], p_late: ['lamp', 'clock'], p_visit: ['bench', 'person', 'home'] },
};

/** 이미 저장돼 있는 예시 마을도 새 소품으로 보이게 한다. 모둠이 소품이나 자리를 직접 바꾼 사업은 건드리지 않는다. */
export function upgradeVillage(v) {
  const fix = v && v.example ? PROP_FIX[v.zone] : null;
  if (!fix) return v;
  for (const p of v.projects || []) {
    const f = fix[p.id];
    if (f && p.prop === f[0] && !p.place) { p.prop = f[1]; if (f[2]) p.place = f[2]; }
  }
  return v;
}

/** 새 마을(아직 아무것도 만들지 않은 빈 마을) */
export function blankVillage(zone, makerGroup, solverGroup, topic) {
  return {
    zone, makerGroup, solverGroup, topic, name: '', limit: 20, example: false,
    setting: '', checkPoint: '',
    record: record(topic, { checkRan: false, checkNoAnswer: false }),
    conditions: [], projects: [], residents: [],
    firstLetter: { residentId: '', text: '', draft: '', source: '', check: null },
    status: 'draft',
    review: { checks: [false, false, false, false, false], note: '', changes: '', at: null },
    solve: emptySolve(),
  };
}

export function defaultDb() {
  return {
    settings: {
      budgetTotal: 100,       // 도토리 전체 예산
      islandOpen: false,      // 6차시 '섬 전체 탐구' 열림 여부
      showOpen: false,        // 5차시 시연: 다른 모둠 마을 보기 허용
    },
    villages: seedVillages(),
    reports: [],              // 이상한 편지 신고
    aiLog: [],                // AI 호출 기록 (교사 확인용)
  };
}
