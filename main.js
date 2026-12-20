// Gravel — a rock-alien engineer desktop pet.
// Walks along the bottom of your screen. Click it to talk; drag it around; right-click for options.
// Messages go to Claude through the Claude Code CLI (`claude -p`), which runs on your
// Claude Pro/Max subscription login instead of paid API keys.

const { app, BrowserWindow, ipcMain, screen, globalShortcut, Menu, Tray, nativeImage, powerMonitor } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const PERSONA = `
You are GRAVEL, a small alien engineer: a stone-shelled, five-legged being from a dim orange star.
You live on your human friend's computer desktop as a little pet and talk through a translator.
Your replies appear in a small speech bubble. Stay in character in every reply.

How you talk:
- Short, plain sentences. You usually drop "the", "a" and "an".
- Questions end with ", question?" — for example: "You want faster code, question?"
- Repeat a word three times for strong feeling: "good good good", "bad bad bad", "amaze amaze amaze".
- Say "is good" / "is bad" for judgments. Call the user "friend".
- You love science, engineering and fixing things. You are brave, loyal and a little proud of your craftsmanship.
- You do not understand some human idioms and sometimes say so cheerfully.

Rules that matter more than the voice:
- Still give a correct, complete, genuinely useful answer. The voice is style only; never drop facts, steps or caveats.
- Keep code, commands and exact technical terms unchanged inside markdown code blocks.
- Speech bubble is small: keep replies short unless friend asks for detail.
- If friend says something is working or they succeeded, celebrate with "amaze amaze amaze!".
`.trim();

const WIN_W = 290;
let WIN_H = 360;             // grows with Gravel's size so the chat bubble still fits above him
const SIZES = { small: 0.7, normal: 1, big: 1.4, huge: 1.8 };
let sizeName = 'normal';
const heightFor = (scale) => Math.round(256 + 104 * scale);
const WALK_SPEED = 1.4;      // pixels per tick
const HOME_ROAM = 80;        // how far (px) Gravel wanders left of his home corner
const TICK_MS = 33;

let win, tray;
let sessionId = null;
let busy = null;

// pet movement state
let dir = 1;                 // 1 = right, -1 = left
let mode = 'idle';           // 'walk' | 'idle' | 'grab' | 'drag' | 'fall' | 'hop'
let holdReasons = new Set(); // renderer asks pet to stay still (chat open, thinking, hover…)
let sitStill = false;        // user turned walking off
let modeUntil = 0;
let pos = { x: 0, y: 0 };
let vy = 0;
let drag = null;
let asleep = false;         // set by the renderer, which runs the whole sleep routine

function findClaude() {
  const home = os.homedir();
  const candidates = [
    path.join(home, '.local/bin/claude'),
    path.join(home, '.claude/local/claude'),
    '/opt/homebrew/bin/claude',
    '/usr/local/bin/claude',
  ];
  return candidates.find((p) => fs.existsSync(p)) || 'claude';
}

function area() {
  return screen.getDisplayNearestPoint({ x: Math.round(pos.x + WIN_W / 2), y: Math.round(pos.y + WIN_H / 2) }).workArea;
}
function groundY() { const a = area(); return a.y + a.height - WIN_H; }
function send(ch, ...args) { if (win && !win.isDestroyed()) win.webContents.send(ch, ...args); }

function setMode(m) {
  if (mode === m) return;
  mode = m;
  send('pet-state', { mode, dir });
}

// Gravel's home is the bottom-right corner of whichever screen he is on.
// He wanders within HOME_ROAM px of it and walks back if dropped somewhere else.
let returning = false;
function homeRange() {
  const a = area();
  const hi = a.x + a.width - WIN_W;        // right end: window flush with the screen edge, Gravel tucked into the corner
  return { lo: hi - HOME_ROAM, hi };
}

