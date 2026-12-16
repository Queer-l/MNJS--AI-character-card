(() => {
  const screen = document.getElementById('launch');
  const status = screen.querySelector('p');
  const retry = screen.querySelector('button');
  const started = performance.now();
  retry.onclick = () => location.reload();

  function fail(message) {
    clearTimeout(timeout);
    screen.classList.add('stalled');
    status.textContent = message || '工作台启动失败，请重新加载。';
    retry.hidden = false;
  }
  function onError(event) {
    if (event.target === window || event.target instanceof HTMLScriptElement) fail();
  }
  const timeout = setTimeout(() => fail('加载时间较长，可以继续等待或重新加载。'), 12000);
  window.addEventListener('error', onError, true);
  window.launchScreen = {
    fail,
    finish(after) {
      clearTimeout(timeout);
      window.removeEventListener('error', onError, true);
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const delay = reduced ? 0 : Math.max(0, 600 - (performance.now() - started));
      setTimeout(() => {
        screen.classList.add('leaving');
        setTimeout(() => {
          screen.remove();
          after();
        }, reduced ? 0 : 220);
      }, delay);
    }
  };
})();
