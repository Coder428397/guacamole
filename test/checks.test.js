import test from 'node:test';
import assert from 'node:assert/strict';
import { VILLAGES, neighborNames } from '../lib/villages.js';
import { checkLetter, privacyIssues, stripFrame, ensureHelp, sentences, blocking } from '../public/core/checks.js';

const codes = (issues) => issues.map((i) => i.code);

test('교사 예시 편지와 도움 문장은 첫 편지 점검을 통과한다', () => {
  for (const v of VILLAGES) {
    const text = ensureHelp(v.teacher.exampleLetter, v.teacher.helpSentence);
    const issues = checkLetter(text, {
      kind: 'first',
      source: `${v.teacher.setting}\n${v.teacher.exampleLetter}\n${v.teacher.helpSentence}`,
      banned: v.banned.first,
      keywords: v.items.flatMap((i) => i.keywords),
      neighbors: neighborNames(v),
    });
    assert.deepEqual(issues, [], `${v.id}: ${text}`);
  }
});

test('편지 점검: 고칠 점을 찾아낸다', () => {
  const ctx = { kind: 'first', source: '아침 8시 50분', banned: ['나루'], keywords: ['경사로를 놓'], neighbors: ['명자'] };
  assert.deepEqual(codes(checkLetter('', ctx)), ['empty']);
  assert.ok(codes(checkLetter('나루마을에 살아요. 도와주세요.', ctx)).includes('banned'));
  assert.ok(codes(checkLetter('경사로를 놓으면 좋겠어요. 도와주세요.', ctx)).includes('keyword'));
  assert.ok(codes(checkLetter('아침 9시 7분에 나갔어요. 도와주세요.', ctx)).includes('number'));
  assert.ok(!codes(checkLetter('아침 8시 50분에 나갔어요. 도와주세요.', ctx)).includes('number'));
  assert.ok(codes(checkLetter('아침에 늦었다. 도와주세요.', ctx)).includes('polite'));
  assert.ok(codes(checkLetter('내가 늦었어요. 도와주세요.', ctx)).includes('pronoun'));
  assert.ok(codes(checkLetter('정류장에 의자를 설치해 주세요. 도와주세요.', ctx)).includes('solution'));
  assert.ok(codes(checkLetter('만족도가 낮아요. 도와주세요.', ctx)).includes('score'));
  assert.ok(codes(checkLetter('아침마다 늦어요. 버스를 놓쳐요.', ctx)).includes('help'));
  assert.ok(codes(checkLetter('명자 씨가 많이 속상해했어요. 도와주세요.', ctx)).includes('others'));
  assert.ok(codes(checkLetter('여기를 보세요 https://example.com 이에요. 도와주세요.', ctx)).includes('link'));
  assert.ok(codes(checkLetter('가요. 나요. 다요. 라요. 마요. 바요. 도와주세요.', ctx)).includes('long'));
  assert.ok(codes(checkLetter('도와주세요.', ctx)).includes('short'));
  assert.equal(checkLetter('아침에 늦었다.', ctx).every((i) => i.level === 'fix'), true);
});

test('주민 편지에는 도움 문장을 요구하지 않는다', () => {
  const text = '오늘은 동쪽 길로 갔어요. 정류장에 일찍 도착했어요. 수업 전에 학교에 갔어요.';
  assert.deepEqual(checkLetter(text, { kind: 'resident' }), []);
});

test('개인정보와 상처 주는 말은 막는다', () => {
  const blocked = [
    '010-1234-5678', '01012345678', '02-123-4567', '(02) 123 4567', '+82 10-1234-5678',
    '900101-1234567', 'kim@example.com', '테헤란로 123', '역삼동 123-45', '101동 1203호', '이 병신아',
  ];
  for (const text of blocked) assert.equal(blocking(privacyIssues(text)).length > 0, true, text);
  assert.equal(blocking(privacyIssues({ a: '좋아요', b: { c: '010 1234 5678' } })).length, 1);
});

test('수업 기록에 흔한 숫자와 낱말은 막지 않는다', () => {
  const allowed = [
    '서쪽 길 850 m', '버스로 3상자', '동쪽 입구로 250 m', '경사로 14를 놓아요', '골목길 2곳',
    '월 95 · 화 88 · 수 62 · 목 102 · 금 91', '102 91 48 45 38 55 50', '9시 7분', '10년 전 120명 → 지금 45명',
    '2024.03.15', '문제의 시발점', '의자 한 개 새로 놓기', '애자일 방식', 'https://www.data.go.kr 자료',
    '1인 가구 40가구 → 95가구', '오후 3시~5시 위층 작업',
  ];
  for (const text of allowed) assert.deepEqual(privacyIssues(text), [], text);
});

test('AI가 붙인 인사말과 서명을 걷어 낸다', () => {
  assert.equal(stripFrame('3모둠 친구들에게\n오늘도 늦었어요.\n도와주세요.\n부지런한 하루가'), '오늘도 늦었어요. 도와주세요.');
  assert.equal(stripFrame('```\n편지: "오늘도 늦었어요."\n```'), '오늘도 늦었어요.');
  assert.equal(stripFrame('- 오늘도 늦었어요.'), '오늘도 늦었어요.');
});

test('도움 문장은 없을 때만 붙인다', () => {
  assert.equal(ensureHelp('늦었어요.', '도와주세요.'), '늦었어요. 도와주세요.');
  assert.equal(ensureHelp('늦었어요. 도움이 필요해요.', '도와주세요.'), '늦었어요. 도움이 필요해요.');
});

test('문장 나누기', () => {
  assert.deepEqual(sentences('가요. 나요!\n다요? 라요'), ['가요.', '나요!', '다요?', '라요']);
});