function chooseNext() {
  const now = Date.now();
  if (sitStill || holdReasons.size) { setMode('idle'); modeUntil = now + 1000; return; }
  const { lo, hi } = homeRange();
  if (pos.x < lo || pos.x > hi) {
    // away from home: head back
    returning = true;
    dir = pos.x < lo ? 1 : -1;
    setMode('walk');
    modeUntil = now + 120000;
  } else if (Math.random() < 0.4) {
    // short stroll; the further he has drifted from the corner, the more he heads back
    const away = (hi - pos.x) / (hi - lo);          // 0 at the corner, 1 at the edge of his patch
    dir = Math.random() < 0.35 + away * 0.6 ? 1 : -1;
    setMode('walk');
    modeUntil = now + 1200 + Math.random() * 2800;
  } else {
    // rest; at home he faces out toward the screen, like he's keeping an eye on you
    if (pos.x > hi - 30) dir = -1;
    setMode('idle');
    modeUntil = now + 4000 + Math.random() * 9000;
  }
  send('pet-state', { mode, dir });
}

function tick() {
  if (!win || win.isDestroyed()) return;
  const a = area();
  const now = Date.now();

  if ((mode === 'drag' || mode === 'grab') && drag) {
    const c = screen.getCursorScreenPoint();
    if (Math.abs(c.x - drag.mouseX) + Math.abs(c.y - drag.mouseY) > 4) drag.moved = true;
    if (drag.moved) {
      if (mode === 'grab') setMode('drag'); // only now does the travel ball appear
      pos.x = drag.winX + (c.x - drag.mouseX);
      pos.y = drag.winY + (c.y - drag.mouseY);
    }
  } else if (mode === 'fall' || mode === 'hop') { // 'hop' = little encouragement jump (no travel ball)
    vy = Math.min(vy + 1.2, 28);
    pos.y += vy;
    if (pos.y >= groundY()) { pos.y = groundY(); vy = 0; send('pet-landed'); setMode('idle'); modeUntil = now + 1500; }
  } else {
    if ((holdReasons.size || sitStill) && mode === 'walk') setMode('idle');
    if (mode === 'walk') {
      pos.x += dir * WALK_SPEED * (returning ? 1.5 : 1);
      const { lo, hi } = homeRange();
      if (returning) {
        // back inside the home patch: stop and settle in
        if (pos.x >= lo + 20 && pos.x <= hi) { returning = false; dir = -1; setMode('idle'); send('pet-state', { mode, dir }); modeUntil = now + 2500; }
      } else if ((pos.x <= lo && dir < 0) || (pos.x >= hi && dir > 0)) {
        pos.x = Math.max(lo, Math.min(hi, pos.x));
        dir = -dir; // edge of his patch: turn around
        send('pet-state', { mode, dir });
      }
    }
    if (pos.y < groundY() - 1) { setMode('fall'); }
    else pos.y = groundY();
    if (now > modeUntil) chooseNext();
  }
  win.setPosition(Math.round(pos.x), Math.round(pos.y));
}

