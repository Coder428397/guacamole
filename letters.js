const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const people = require('./config/residents.json');
const examples = require('./config/letters.json');
const replies = require('./config/replies.json');
const { safeLetter } = require('./output');
const sdg = require('./config/sdg.json');
const prompt = ['resident', 'rules'].map(name =>
  readFileSync(join(__dirname, 'config', 'prompts', `${name}.txt`), 'utf8')
).join('\n');

function configuredModel(env, request = fetch) {
  const { ENABLE_FREE_LLM, LLM_URL, LLM_MODEL, LLM_API_KEY } = env;
  if (ENABLE_FREE_LLM !== 'true' || !LLM_URL || !LLM_MODEL || !LLM_API_KEY) return null;
  if (new URL(LLM_URL).protocol !== 'https:') throw new Error('LLM_URL은 HTTPS여야 합니다.');
  return async (system, input) => {
    const response = await request(LLM_URL, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${LLM_API_KEY}` },
      body: JSON.stringify({
        model: LLM_MODEL,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: JSON.stringify(input) }
        ]
      })
    });
    if (!response.ok) throw new Error('모델 연결 실패');
    return (await response.json()).choices[0].message.content;
  };
}

// 수업용 시뮬레이터 연결 자리. 현재는 효과를 추정하거나 점수화하지 않는다.
function simulate() {}

async function createLetters(village, plan, model, round, previous) {
  simulate(village, plan);
  return Promise.all(people[village.id].residents.map(async resident => {
    const { id, name, role } = resident;
    const { before, after } = examples[village.id][id];
    const selected = plan.find(key => Object.hasOwn(after, key));
    const choice = previous?.letters.find(letter => letter.sender === id)?.decision.choice;
    const prior = previous?.plan.find(key => Object.hasOwn(after, key));
    const greeting = choice ?
      `${replies[choice]} ${prior === selected ? replies.same : replies.changed}` : before;
    let body;
    for (let attempt = 0; model && attempt < 2; attempt++) {
      try {
        const candidate = (await model(prompt, {
          sdg, village, plan, resident, choice, previousPlan: previous?.plan
        })).trim();
        if (safeLetter(candidate)) {
          body = candidate;
          break;
        }
      } catch {
        // 응답 원문과 요청 내용을 로그에 남기지 않는다.
        body = '';
      }
    }
    const fallback = `${greeting} ${after[selected ?? 'unchanged']}`;
    if (!body && !safeLetter(fallback)) throw new Error('예시 편지 설정을 확인하세요.');
    return {
      id: `${round}.${id}`, sender: id, name, role, example: !body,
      body: body || fallback
    };
  }));
}

module.exports = { configuredModel, createLetters };
