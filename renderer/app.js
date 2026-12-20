// ---------- settings you can tweak ----------
const ENCOURAGE_MIN_MINUTES = 4;   // shortest wait between encouragement shouts
const ENCOURAGE_MAX_MINUTES = 9;   // longest wait
const TYPE_SPEED_MS = 12;          // typewriter speed per character
const SLEEP_AFTER_MINUTES = 30;    // Gravel gets tired after this long without chatting…
const SLEEP_AFTER_MINUTES_LATE = 10; // …or this long late at night (11pm–6am)
const AWAY_SECONDS = 300;          // no mouse/keyboard for this long = friend stopped keeping watch

const ENCOURAGEMENTS = [
  'You are smart human. Problem is not smarter than you.',
  'Fail is data. Data is good good good.',
  'Many small steps make big bridge.',
  'Rest is also engineering. Tired brain makes bad math.',
  'Gravel believes in friend. Gravel is never wrong about engineering.',
  'Hard problem means you are doing important thing.',
  'Bug is scared of you. Is true. Gravel checked.',
  'Drink water, friend. Human is mostly water. Need refill.',
  'You did hard thing yesterday. You can do hard thing today.',
  'Shell gets stronger from pressure. You also, question?',
  'Every expert was once confused beginner. Gravel too. Long ago.',
  'Not done yet is not same as not good enough.',
  'Gravel is proud of friend. Very very very proud.',
  'Take break, then fix. Fix is easier after break.',
  'Stars are big. You are small. You still matter. Is science.',
];

// Things that trigger the big AMAZE AMAZE AMAZE celebration.
const AMAZE_RE = /\b(it'?s|it is|its|is|everything'?s?|all) (finally )?(working|works|alive|running|fixed)\b|\bit (finally )?works?\b|\bit worked\b|\bworked!|\bwe did it\b|\bi did it\b|\bfixed it\b|\bnailed it\b|\bsuccess(ful)?\b|\bit passed\b|\btests? pass(ed)?\b|\bamaze\b/i;

// ---------- elements ----------
const $ = (s) => document.querySelector(s);
const pet = $('#pet'), flip = $('#flip'), notes = $('#notes');
const bubble = $('#bubble'), log = $('#log'), input = $('#input'), form = $('#ask'), sendBtn = $('#send'), status = $('#status');
const shout = $('#shout'), amaze = $('#amaze'), stage = $('#stage');

// Fallback so the page can be previewed in a normal browser without Electron.
const api = window.gravel || {
  ask: async (p) => ({ ok: true, text: `Preview mode, friend. You said: "${p}".` }),
  reset: async () => true, cancel: async () => true, setClickable() {}, hold() {},
  dragStart() {}, dragEnd: async () => false, hop() {}, menu() {}, quit() {}, on() {},
};

// ---------- click-through: only the pet and bubbles catch the mouse ----------
let clickable = false, hovering = false;
window.addEventListener('mousemove', (e) => {
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const hit = !!(el && el.closest('.hit:not(.hidden)'));
  if (hit !== clickable) { clickable = hit; api.setClickable(hit); }
  const onPet = !!(el && el.closest('#pet'));
  if (onPet !== hovering) { hovering = onPet; api.hold('hover', onPet); } // pet stops so you can catch it
});
document.addEventListener('mouseleave', () => {
  clickable = false; api.setClickable(false);
  if (hovering) { hovering = false; api.hold('hover', false); }
});

// ---------- pet state from main process (walk / idle / drag / fall) ----------
let moveMode = 'idle';
api.on('pet-state', ({ mode, dir }) => {
  pet.classList.remove('walk', 'idle', 'grab', 'drag', 'fall', 'hop');
  pet.classList.add(mode);
  moveMode = mode;
  flip.classList.toggle('left', dir < 0);
});
api.on('pet-landed', () => {
  pet.classList.remove('land'); void pet.offsetWidth; pet.classList.add('land');
  setTimeout(() => pet.classList.remove('land'), 350);
});
api.on('open-chat', () => openChat());
api.on('close-chat', () => closeChat());
api.on('encourage', () => encourage());
api.on('reset', () => resetChat());
api.on('sleep', () => askToSleep('menu'));
api.on('wake', () => wakeUp('menu'));