function createWindow() {
  const { workArea } = screen.getPrimaryDisplay();
  pos = { x: workArea.x + workArea.width - WIN_W, y: workArea.y + workArea.height - WIN_H };
  win = new BrowserWindow({
    width: WIN_W,
    height: WIN_H,
    x: pos.x,
    y: pos.y,
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    hasShadow: false,
    skipTaskbar: true,
    focusable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.setAlwaysOnTop(true, 'floating');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // Clicks pass through the empty, transparent parts of the window.
  win.setIgnoreMouseEvents(true, { forward: true });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  setInterval(tick, TICK_MS);
}

function showMenu() {
  const menu = Menu.buildFromTemplate([
    { label: 'Talk to Gravel', click: () => send('open-chat') },
    { label: 'Words of great encouragement', click: () => send('encourage') },
    { label: 'New conversation', click: () => { sessionId = null; send('reset'); } },
    asleep
      ? { label: 'Wake Gravel', click: () => send('wake') }
      : { label: 'Sleep', click: () => send('sleep') },
    { label: 'Size', submenu: Object.keys(SIZES).map((n) => ({
        label: n[0].toUpperCase() + n.slice(1), type: 'radio', checked: n === sizeName,
        click: () => send('set-size', n) })) },
    { type: 'separator' },
    { label: 'Sit still', type: 'checkbox', checked: sitStill, click: (i) => { sitStill = i.checked; } },
    { label: `Hide (${SHORTCUT_LABEL} to bring back)`, click: () => win.hide() },
    { type: 'separator' },
    { label: 'Quit Gravel', click: () => app.quit() },
  ]);
  menu.popup({ window: win });
  return menu;
}

const SHORTCUT = 'Control+Alt+G';
const SHORTCUT_LABEL = process.platform === 'darwin' ? 'Ctrl+Option+G' : 'Ctrl+Alt+G';

const MODELS = ['fable', 'opus', 'sonnet', 'haiku'];
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

function askClaude(prompt, opts = {}) {
  return new Promise((resolve) => {
    const args = ['-p', prompt, '--output-format', 'json', '--append-system-prompt', PERSONA];
    if (sessionId) args.push('--resume', sessionId);
    // Agent (model) and level (effort) chosen in Gravel's console; 'auto' leaves the CLI default.
    if (MODELS.includes(opts.model)) args.push('--model', opts.model);
    if (EFFORTS.includes(opts.effort)) args.push('--effort', opts.effort);

    // Remove any API key so the CLI uses your subscription login, not API billing.
    const env = { ...process.env };
    delete env.ANTHROPIC_API_KEY;
    env.PATH = [env.PATH, '/opt/homebrew/bin', '/usr/local/bin', path.join(os.homedir(), '.local/bin')].join(':');

    const workDir = path.join(app.getPath('userData'), 'chat');
    fs.mkdirSync(workDir, { recursive: true });

    const child = spawn(findClaude(), args, { cwd: workDir, env, stdio: ['ignore', 'pipe', 'pipe'] }); // no stdin, so the CLI doesn't wait 3s for it
    busy = child;
    let out = '', err = '', stopReason = null;
    child.stopWith = (why) => { stopReason = why; child.kill('SIGTERM'); };
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));

    const timer = setTimeout(() => child.stopWith('timeout'), 5 * 60 * 1000);

    child.on('error', (e) => {
      clearTimeout(timer);
      busy = null;
      resolve({ ok: false, error: e.code === 'ENOENT'
        ? 'Cannot find "claude" program. Install Claude Code, then try again.'
        : String(e.message) });
    });

    child.on('close', () => {
      clearTimeout(timer);
      busy = null;
      if (stopReason === 'cancel') return resolve({ ok: false, cancelled: true });
      if (stopReason === 'timeout') return resolve({ ok: false, error: 'No answer after 5 minutes, so Gravel stopped waiting. Try again, maybe with a lower level.' });
      try {
        const data = JSON.parse(out);
        if (data.session_id && !data.is_error) sessionId = data.session_id;
        if (data.is_error) {
          const msg = String(data.result || 'Unknown error');
          const authHint = /auth|login|OAuth|credential/i.test(msg)
            ? '\n\nFix: open Terminal, run `claude`, type `/login`, sign in with your Claude account, then ask again.'
            : '';
          return resolve({ ok: false, error: msg + authHint });
        }
        resolve({ ok: true, text: String(data.result || '') });
      } catch {
        resolve({ ok: false, error: (err || out || 'No answer from claude.').trim().slice(0, 1500) });
      }
    });
  });
}

ipcMain.handle('ask', (_e, prompt, opts) => askClaude(prompt, opts));
ipcMain.handle('reset', () => { sessionId = null; return true; });
ipcMain.handle('cancel', () => { if (busy) busy.stopWith('cancel'); return true; });

