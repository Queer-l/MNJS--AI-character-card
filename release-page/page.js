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

const stories = {
  start: [$('#line').textContent, ...Array.from($('#choices').children, (b,i) => [b.textContent, i ? 'letter' : 'island'])],
  island: ['好。踩着我的脚印走，别回头。要是听见有人叫你的名字，你会怎么办？', ['握紧你的手，继续往前。','shore'], ['停下来，听清那个声音。','echo']],
  letter: ['去过。上次我在那里捡到一封写给你的信，落款却是明天。', ['拆开它。','echo'], ['等明天一起读吧。','shore']],
  shore: ['天亮时，岛已经消失了。可你看，我们的鞋里都藏着一颗蓝色的星星。', ['重新选择','start']],
  echo: ['那是未来的你留给我的一句话。“下一次流星来的时候，换我守灯。”', ['重新选择','start']]
};
function scene(key) {
  const [line, ...options] = stories[key];
  $('#line').textContent = line;
  $('#choices').replaceChildren(...options.map(([label,next]) => {
    const button = document.createElement('button');
    button.textContent = label;
    button.onclick = () => scene(next);
    return button;
  }));
  if (key !== 'start' || document.activeElement === document.body && location.hash === '#demo') {
    $('#choices button').focus({preventScroll:true});
  }
}
scene('start');
const audio = $('audio'), video = $('video'), music = $('#music');
audio.volume = .35;
function soundState() {
  music.setAttribute('aria-pressed',String(!audio.paused));
  music.title = audio.paused ? '播放背景音乐' : '暂停背景音乐';
  music.setAttribute('aria-label',music.title);
}
audio.onplay = soundState;
audio.onpause = soundState;
video.onplay = () => audio.pause();
music.onclick = async () => {
  if (!audio.paused) return audio.pause();
  video.pause();
  try { await audio.play(); } catch { music.title = '背景音乐无法播放'; }
};