// ---------- drag, click, right-click ----------
pet.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return;
  e.preventDefault();
  lastChat = Date.now();
  if (asleep) { wakeUp('click'); return; } // a click wakes him (and opens the chat)
  api.dragStart();
  const up = async () => {
    window.removeEventListener('mouseup', up);
    const moved = await api.dragEnd();
    if (!moved) toggleChat();
  };
  window.addEventListener('mouseup', up);
});
pet.addEventListener('contextmenu', (e) => { e.preventDefault(); api.menu(); });

// ---------- tiny markdown ----------
function esc(s) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function inline(s) {
  return s
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
}
function renderMarkdown(md) {
  const parts = md.split(/```[\w-]*\n?([\s\S]*?)```/g);
  let html = '';
  parts.forEach((part, i) => {
    if (i % 2 === 1) { html += `<pre><code>${esc(part.replace(/\n$/, ''))}</code></pre>`; return; }
    for (const b of esc(part).split(/\n{2,}/)) {
      if (!b.trim()) continue;
      const lines = b.split('\n');
      if (lines.every((l) => /^\s*[-*] /.test(l) || !l.trim())) {
        html += '<ul>' + lines.filter((l) => l.trim()).map((l) => `<li>${inline(l.replace(/^\s*[-*] /, ''))}</li>`).join('') + '</ul>';
      } else if (lines.every((l) => /^\s*\d+[.)] /.test(l) || !l.trim())) {
        html += '<ol>' + lines.filter((l) => l.trim()).map((l) => `<li>${inline(l.replace(/^\s*\d+[.)] /, ''))}</li>`).join('') + '</ol>';
      } else {
        html += `<p>${inline(b.replace(/^#+\s*/gm, '')).replace(/\n/g, '<br>')}</p>`;
      }
    }
  });
  return html;
}

// ---------- moods (talking / thinking / excited) ----------
function mood(m, text) {
  pet.classList.remove('talking', 'thinking', 'excited');
  if (m) pet.classList.add(m);
  document.body.dataset.mood = m || '';
  status.textContent = text || 'listening';
}
function floatNotes(n = 3) {
  const glyphs = ['♪', '♫', '♬', '♩'];
  for (let i = 0; i < n; i++) {
    setTimeout(() => {
      const el = document.createElement('span');
      el.className = 'note';
      el.textContent = glyphs[Math.floor(Math.random() * glyphs.length)];
      el.style.left = 40 + Math.random() * 40 + 'px';
      el.style.setProperty('--dx', (Math.random() * 40 - 20) + 'px');
      notes.appendChild(el);
      setTimeout(() => el.remove(), 1500);
    }, i * 180);
  }
}
function chordLine() {
  const g = ['♪', '♫', '♬', '♩', '♭', '♯'];
  return Array.from({ length: 6 + Math.floor(Math.random() * 6) }, () => g[Math.floor(Math.random() * g.length)]).join('');
}

// ---------- chat bubble ----------
let autoCloseTimer;
function armAutoClose(ms) {
  clearTimeout(autoCloseTimer);
  if (bubble.classList.contains('hidden')) return;
  autoCloseTimer = setTimeout(() => {
    if (busy) return armAutoClose(60 * 1000); // never close while a reply is on its way
    closeChat();
  }, ms);
}
// Clicked away from Gravel (another app, the desktop…): the chat tucks away right away.
// A reply still on its way reopens it when it arrives.
window.addEventListener('blur', () => setTimeout(() => { if (!document.hasFocus()) closeChat(); }, 120));
window.addEventListener('focus', () => armAutoClose(3 * 60 * 1000));
bubble.addEventListener('pointerdown', () => armAutoClose(3 * 60 * 1000));
bubble.addEventListener('keydown', () => armAutoClose(3 * 60 * 1000));

function openChat() {
  if (asleep) { wakeUp('chat'); return; }
  lastChat = Date.now();
  if (asking) { asking = null; pet.classList.remove('sleepy'); sleepyUntil = Date.now() + 20 * 60 * 1000; } // talking instead of sleeping
  hideShout();
  bubble.classList.remove('hidden');
  api.hold('chat', true);
  setTimeout(() => input.focus(), 50);
  scrollDown();
  armAutoClose(3 * 60 * 1000);
  if (!loginOk) checkLogin(); // maybe they signed in since
}
function closeChat() {
  bubble.classList.add('hidden');
  api.hold('chat', false);
  clearTimeout(autoCloseTimer);
  input.blur();
}
function toggleChat() { bubble.classList.contains('hidden') ? openChat() : closeChat(); }

