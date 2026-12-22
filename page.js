const $ = selector => document.querySelector(selector);
if (location.protocol === 'file:') {
  for (const link of document.querySelectorAll('#download a[href*="/releases/download/"]')) {
    link.href = '../dist/v0.5.1-multitag/' + link.pathname.split('/').pop();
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
buttons.forEach(button => button.onclick = () => {
  buttons.forEach(tab => tab.setAttribute('aria-pressed',String(tab === button)));
  shot.src = 'assets/' + button.dataset.shot + '.png';
  shot.alt = button.textContent + ' · Windows 实机截图';
});
$('.screen').onclick = () => {
  const image = dialog.querySelector('img');
  image.src = shot.src;
  image.alt = shot.alt;
  dialog.showModal();
  dialog.scrollLeft = 0;
};
dialog.onclick = () => dialog.close();

const copyQQ = $('#copy-qq');
let resetCopy;
copyQQ.onclick = async () => {
  const number = $('#qq');
  try {
    await navigator.clipboard.writeText(number.textContent);
    copyQQ.textContent = '已复制';
  } catch {
    window.getSelection().selectAllChildren(number);
    copyQQ.textContent = '请手动复制';
  }
  clearTimeout(resetCopy);
  resetCopy = setTimeout(() => { copyQQ.textContent = '复制号码'; }, 2500);
};