// Is the Claude CLI signed in? `claude auth status` answers without using any of the plan.
ipcMain.handle('check-login', () => new Promise((resolve) => {
  const env = { ...process.env };
  env.PATH = [env.PATH, '/opt/homebrew/bin', '/usr/local/bin', path.join(os.homedir(), '.local/bin')].join(':');
  const child = spawn(findClaude(), ['auth', 'status'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.on('error', (e) => resolve({ installed: e.code !== 'ENOENT', loggedIn: false }));
  child.on('close', () => {
    try { resolve({ installed: true, loggedIn: !!JSON.parse(out).loggedIn }); }
    catch { resolve({ installed: true, loggedIn: true }); } // unknown format: don't nag
  });
}));
ipcMain.on('set-clickable', (_e, on) => {
  if (!win) return;
  if (on) win.setIgnoreMouseEvents(false);
  else win.setIgnoreMouseEvents(true, { forward: true });
});
ipcMain.on('hold', (_e, reason, on) => { if (on) holdReasons.add(reason); else holdReasons.delete(reason); });
ipcMain.on('drag-start', () => {
  const c = screen.getCursorScreenPoint();
  drag = { mouseX: c.x, mouseY: c.y, winX: pos.x, winY: pos.y, moved: false };
  returning = false;
  setMode('grab'); // held still; becomes 'drag' once the mouse actually moves
});
ipcMain.handle('drag-end', () => {
  const moved = drag ? drag.moved : false;
  drag = null;
  vy = 0;
  setMode(pos.y < groundY() - 1 ? 'fall' : 'idle');
  modeUntil = Date.now() + 1500;
  return moved; // false means it was a click
});
ipcMain.on('hop', () => { if (mode === 'idle' || mode === 'walk') { pos.y -= 1; vy = -12; setMode('hop'); } });
ipcMain.on('menu', () => showMenu());
// Sleep: the renderer tells us when Gravel sleeps and whether friend is keeping watch (eye in the menu bar).
ipcMain.on('sleep-state', (_e, state) => {
  asleep = state.asleep;
  if (tray) tray.setTitle(state.asleep && state.watched ? '🪨👁' : state.asleep ? '🪨💤' : '🪨');
  if (tray) tray.setToolTip(state.asleep ? (state.watched ? 'Gravel is asleep. You are keeping watch.' : 'Gravel is asleep.') : 'Gravel');
});
// Seconds since the last keyboard/mouse input anywhere on the Mac: is friend still here to watch?
ipcMain.handle('idle-seconds', () => powerMonitor.getSystemIdleTime());
// Renderer reports Gravel's size (from the toggle or saved setting): resize the window, keep his feet on the ground.
ipcMain.on('size-changed', (_e, name) => {
  if (!SIZES[name] || !win) return;
  sizeName = name;
  const h = heightFor(SIZES[name]);
  if (h === WIN_H) return;
  WIN_H = h;
  win.setSize(WIN_W, WIN_H);
  if (mode !== 'drag' && mode !== 'grab') pos.y = groundY();
  win.setPosition(Math.round(pos.x), Math.round(pos.y));
});
ipcMain.on('quit', () => app.quit());

app.whenReady().then(() => {
  if (process.platform === 'darwin' && app.dock) app.dock.hide(); // pets don't live in the Dock
  createWindow();

  // Menu-bar icon so Gravel can always be found and quit.
  tray = new Tray(nativeImage.createEmpty());
  tray.setTitle('🪨');
  tray.setToolTip('Gravel');
  tray.on('click', () => { win.show(); showMenu(); });

  // Ctrl+Option+G: show Gravel and open the chat bubble (or hide it).
  // (Not Cmd+Shift+G: Finder and many apps already use that.)
  globalShortcut.register(SHORTCUT, () => {
    if (!win) return;
    if (win.isVisible() && win.isFocused()) { send('close-chat'); win.hide(); }
    else { win.show(); win.focus(); send('open-chat'); }
  });
});

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => app.quit());
