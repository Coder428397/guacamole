const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const people = require('./config/residents.json');
const examples = require('./config/letters.json');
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

async function createLetters(village, plan, model, round) {
  simulate(village, plan);
  return Promise.all(people[village.id].residents.map(async resident => {
    const { id, name, role } = resident;
    const { before, after } = examples[village.id][id];
    const selected = plan.find(key => Object.hasOwn(after, key));
    let body;
    if (model) {
      try {
        body = (await model(prompt, { sdg, village, plan, resident })).trim();
      } catch {
        // 응답 원문과 요청 내용을 로그에 남기지 않는다.
        body = '';
      }
    }
    return {
      id: `${round}.${id}`, sender: id, name, role, example: !body,
      body: body || `${before} ${after[selected ?? 'unchanged']}`
    };
  }));
}

module.exports = { configuredModel, createLetters };
