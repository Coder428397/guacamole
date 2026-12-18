let state;
let selected = [];

$('#enter').onsubmit = event => {
  event.preventDefault();
  const input = $('#group').value.trim();
  if (hasPrivateInfo(input)) return notify(privacyWarning);
  if (!/^[1-9]\d?$/.test(input)) return notify('모둠 번호는 1~99 사이로 적어 주세요.');
  run($('#enter button'), async () => openGroup(await post('group', { group: Number(input) })));
};
$('#leave').onclick = () => location.reload();

function openGroup(data) {
  state = data;
  const { group, village, goal, number, rounds } = state;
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
  $('#submit').disabled = !selected.length || spent > budget;
}

function renderMail() {
  const last = state.rounds.at(-1);
  $('#inbox').replaceChildren();
  if (!last) return $('#inbox').append(element('p', '수정안을 보내면 이곳으로 주민 편지가 도착해요.'));
  const grid = element('div', null, 'grid');
  grid.append(...last.letters.map(renderLetter));
  $('#inbox').append(grid);
}

function renderLetter(letter) {
  const paper = element('article', null, 'paper letter');
  paper.append(element('small', `${letter.role} · ${letter.example ? '예시 편지' : 'AI 편지'}`),
    element('p', letter.body), element('strong', `${letter.name} 드림`));
  return paper;
}

$('#submit').onclick = async event => {
  const button = event.currentTarget;
  button.textContent = '편지가 오는 중…';
  $('#options').inert = true;
  await run(button, async () => {
    const { group, revision } = state;
    openGroup(await post('submit', { group, revision, plan: selected }));
    $('#mail').scrollIntoView();
  });
  $('#options').inert = false;
  button.textContent = '수정안 보내기';
  updatePlan();
};
