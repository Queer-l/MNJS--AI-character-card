const $ = selector => document.querySelector(selector);
if (location.protocol === 'file:') {
  for (const link of document.querySelectorAll('#download a[href*="/releases/download/"]')) {
    link.href = '../dist/' + link.pathname.split('/').slice(-2).join('/');
    link.download = '';
  }
}
const theme = $('#theme');
function setTheme(dark) {
  document.documentElement.classList.toggle('dark', dark);
  theme.querySelector('use').setAttribute('href', dark ? '#sun' : '#moon');
  theme.setAttribute('aria-label', dark ? '切换到浅色' : '切换到深色');
}
try { setTheme(localStorage.getItem('mnjs-site-theme') === 'dark'); } catch {}
theme.onclick = () => {
  setTheme(!document.documentElement.classList.contains('dark'));
  try { localStorage.setItem('mnjs-site-theme', document.documentElement.className); } catch {}
};
const menu = $('.menu');
function showNav(open) {
  $('#links').classList.toggle('open',open);
  menu.setAttribute('aria-expanded', String(open));
}
menu.onclick = () => showNav(!$('#links').classList.contains('open'));
document.addEventListener('click', e => { if (!menu.contains(e.target)) showNav(false); });
document.addEventListener('keydown', e => { if(e.key === 'Escape') showNav(false); });

const shot = $('#shot');
const dialog = $('dialog');
const buttons = document.querySelectorAll('[data-shot]');
const shotSizes = { town:[1420,974], cards:[1250,890], plaza:[1250,890], studio:[1250,890] };
buttons.forEach(button => button.onclick = () => {
  buttons.forEach(tab => tab.setAttribute('aria-pressed',String(tab === button)));
  const size = shotSizes[button.dataset.shot];
  if (size) { shot.width = size[0]; shot.height = size[1]; }
  shot.src = 'assets/' + button.dataset.shot + '.png?v=7';
  shot.alt = button.dataset.alt || button.textContent + ' · Windows 暖纸浅色主题实机截图';
  $('.caption').textContent = button.dataset.caption + ' · Windows 实机截图 · 点击放大';
});
function enlarge(original, poster = false) {
  const image = dialog.querySelector('img');
  dialog.classList.toggle('poster-view', poster);
  dialog.setAttribute('aria-label', poster ? '功能海报大图' : '实机截图大图');
  image.src = original.src;
  image.alt = original.alt;
  dialog.showModal();
  dialog.scrollTo(0, 0);
}
$('.screen').onclick = () => enlarge(shot);
dialog.onclick = () => dialog.close();

const stage = $('.poster-stage');
const posters = [...stage.querySelectorAll('button')];
const tabs = [...document.querySelectorAll('.poster-tabs button')];
const count = posters.length;
let current = 0;

function showPoster(index) {
  current = (index + count) % count;
  posters.forEach((poster, i) => {
    const distance = (i - current + count) % count;
    const position = distance === 0 ? 'current' : distance === 1 ? 'next' : distance === count - 1 ? 'prev' : 'hidden';
    poster.dataset.position = position;
    poster.tabIndex = position === 'current' ? 0 : -1;
    poster.inert = position === 'hidden';
    poster.setAttribute('aria-label', (i === current ? '放大' : '查看') + tabs[i].textContent + '海报');
    tabs[i].setAttribute('aria-pressed', String(i === current));
  });
  $('.poster-hint span').textContent = (current + 1) + ' / ' + count;
}

tabs.forEach((tab, i) => tab.onclick = () => showPoster(i));
const [previous, next] = document.querySelectorAll('.poster-arrow');
previous.onclick = () => showPoster(current - 1);
next.onclick = () => showPoster(current + 1);
$('#highlights').addEventListener('keydown', event => {
  if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
  event.preventDefault();
  showPoster(current + (event.key === 'ArrowRight' ? 1 : -1));
  if (stage.contains(event.target)) posters[current].focus({preventScroll:true});
  if (tabs.includes(event.target)) tabs[current].focus({preventScroll:true});
});

let drag;
let moved = false;
posters.forEach((poster, i) => {
  poster.onclick = event => {
    if (moved && event.detail) return;
    if (current === i) enlarge(poster.querySelector('img'), true);
    else showPoster(i);
  };
  poster.onpointerdown = event => {
    if (event.button !== 0 || !event.isPrimary) return;
    moved = false;
    drag = { id:event.pointerId, start:event.clientX };
    poster.setPointerCapture(event.pointerId);
  };
});
stage.onpointermove = event => {
  if (drag?.id !== event.pointerId) return;
  const dx = event.clientX - drag.start;
  if (!moved && Math.abs(dx) < 7) return;
  moved = true;
  stage.classList.add('dragging');
  stage.style.setProperty('--drag', Math.max(-140, Math.min(140, dx * .65)) + 'px');
};
function finishDrag(event) {
  if (drag?.id !== event.pointerId) return;
  const dx = event.clientX - drag.start;
  drag = null;
  stage.classList.remove('dragging');
  stage.style.removeProperty('--drag');
  if (event.type === 'pointerup' && Math.abs(dx) > 36) {
    moved = true;
    showPoster(current + (dx < 0 ? 1 : -1));
  }
}
window.addEventListener('pointerup', finishDrag);
window.addEventListener('pointercancel', finishDrag);
window.addEventListener('blur', () => {
  if (drag) finishDrag({ pointerId: drag.id, type: 'blur' });
});
showPoster(0);
