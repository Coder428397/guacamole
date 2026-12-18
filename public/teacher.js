let key;
let current;
let presenting = false;
const groups = $('#groups');
for (let n = 1; n <= 99; n++) groups.add(new Option(`${n}모둠`, n));

function teacherPost(route, group, message) {
  return post(`teacher/${route}`, { group, message }, { Authorization: `Bearer ${key}` });
}

$('#access').onsubmit = event => {
  event.preventDefault();
  if (!current) key = $('#key').value;
  run($('#access button'), async () => {
    const data = await teacherPost('view', Number(groups.value));
    $('#key').value = '';
    $('#key').disabled = true;
    $('#lock').hidden = true;
    $('#tools').hidden = false;
    $('#teacher').hidden = false;
    if (current?.group !== data.group) {
      $('#message').value = '';
      $('#sent').textContent = '';
      $('#guide').open = false;
      if (presenting) loadFrame(data.group);
    }
    render(data);
  });
};

$('#exit').onclick = () => location.reload();
function loadFrame(group) {
  // 다른 모둠으로 전환할 때 해시만 바뀌어 이전 문서가 남지 않도록 한다.
  $('#preview').src = `/?view=${group}#group=${group}`;
}
$('#show').onclick = () => {
  presenting = !presenting;
  $('#teacher').classList.toggle('split', presenting);
  $('#show').textContent = presenting ? '발표 마치기' : '발표 모드';
  $('#guide').open = false;
  $('#preview').hidden = !presenting;
  if (presenting) loadFrame(current.group);
  else $('#preview').removeAttribute('src');
};

$('#compose').onsubmit = event => {
  event.preventDefault();
  const group = current.group;
  if (Number(groups.value) !== group) return notify('선택한 모둠을 먼저 열어 주세요.');
  run($('#send'), async () => {
    const data = await teacherPost('send', group, $('#message').value);
    if (current.group !== group) return;
    render(data);
    $('#message').value = '';
    $('#sent').textContent = `${group}모둠에 보냈어요.`;
  });
};

function render(data) {
  current = data;
  const { group, name, note, rounds, reports = [], options } = data;
  $('#title').textContent = `${group}모둠 · ${name}`;
  $('#send').textContent = `${group}모둠에 보내기`;
  $('#note').replaceChildren(element('p', note?.hiddenProblem || '로컬 교사용 해설이 없습니다.'),
    ...(note?.clues || []).map(c => element('p', c)), element('p', note?.discussionQuestion));
  $('#records').replaceChildren();
  if (!rounds.length) $('#records').textContent = '아직 제출한 수정안이 없어요.';
  rounds.slice().reverse().forEach(({ plan, letters }, i) => {
    const section = element('div', null, 'record');
    const names = options.filter(o => plan.includes(o.id)).map(o => o.name);
    section.append(element('b', `${rounds.length - i}회 · ${names.join(' / ') || '수정 전'}`));
    for (const { name, decision } of letters) {
      const detail = decision ? `${decision.choice} · 근거: ${decision.evidence} · 이유: ${decision.reason}` : '판단 전';
      section.append(element('div', `${name} — ${detail}`));
    }
    $('#records').append(section);
  });
  $('#reports').replaceChildren(...reports.map(r => element('p', `${r.name} · ${r.reason} — ${r.body}`)));
  if (!reports.length) $('#reports').textContent = '접수한 신고가 없습니다.';
}

syncGroup(() => current?.group, async () => {
  if (!current || document.hidden) return;
  try {
    const data = await teacherPost('view', current.group);
    if (data.group === current.group && data.revision > current.revision) render(data);
  } catch (error) {
    notify(`교사실 새로고침 실패: ${error.message}`);
  }
});
