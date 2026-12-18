const test = require('node:test');
const assert = require('node:assert/strict');
const villages = require('../config/villages.json');
const people = require('../config/residents.json');
const letters = require('../config/letters.json');
const template = require('../config/teacher.example.json');
const sdg = require('../config/sdg.json');
const { safeLetter } = require('../output');
const replies = require('../config/replies.json');

test('설정: 목표와 공개 교사용 서식', () => {
  assert.ok(sdg.goal && sdg.targets.length && sdg.keywords.length);
  assert.equal(new Set(villages.map(v => v.id)).size, villages.length);
  for (const v of villages) {
    assert.equal(template[v.id].hiddenProblem, '');
    assert.ok(!('hiddenProblem' in v));
  }
});

for (const v of villages) test(`${v.name}: 예산·갈등·편지 참조`, () => {
  const { residents, conflicts } = people[v.id];
  const options = new Map(v.options.map(o => [o.id, o]));
  assert.equal(options.size, v.options.length);
  assert.ok(v.options.every(o => o.cost > 0 && o.cost <= v.budget));
  assert.equal(new Set(residents.map(r => r.id)).size, residents.length);
  for (const { pair, reason } of conflicts) {
    const [a, b] = pair.map(id => options.get(residents.find(r => r.id === id).request));
    assert.ok(reason && a.id !== b.id && a.site === b.site);
  }
  for (const r of residents) {
    assert.ok(conflicts.some(c => c.pair.includes(r.id)));
    const { before, after } = letters[v.id][r.id];
    const site = options.get(r.request).site;
    const keys = v.options.filter(o => o.site === site).map(o => o.id);
    assert.deepEqual(Object.keys(after).sort(), [...keys, 'unchanged'].sort());
    for (const text of Object.values(after)) {
      for (const prefix of [before, ...Object.values(replies)]) {
        assert.ok(text && safeLetter(`${prefix} ${text}`), `${r.id}: ${text}`);
      }
    }
  }
});