function scrollDown() { log.scrollTop = log.scrollHeight; }
function trimLog() { while (log.children.length > 30) log.firstChild.remove(); }
function addMine(text) {
  const el = document.createElement('div');
  el.className = 'msg me';
  el.textContent = text;
  log.appendChild(el); trimLog(); scrollDown();
}
function addThinking() {
  const el = document.createElement('div');
  el.className = 'msg gravel';
  el.innerHTML = '<div class="chord">♩ ♩ ♩<span class="tag">HUMMING</span></div><span class="thinking-dots"><span>●</span><span>●</span><span>●</span></span>';
  log.appendChild(el); scrollDown();
  return el;
}
async function speak(el, text, isError = false) {
  if (isError) el.classList.add('error');
  el.innerHTML = `<div class="chord">${chordLine()}<span class="tag">TRANSLATING…</span></div><div class="body"></div>`;
  const body = el.querySelector('.body'), tag = el.querySelector('.tag');
  if (!pet.classList.contains('excited')) mood('talking', 'talking…');
  const noteTimer = setInterval(() => floatNotes(1), 400);
  await new Promise((r) => setTimeout(r, 450));
  tag.textContent = 'TRANSLATED';
  const plain = document.createElement('div');
  plain.style.whiteSpace = 'pre-wrap';
  body.appendChild(plain);
  const step = Math.max(1, Math.ceil(text.length / 500)); // long answers type faster
  for (let i = 0; i < text.length; i += step) {
    plain.textContent = text.slice(0, i + step);
    if (i % (step * 20) === 0) scrollDown();
    await new Promise((r) => setTimeout(r, TYPE_SPEED_MS));
  }
  body.innerHTML = renderMarkdown(text);
  clearInterval(noteTimer);
  scrollDown();
  if (!pet.classList.contains('excited')) mood(busy ? 'thinking' : null, busy ? 'thinking…' : undefined);
}

let busy = false;
const SEND_ICON = sendBtn.innerHTML;
const STOP_ICON = '<svg viewBox="0 0 16 16"><rect x="4.5" y="4.5" width="7" height="7" rx="1.5" fill="currentColor"/></svg>';
function setBusy(on) {
  busy = on;
  api.hold('busy', on);
  sendBtn.classList.toggle('stop', on);
  sendBtn.innerHTML = on ? STOP_ICON : SEND_ICON;
  sendBtn.title = on ? 'Stop waiting' : 'Send';
}
async function submit() {
  if (busy) { api.cancel(); return; } // the send button is a stop button while Gravel waits
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  addMine(text);
  const wantsAmaze = AMAZE_RE.test(text);
  if (wantsAmaze) floatNotes(3); // little hum now; the big AMAZE waits until the reply works

  setBusy(true);
  if (!pet.classList.contains('excited')) mood('thinking', 'thinking…');
  const el = addThinking();
  const res = await api.ask(text, tuning);
  setBusy(false);
  lastChat = Date.now();
  if (asleep) await wakeUp('reply'); // answer arrived while he napped
  if (bubble.classList.contains('hidden')) openChat(); // reply arrived while bubble was closed
  if (res.ok) { if (wantsAmaze) celebrate(); await speak(el, res.text || '…'); }
  else if (res.cancelled) await speak(el, 'Okay. Gravel stop. Ask again when ready, friend.');
  else await speak(el, 'Bad bad bad. Translator problem, friend:\n\n' + res.error, true);
  input.focus();
}
form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
});
// 6. Esc closes the chat (or a shout) whatever has focus inside Gravel
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (asking) return answerWatch(false);
  if (!bubble.classList.contains('hidden')) closeChat(); else hideShout();
});
$('#btn-close').onclick = closeChat;
$('#btn-reset').onclick = async () => { await api.reset(); resetChat(); };
function resetChat() {
  log.innerHTML = '';
  speak(addThinking(), 'New conversation. Gravel memory is fresh fresh fresh. What we build, question?');
}

