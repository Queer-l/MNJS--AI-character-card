/**
 * 开发启动入口。
 * 某些 Electron 宿主终端会设置 ELECTRON_RUN_AS_NODE=1；直接启动 electron.exe 时
 * 它会被当成普通 Node.js 运行。这里在派生主进程前移除该变量，避免主进程拿不到 Electron API。
 */
const { spawn } = require('node:child_process');
const path = require('node:path');

const project = path.join(__dirname, '..');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(require('electron'), [project], {
  cwd: project,
  env,
  stdio: 'inherit'
});

child.on('error', error => {
  console.error('无法启动 Electron：' + error.message);
  process.exitCode = 1;
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  if (code !== null && (code >>> 0) === 0x80000003) {
    const runtime = path.join(project, 'node_modules', 'electron', 'dist');
    console.error([
      'Electron 在应用代码运行前以 0x80000003 退出。',
      '常见原因是 Electron 运行文件继承了工作区的“低完整性”标记，Windows 会因此阻止 Chromium 沙箱启动。',
      '请在普通 PowerShell 中修复该目录的标记后重试：',
      `icacls "${runtime}" /setintegritylevel "(OI)(CI)M" /T`,
      '如果仍失败，请从普通 Windows 资源管理器双击 start.cmd，不要在受限沙箱终端中启动。'
    ].join('\n'));
  }
  // Windows 的 0x80000003 等 32 位无符号退出码转为 Node 可接受的有符号值。
  process.exitCode = code === null ? 1 : code > 0x7fffffff ? code - 0x100000000 : code;
});
