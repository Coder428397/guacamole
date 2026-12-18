// 학생 기록지 칸(최종본 23~28쪽). 화면은 이 목록으로 칸을 그리고, 서버는 같은 목록으로 길이와 개인정보를 확인한다.
import { josa } from './words.js';

export const DECISIONS = [
  { id: 'accept', label: '수용' },
  { id: 'partial', label: '일부 수용(조정)' },
  { id: 'reject', label: '거부' },
];

export const SHEETS = {
  // 2차시 제작 기록지(23~24쪽). 제작 모둠과 교사만 본다.
  studio: [
    { key: 'situation', label: '더 알려 줄 주민의 상황', hint: '조건표에 없는 생활 모습을 한두 문장으로 적어요. 실제 사람의 이름이나 주소는 쓰지 않아요.', max: 200 },
    { key: 'problem', label: '모둠이 만든 구체적인 문제 한 가지', hint: '어떤 변화로 누가 어떤 어려움을 겪는지 적어요. 이 문장은 편지에 그대로 쓰지 않아요.', max: 150 },
  ],
  studioReason: { key: 'reason', label: 'AI가 만든 초안에서 고친 표현과 그 이유', max: 400 },
  // 3차시 문제 찾기(25쪽)
  finding: [
    { key: 'goal', label: '편지를 보낸 주민이 하려던 일', max: 300 },
    { key: 'quote', label: '그렇게 생각한 근거가 되는 편지 속 표현', max: 300 },
    { key: 'result', label: '마을을 직접 실행해 본 결과', max: 300 },
    { key: 'gap', label: '주민의 예상과 실제 결과가 달라진 지점', max: 300 },
    { key: 'unknown', label: '아직 확인하지 못한 점', max: 300 },
    { key: 'problem', label: '잠정적인 문제 한 문장', hint: '어떤 변화로 누가 어떤 어려움을 겪고 있나요?', max: 200 },
    { key: 'letterClue', label: '이 설명을 뒷받침하는 편지의 단서', max: 300 },
    { key: 'screenClue', label: '이 설명을 뒷받침하는 화면의 단서', max: 300 },
  ],
  findingAfter: { key: 'finalProblem', label: '다시 확인한 사실과 최종적으로 정한 문제', max: 300 },
  // 3차시 숫자 없는 저울(25~26쪽). 가안과 나안마다 바꿀 조건을 고르고 아래 칸을 쓴다.
  plan: { key: 'effect', label: '누가 도움을 받고 누구에게 어떤 부담이 남나요?', max: 300 },
  choice: [
    { key: 'value', label: '우리 모둠이 선택한 안과 더 중요하게 생각한 가치', max: 150 },
    { key: 'why', label: '그 가치를 우선한 이유', max: 300 },
  ],
  // 4차시 AI 주민의 과정 살펴보기(27쪽). 주민이 한 명이라 '두 사람이 다르게 행동한 이유'를 바꿨다.
  analysis: [
    { key: 'goal', label: '주민의 목표', max: 200 },
    { key: 'observed', label: '살펴본 환경 정보', max: 300 },
    { key: 'action', label: '선택한 행동', max: 300 },
    { key: 'whyDifferent', label: '초기 마을과 1차 수정본에서 주민이 다르게 행동한 이유', max: 300 },
    { key: 'aiDid', label: 'AI 주민이 한 일', max: 300 },
    { key: 'humanJudge', label: '사람이 판단해야 하는 일', max: 300 },
  ],
  // 4차시 두 통의 판단(27쪽)
  judge: {
    resident: [
      { key: 'said', label: '주민이 편지에서 말한 변화와 여전히 불편한 점', max: 300 },
      { key: 'compare', label: '주민의 말과 실제 실행 기록을 비교한 결과', max: 300 },
    ],
    mayor: [
      { key: 'scene', label: '선생님이 확인한 장면과 질문', max: 300 },
      { key: 'recheck', label: '모둠에서 다시 확인한 사실', max: 300 },
    ],
    common: [
      { key: 'data', label: '근거 데이터', hint: '조건표의 값이나 실행 기록, 공공데이터에서 찾은 근거를 적어요.', max: 300 },
      { key: 'keep', label: '그대로 반영할 부분', max: 300 },
      { key: 'adjust', label: '조정하거나 반영하지 않을 부분', max: 300 },
      { key: 'reason', label: '이렇게 판단한 이유', max: 300 },
    ],
  },
  reply: { key: 'message', label: '주민과 이장님께 보내는 답장', hint: '두 편지를 어떻게 판단했고 무엇을 다시 확인할지 적어요.', max: 500 },
  // 4차시 두 번째 수정(28쪽). 바꾼 조건, 유지한 조건, 결과 비교, 사용액은 화면이 계산한다.
  rev2: [
    { key: 'why', label: '결과가 달라진 이유 또는 예상과 달랐던 점', max: 300 },
    { key: 'remain', label: '아직 남은 불편과 그 영향을 받는 사람', max: 300 },
  ],
};

// 24쪽 제작 모둠 자기 점검
export const SELF_CHECKS = [
  '우리 모둠이 직접 실행해 편지의 상황과 화면이 일치하는지 확인했습니다.',
  '편지에 주제명, 문제의 원인, 해결책을 직접 쓰지 않았습니다.',
];

// 11쪽 교사 검토 체크리스트
export const REVIEW_CHECKS = [
  '자료의 기준일과 지역 단위가 맞고, 원자료와 수업용 가정이 구분되는가?',
  '초기 상태에서 주민이 겪은 일을 재현할 수 있고, 학생이 바꿀 수 있는 조건이 있는가?',
  '편지에 생활 속 단서가 충분한가? 문제 이름이나 원인, 권장 사업이 그대로 드러나지 않는가?',
  '실제 인물의 이름·주소, 비하 표현, 특정 집단이나 지역에 대한 편견을 걸러 냈는가?',
  '제목과 파일명, 지도 범례, 첫 화면의 선택지에서도 정답을 짐작하게 하는 표현을 지웠는가?',
];

// 12쪽: 잘못 짚었을 때 교사가 묻는 말
export const RECHECK_QUESTION = '주민이 하려던 일을 어느 지점에서 멈췄나요?';

export const MAYOR_SIGN = '마을 이장 드림';

// 33쪽 시청 편지 작성 틀
export function mayorLetter(scene, focus) {
  const a = String(scene ?? '').trim() || '(관찰한 장면)';
  const b = String(focus ?? '').trim() || '(주민이나 조건)';
  return `화면에서 ${josa(a, '을/를')} 확인했어요. ${josa(b, '을/를')} 함께 살펴보면 어떤 점이 달라질까요?`;
}

export function residentSign(resident) {
  return [resident?.modifier, resident?.name].filter(Boolean).join(' ') + ' 드림';
}

export function greeting(group) {
  return `${group}모둠 친구들에게`;
}