// ---------- agent (model) & level (effort) toggles ----------
const tuning = Object.assign({ model: 'auto', effort: 'auto', size: 'normal' }, JSON.parse(localStorage.getItem('gravel-tuning') || '{}'));
const SIZES = { small: 0.7, normal: 1, big: 1.4, huge: 1.8 };
function applySize(name) {
  if (!SIZES[name]) name = 'normal';
  if (api.sizeChanged) api.sizeChanged(name);           // app resizes the window first…
  document.documentElement.style.setProperty('--s', SIZES[name]); // …then Gravel grows into it
}
const tune = $('#tune'), tuneTag = $('#tune-tag');
function renderTuning() {
  document.querySelectorAll('.seg').forEach((seg) => {
    seg.querySelectorAll('button').forEach((b) => {
      const on = b.dataset.v === tuning[seg.dataset.key];
      b.classList.toggle('on', on);
      if (on) { const t = seg.querySelector('.thumb'); t.style.left = b.offsetLeft + 'px'; t.style.width = b.offsetWidth + 'px'; }
    });
  });
  $('#btn-tune').classList.toggle('active', !tune.classList.contains('collapsed'));
  const effortName = { medium: 'MED', xhigh: 'XHI' }[tuning.effort] || tuning.effort.toUpperCase();
  tuneTag.textContent = `${tuning.model.toUpperCase()} · ${effortName}`;
}
document.querySelectorAll('.seg').forEach((seg) => {
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    tuning[seg.dataset.key] = b.dataset.v;
    localStorage.setItem('gravel-tuning', JSON.stringify(tuning));
    if (seg.dataset.key === 'size') applySize(b.dataset.v);
    renderTuning();
    floatNotes(1);
  });
});
const toggleTune = () => { tune.classList.toggle('collapsed'); renderTuning(); scrollDown(); };
$('#btn-tune').onclick = toggleTune;
tuneTag.onclick = toggleTune;
renderTuning();
applySize(tuning.size);
api.on('set-size', (name) => { // from the right-click Size menu
  tuning.size = name;
  localStorage.setItem('gravel-tuning', JSON.stringify(tuning));
  applySize(name);
  renderTuning();
});

// ---------- AMAZE AMAZE AMAZE ----------
function celebrate() {
  hideShout();
  amaze.classList.remove('hidden', 'show'); void amaze.offsetWidth; amaze.classList.add('show');
  mood('excited', 'AMAZE!');
  api.hold('amaze', true);
  floatNotes(8);
  const bits = ['♪', '♫', '♬', '✦', '★', '♩'];
  for (let i = 0; i < 30; i++) {
    const c = document.createElement('span');
    c.className = 'confetti';
    c.textContent = bits[i % bits.length];
    const r = pet.getBoundingClientRect();
    c.style.left = r.left + r.width / 2 - 15 + Math.random() * 30 + 'px';
    c.style.color = ['#ff9e3d', '#5fd3c4', '#ff6f5c', '#ffd27a'][i % 4];
    const ang = Math.random() * Math.PI; // spray upward
    const dist = 90 + Math.random() * 130;
    c.style.setProperty('--dx', Math.cos(ang) * dist + 'px');
    c.style.setProperty('--dy', -Math.sin(ang) * dist + 'px');
    c.style.setProperty('--rot', (Math.random() * 720 - 360) + 'deg');
    c.style.animationDuration = 1.2 + Math.random() * 1.2 + 's';
    stage.appendChild(c);
    setTimeout(() => c.remove(), 2600);
  }
  setTimeout(() => {
    amaze.classList.add('hidden');
    api.hold('amaze', false);
    if (pet.classList.contains('excited')) mood(busy ? 'thinking' : null, busy ? 'thinking…' : undefined);
  }, 2800);
}

// ---------- words of great encouragement ----------
let shoutTimer;
function encourage() {
  if (asleep || asking) return; // no shouting while he sleeps
  if (!bubble.classList.contains('hidden')) {
    // chat is open: say it inside the chat instead
    speak(addThinking(), '✦ Words of great encouragement: ' + pick(ENCOURAGEMENTS));
    return;
  }
  showShout('◆ WORDS OF GREAT ENCOURAGEMENT ◆', pick(ENCOURAGEMENTS), 9000);
  api.hop();
  floatNotes(4);
}
function showShout(head, body, ms) {
  shout.querySelector('.shout-head').textContent = head;
  shout.querySelector('.shout-body').textContent = body;
  shout.classList.remove('hidden');
  clearTimeout(shoutTimer);
  shoutTimer = setTimeout(hideShout, ms);
}
function hideShout() { shout.classList.add('hidden'); shout.classList.remove('asking'); clearTimeout(shoutTimer); }
shout.addEventListener('click', () => { if (!asking) hideShout(); });
function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
function scheduleEncouragement() {
  const mins = ENCOURAGE_MIN_MINUTES + Math.random() * (ENCOURAGE_MAX_MINUTES - ENCOURAGE_MIN_MINUTES);
  setTimeout(() => { encourage(); scheduleEncouragement(); }, mins * 60 * 1000);
}

