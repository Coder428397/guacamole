let state;
let selected = [];
let busy = false;

$('#enter').onsubmit = event => {
  event.preventDefault();
  const input = $('#group').value.trim();
  if (hasPrivateInfo(input)) return notify(privacyWarning);
  if (!/^[1-9]\d?$/.test(input)) return notify('모둠 번호는 1~99 사이로 적어 주세요.');
  run($('#enter button'), async () => openGroup(await post('group', { group: Number(input) })));
};
$('#leave').onclick = () => {
  sessionStorage.removeItem('village:active');
  location.reload();
};
$('#keywords').onsubmit = event => {
  event.preventDefault();
  $('#terms').replaceChildren();
  run($('#keywords button'), async () => {
    const { keywords } = await post('keywords', { problem: $('#problem').value });
    $('#terms').append(...keywords.map(term => element('span', term, 'quiet')));
  });
};

const embedded = location.hash.match(/^#group=([1-9]\d?)$/);
if (embedded && window.self !== window.top) {
  $('#leave').hidden = true;
  run($('#enter button'), async () => openGroup(await post('group', { group: Number(embedded[1]) })));
} else if (sessionStorage.getItem('village:active')) {
  $('#group').value = sessionStorage.getItem('village:active');
  $('#enter').requestSubmit();
}

// 새 편지는 추가만 하고 작성 중인 판단 양식과 수정안은 유지한다.
syncGroup(() => state?.group, async function refresh() {
  if (!state || document.hidden) return;
  if (busy) {
    if (storageId) setTimeout(refresh, 500);
    return;
  }
  try {
    const fresh = await post('group', { group: state.group });
    if (busy || fresh.revision <= state.revision) return;
    const previous = state.rounds.at(-1);
    const current = fresh.rounds.at(-1);
    const sameRound = previous && fresh.rounds.length === state.rounds.length;
    if (sameRound) {
      const grid = $('#inbox .grid');
      current.letters.forEach((letter, index) => {
        const old = previous.letters[index];
        if (!old) grid.append(renderLetter(letter));
        else if (letter.decision && !old.decision) grid.children[index].replaceWith(renderLetter(letter));
        else if (letter.reported && !old.reported) {
          grid.children[index].querySelector('.report')?.replaceWith(reportForm(letter));
        }
      });
    }
    state = fresh;
    if (!sameRound) renderMail();
    updatePlan();
    $('#arrival').textContent = '편지함에 새 소식이 있어요.';
  } catch {
    $('#arrival').textContent = '편지함을 다시 연결하는 중이에요.';
  }
});

function openGroup(data) {
  state = data;
  const { group, village, goal, number, rounds } = state;
  if (storageId && !embedded) sessionStorage.setItem('village:active', String(group));
  $('#welcome').hidden = true;
  $('#desk').hidden = false;
  $('#badge').textContent = `제 ${group}모둠`;
  $('#town').textContent = village.name;
  $('#goal').textContent = `SDG ${number} · ${goal}`;
  const list = element('ul');
  list.append(...village.observations.map(line => element('li', line)));
  $('#conditions').replaceChildren(element('h2', '마을 조건표'), element('p', village.situation),
    list, element('small', village.dataNotice));
  selected = [...(rounds.at(-1)?.plan ?? [])];
  $('#options').replaceChildren(...village.options.map(option => {
    const label = element('label', null, 'choice');
    const box = element('input');
    box.type = 'checkbox';
    box.value = option.id;
    box.checked = selected.includes(option.id);
    box.onchange = () => {
      for (const o of village.options) {
        if (o.site === option.site && o.id !== option.id) {
          const other = Array.from(document.querySelectorAll('#options input')).find(b => b.value === o.id);
          other.checked = false;
        }
      }
      selected = Array.from(document.querySelectorAll('#options input:checked'), b => b.value);
      updatePlan();
    };
    label.append(box, element('span', `${option.site} · ${option.name}`), element('b', `${option.cost}${village.unit}`));
    return label;
  }));
  renderMail();
  updatePlan();
}

function updatePlan() {
  const { options, budget, unit } = state.village;
  const spent = options.filter(o => selected.includes(o.id)).reduce((sum, o) => sum + o.cost, 0);
  $('#cost').textContent = `예산 ${budget}${unit} · ${spent > budget ?
    `${spent - budget}${unit} 초과` : `남은 금액 ${budget - spent}${unit}`}`;
  $('#cost').classList.toggle('warning', spent > budget);
  const latest = state.rounds.at(-1);
  const missing = latest?.letters.filter(l => !l.decision).length || 0;
  $('#submit').disabled = busy || !selected.length || spent > budget || missing > 0;
  $('#submit').textContent = latest ? '수정안 보내고 답장 받기' : '수정안 보내기';
  $('#next').hidden = !latest;
  $('#remaining').textContent = missing ?
    `아직 ${missing}통의 판단이 남았어요. 근거와 이유까지 모두 저장해 주세요.` :
    '판단을 모두 기록했어요. 수정안을 다시 살펴보고 답장을 요청해 보세요.';
}

function renderMail() {
  const last = state.rounds.at(-1);
  $('#inbox').replaceChildren();
  if (!last) return $('#inbox').append(element('p', '수정안을 보내면 이곳으로 주민 편지가 도착해요.'));
  const grid = element('div', null, 'grid');
  grid.append(...last.letters.map(letter => renderLetter(letter)));
  $('#inbox').append(grid);
  $('#history').replaceChildren(...state.rounds.slice(0, -1).map((round, index) => {
    const history = element('details');
    const plan = state.village.options.filter(o => round.plan.includes(o.id)).map(o => o.name);
    history.append(element('summary', `지난 편지와 판단 · ${index + 1}회`), element('p', plan.join(' / ')),
      ...round.letters.map(letter => renderLetter(letter, true)));
    return history;
  }).reverse());
}

function renderLetter(letter, history = false) {
  const paper = element('article', null, 'paper letter');
  const mayor = letter.sender === 'mayor';
  paper.classList.toggle('mayor', mayor);
  paper.append(element('small', mayor ? '이장님이 보낸 편지' : `${letter.role} · ${letter.example ? '예시 편지' : 'AI 편지'}`),
    element('p', letter.body), element('strong', `${letter.name} 드림`));
  if (letter.decision) {
    const { choice, evidence, reason } = letter.decision;
    const record = element('div', null, 'record');
    record.append(element('b', choice), element('div', `근거 · ${evidence}`), element('div', `이유 · ${reason}`));
    paper.append(record);
  } else if (!history) paper.append(judgment(letter, paper));
  paper.append(reportForm(letter));
  return paper;
}

function reportForm(letter) {
  if (letter.reported) return element('small', '선생님께 신고를 보냈어요.');
  const details = element('details', null, 'report');
  const reason = element('select');
  reason.ariaLabel = '신고 사유';
  reason.add(new Option('신고 사유 선택', ''));
  for (const value of state.reportReasons) reason.add(new Option(value, value));
  const button = element('button', '신고 보내기', 'quiet');
  button.onclick = async () => {
    if (busy) return;
    busy = true;
    await run(button, async () => {
      const { group, revision } = state;
      state = await post('report', { group, revision, letterId: letter.id, reason: reason.value });
      details.replaceWith(element('small', '선생님께 신고를 보냈어요.'));
    });
    busy = false;
    updatePlan();
  };
  details.append(element('summary', '편지 신고'), reason, button);
  return details;
}

function judgment(letter, paper) {
  const form = element('form', null, 'record');
  form.autocomplete = 'off';
  const choice = element('select');
  choice.ariaLabel = '우리 모둠의 판단';
  choice.add(new Option('판단 선택', ''));
  for (const value of ['수용', '일부 수용(조정)', '거부']) choice.add(new Option(value, value));
  const evidence = element('textarea');
  const reason = element('textarea');
  evidence.placeholder = '근거 데이터 · 확인한 자료와 그 내용';
  reason.placeholder = '이유 · 근거가 판단을 어떻게 뒷받침하나요?';
  for (const control of [choice, evidence, reason]) {
    control.required = true;
    if (control !== choice) {
      control.maxLength = 500;
      control.ariaLabel = control.placeholder;
    }
  }
  const save = element('button', '판단 저장');
  form.append(choice, evidence, reason, element('small', '이름과 개인정보는 적지 마세요.'), save);
  form.onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    form.inert = true;
    await run(save, async () => {
      const { group, revision } = state;
      state = await post('judge', {
        group, revision, letterId: letter.id, choice: choice.value, evidence: evidence.value, reason: reason.value
      });
      paper.replaceWith(renderLetter(state.rounds.at(-1).letters.find(l => l.id === letter.id)));
    });
    form.inert = false;
    busy = false;
    updatePlan();
  };
  return form;
}

$('#submit').onclick = async event => {
  if (busy) return;
  busy = true;
  const button = event.currentTarget;
  button.textContent = '편지가 오는 중…';
  $('#options').inert = true;
  await run(button, async () => {
    const { group, revision } = state;
    openGroup(await post('submit', { group, revision, plan: selected }));
    $('#mail').scrollIntoView();
  });
  $('#options').inert = false;
  busy = false;
  updatePlan();
};
