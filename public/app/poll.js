// 변경 번호만 짧게 확인하고, 바뀌었을 때만 onChange를 부른다.
// 탭이 숨겨지면 멈추고, 한동안 변화가 없으면 간격을 늘린다.
export function createPoller({ fetchRevs, onChange, onError, fast = 4000, slow = 15000, idleAfter = 90000 }) {
  let timer = null;
  let last = null;
  let lastChange = Date.now();
  let running = false;
  let ticking = false;

  const key = (revs) => JSON.stringify(revs ?? null);

  function schedule() {
    if (!running || timer || document.hidden) return;
    const idle = Date.now() - lastChange > idleAfter;
    timer = setTimeout(tick, idle ? slow : fast);
  }

  async function tick() {
    timer = null;
    if (!running || document.hidden || ticking) return;
    ticking = true;
    try {
      const revs = await fetchRevs();
      const k = key(revs);
      if (last !== null && k !== last) {
        lastChange = Date.now();
        last = k;
        await onChange(revs);
      }
      last = k;
    } catch (err) {
      onError?.(err);
    } finally {
      ticking = false;
      schedule();
    }
  }

  function onVisibility() {
    if (document.hidden) {
      clearTimeout(timer);
      timer = null;
    } else if (running) {
      lastChange = Date.now();
      clearTimeout(timer);
      timer = null;
      tick();
    }
  }

  document.addEventListener('visibilitychange', onVisibility);

  return {
    start(revs) {
      if (revs !== undefined) last = key(revs);
      running = true;
      schedule();
    },
    // 직접 상태를 받아 왔을 때 기준 번호를 맞춘다.
    sync(revs) {
      last = key(revs);
    },
    // 방금 무언가를 했으니 한동안 빠르게 확인한다.
    bump() {
      lastChange = Date.now();
      clearTimeout(timer);
      timer = null;
      schedule();
    },
    stop() {
      running = false;
      clearTimeout(timer);
      timer = null;
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