// little idle hums now and then
setInterval(() => { if (moveMode === 'idle' && !busy && !asleep && Math.random() < 0.3) floatNotes(2); }, 6000);

// ---------- sleep ----------
// Gravel sleeps like stone: legs fold in, body sinks, vent closes, crystals glow slowly.
// He asks his friend to keep watch first; a watched Gravel sleeps well, an unwatched one grumbles.
let lastChat = Date.now();
let asleep = false, asking = null, watched = false, refused = false, away = false, sleepyUntil = 0;
let sleepTimers = [];
const watchYes = $('#watch-yes'), watchNo = $('#watch-no'), dream = $('#dream');
const later = (fn, ms) => { const t = setTimeout(fn, ms); sleepTimers.push(t); return t; };
const every = (fn, ms) => { const t = setInterval(fn, ms); sleepTimers.push(t); return t; };
const stopSleepTimers = () => { sleepTimers.forEach((t) => { clearTimeout(t); clearInterval(t); }); sleepTimers = []; };

function askToSleep(source) {
  if (asleep || asking) return;
  closeChat();
  asking = source;
  pet.classList.add('sleepy');
  showShout('◆ GRAVEL TIRED ◆', 'Gravel tired. Friend watch Gravel sleep, question?', 60000);
  shout.classList.add('asking');
  clearTimeout(shoutTimer);
  shoutTimer = setTimeout(() => answerWatch(null), 60000); // no answer: too tired, sleeps anyway
}
function answerWatch(yes) {
  const source = asking;
  if (!source) return;
  asking = null;
  hideShout();
  if (yes) return fallAsleep(true);
  if (yes === false && source === 'auto') {
    // stays up a bit longer, a little droopy
    sleepyUntil = Date.now() + 20 * 60 * 1000;
    showShout('◆ GRAVEL TIRED ◆', 'Okay. Gravel stay awake little longer. Yawn is human word, question? Gravel do one.', 5000);
    setTimeout(() => pet.classList.remove('sleepy'), 5000);
    return;
  }
  fallAsleep(false, yes === false); // only a real "Not now" makes him grumpy; no answer is fine
}
watchYes.addEventListener('click', (e) => { e.stopPropagation(); answerWatch(true); });
watchNo.addEventListener('click', (e) => { e.stopPropagation(); answerWatch(false); });

function fallAsleep(isWatched, saidNo = false) {
  closeChat();
  asleep = true; watched = isWatched; refused = saidNo; away = false;
  pet.classList.remove('sleepy', 'waking');
  pet.classList.add('asleep');
  api.hold('sleep', true);
  api.sleepState({ asleep: true, watched });
  floatSleepNote();
  every(floatSleepNote, 3200);
  later(function dreamLoop() { showDream(); later(dreamLoop, 45000 + Math.random() * 60000); }, 20000 + Math.random() * 25000);
  if (watched) every(checkWatch, 15000);
}

// Friend keeping watch? If the Mac goes idle, Gravel half-wakes to look; when friend returns, he is glad.
async function checkWatch() {
  if (!asleep || !watched || !api.idleSeconds) return;
  const idle = await api.idleSeconds();
  if (!away && idle >= AWAY_SECONDS) {
    away = true;
    api.sleepState({ asleep: true, watched: false });
    peek();
  } else if (away && idle < 10) {
    away = false;
    api.sleepState({ asleep: true, watched: true });
    pet.classList.add('glad');
    floatNotes(3);
    setTimeout(() => pet.classList.remove('glad'), 2500);
  }
}
function peek() { // lifts one leg, looks around, settles back
  pet.classList.add('peek');
  setTimeout(() => pet.classList.remove('peek'), 2600);
}

function floatSleepNote() {
  const el = document.createElement('span');
  el.className = 'note zz';
  el.textContent = pick(['♭', '♩', '♭', '♪']);
  el.style.left = 52 + Math.random() * 16 + 'px';
  el.style.setProperty('--dx', (8 + Math.random() * 14) + 'px');
  notes.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

// Dreams are little blueprints of things he likes to build.
const DREAMS = {
  gear: '<circle cx="20" cy="15" r="6.5"/><circle cx="20" cy="15" r="2.2"/><path d="M20 5v3M20 22v3M10 15h3M27 15h3M13 8l2 2M25 20l2 2M27 8l-2 2M15 20l-2 2"/>',
  bridge: '<path d="M3 21 Q20 3 37 21"/><path d="M2 21h36M10 21v-7M16 21v-11M20 21v-12M24 21v-11M30 21v-7"/>',
  rocket: '<path d="M20 3 C26 9 26 18 24 23 H16 C14 18 14 9 20 3Z"/><circle cx="20" cy="12" r="2.6"/><path d="M16 18 L11 24 L16 23M24 18 L29 24 L24 23M18 25 l2 3 l2 -3"/>',
  star: '<path d="M20 3 L23.5 11 L32 12 L25.5 17.5 L27.5 26 L20 21.5 L12.5 26 L14.5 17.5 L8 12 L16.5 11 Z"/><path d="M20 9v8M16 14h8"/>',
};
function showDream() {
  if (!asleep) return;
  dream.querySelector('svg').innerHTML = DREAMS[pick(Object.keys(DREAMS))];
  dream.classList.remove('show'); void dream.offsetWidth; dream.classList.add('show');
  pet.classList.add('dreaming'); // one crystal flickers, like a thought
  setTimeout(() => { dream.classList.remove('show'); pet.classList.remove('dreaming'); }, 5500);
}

function wakeUp(how) {
  if (!asleep) return Promise.resolve();
  stopSleepTimers();
  asleep = false;
  dream.classList.remove('show');
  pet.classList.remove('asleep', 'peek', 'dreaming', 'glad');
  pet.classList.add('waking');            // legs unfold one by one, then he shakes off the dust
  api.sleepState({ asleep: false });
  setTimeout(shakeDust, 1100);
  // Friend stepping away is fine; only saying "Not now" earns a grumble.
  const line = refused ? 'Hmm. Nobody watch. Gravel sleep bad bad bad. …But Gravel is up now. What we build, question?'
    : watched ? 'Good sleep! Gravel watched by friend. Ready to work work work.'
    : 'Good nap! Gravel rest while friend busy. Ready to work work work.';
  return new Promise((resolve) => setTimeout(async () => {
    pet.classList.remove('waking');
    api.hold('sleep', false);
    lastChat = Date.now();
    if (how === 'menu') { showShout('◆ GRAVEL AWAKE ◆', line, 7000); resolve(); return; }
    if (bubble.classList.contains('hidden')) openChat();
    await speak(addThinking(), line);
    resolve();
  }, 1700));
}
function shakeDust() {
  for (let i = 0; i < 7; i++) {
    const d = document.createElement('span');
    d.className = 'dust';
    d.style.left = 30 + Math.random() * 60 + 'px';
    d.style.setProperty('--dx', (Math.random() * 30 - 15) + 'px');
    d.style.animationDelay = Math.random() * 0.2 + 's';
    notes.appendChild(d);
    setTimeout(() => d.remove(), 1200);
  }
}

// Gets tired after a long time without chatting (sooner late at night).
setInterval(() => {
  if (asleep || asking || busy || Date.now() < sleepyUntil) return;
  if (!bubble.classList.contains('hidden') || !['idle', 'walk'].includes(moveMode)) return;
  const h = new Date().getHours();
  const mins = (h >= 23 || h < 6) ? SLEEP_AFTER_MINUTES_LATE : SLEEP_AFTER_MINUTES;
  if (Date.now() - lastChat > mins * 60 * 1000) askToSleep('auto');
}, 30 * 1000);

// ---------- is Claude reachable? ----------
let loginOk = true;
async function checkLogin() {
  if (!api.checkLogin) return true;
  const { installed, loggedIn } = await api.checkLogin();
  const was = loginOk;
  loginOk = installed && loggedIn;
  if (!loginOk && was) {
    const how = installed
      ? 'Open Terminal, run `claude`, type `/login` and sign in with your Claude account.'
      : 'Install Claude Code first, then run `claude` and type `/login`.';
    speak(addThinking(), 'Translator not connected, friend. Gravel cannot reach Claude yet.\n\n' + how);
    showShout('◆ TRANSLATOR OFFLINE ◆', 'Gravel cannot reach Claude. Click Gravel for how to fix.', 20000);
  } else if (loginOk && !was) {
    speak(addThinking(), 'Translator connected! Gravel hear you now. Amaze amaze amaze!');
  }
  return loginOk;
}

// ---------- start ----------
speak(addThinking(), 'Hello, friend! Gravel is here. Click Gravel to talk. Drag Gravel anywhere. Is good, question?');
setTimeout(checkLogin, 1500);
setTimeout(encourage, 45 * 1000); // first encouragement after 45 seconds
scheduleEncouragement();
