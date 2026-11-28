/* Cashy Beater 2.0.0 — by DataRonn
   Static, browser-local build. No Firebase or external database is used.
   Existing cb_users / cb_state_* / cb_session keys are intentionally preserved. */
(function () {
  'use strict';

  var CFG = window.CASHY_CONFIG || {};
  var OWNER_NAME = String(CFG.OWNER_USERNAME || 'Jerron').toLowerCase();
  var APP_VERSION = '2.0.0';
  var BOX_CD = 2 * 3600 * 1000;
  var DAILY_TAP_GOAL = 100;
  var MAX_BOARD = 100;
  var HASH_ITERATIONS = 210000;

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function icon(n, c) { return '<svg class="i ' + (c || '') + '"><use href="#i-' + n + '"/></svg>'; }
  function fmt(n) {
    n = Math.floor(Number(n) || 0);
    if (n < 10000) return n.toLocaleString('en-US');
    var u = ['K', 'M', 'B', 'T'], i = -1, v = n;
    while (v >= 1000 && i < 3) { v /= 1000; i++; }
    return v.toFixed(v < 100 ? 2 : 1).replace(/\.?0+$/, '') + u[i];
  }
  function rint(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
  function hue(s) { var h = 0; s = String(s || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function dayStr(off) { var d = new Date(Date.now() + (off || 0) * 864e5); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function midnight() { var d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(); }
  function cd(ms) { var s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h > 0 ? h + 'h ' + pad(m) + 'm' : m + ':' + pad(s % 60); }
  function rndHex(n) {
    if (!window.crypto || !crypto.getRandomValues) throw new Error('This browser cannot create secure account keys. Open the game using HTTPS in Chrome.');
    var a = new Uint8Array(n); crypto.getRandomValues(a);
    return Array.prototype.map.call(a, function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join('');
  }
  function legacyHash(pw, salt) {
    var h = 5381, s = salt + pw;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return 'x' + (h >>> 0).toString(16);
  }
  function hashPw(pw, salt, iterations) {
    if (!window.crypto || !crypto.subtle || !window.TextEncoder) return Promise.reject(new Error('Secure password protection needs HTTPS and a modern browser.'));
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']).then(function (k) {
      return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: iterations || HASH_ITERATIONS, hash: 'SHA-256' }, k, 256);
    }).then(function (bits) {
      return Array.prototype.map.call(new Uint8Array(bits), function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join('');
    });
  }

  function newState() {
    return {
      bal: 0, total: 0, taps: 0, tapLvl: 0, autoLvl: 0, streak: 0, lastDailyDay: '', lastBox: 0,
      day: '', dayTaps: 0, dayClaimed: false, done: {}, wasKing: false, created: Date.now(),
      level: 1, xp: 0,
      upgrades: { tapBoost: 0, idle: 0, multiplier: 0, critical: 0, daily: 0, lucky: 0, streak: 0, saver: 0, combo: 0, jackpot: 0 },
      settings: { sound: true, animations: true, notifications: true }
    };
  }
  function normalizeState(data) {
    var base = newState(), incoming = data || {}, out = Object.assign(base, incoming);
    out.done = Object.assign({}, base.done, incoming.done || {});
    out.upgrades = Object.assign({}, base.upgrades, incoming.upgrades || {});
    out.settings = Object.assign({}, base.settings, incoming.settings || {});
    ['bal', 'total', 'taps', 'tapLvl', 'autoLvl', 'streak', 'lastBox', 'dayTaps', 'level', 'xp'].forEach(function (k) {
      out[k] = Math.max(0, Number(out[k]) || 0);
    });
    out.level = Math.max(1, Math.min(10000, Math.floor(out.level || 1)));
    return out;
  }

  var me = null, S = null, dirty = false, board = [], rank = 0, busy = false;
  var tab = 'earn', lastTapAt = 0, loops = null, lastHtml = {}, authMode = 'login';
  var communityMode = 'chat', dmTarget = '';
  var audioCtx = null;


  function mergeStates(primary, cached) {
    var out = normalizeState(primary), other = normalizeState(cached);
    ['bal', 'total', 'taps', 'tapLvl', 'autoLvl', 'lastBox', 'level'].forEach(function (k) { out[k] = Math.max(Number(out[k]) || 0, Number(other[k]) || 0); });
    if (other.level > primary.level) out.xp = other.xp;
    else if (other.level === primary.level) out.xp = Math.max(out.xp, other.xp);
    out.done = Object.assign({}, out.done, other.done);
    Object.keys(out.upgrades).forEach(function (k) { out.upgrades[k] = Math.max(Number(out.upgrades[k]) || 0, Number(other.upgrades[k]) || 0); });
    if (other.day > out.day) { out.day = other.day; out.dayTaps = other.dayTaps; out.dayClaimed = other.dayClaimed; }
    else if (other.day === out.day) { out.dayTaps = Math.max(out.dayTaps, other.dayTaps); out.dayClaimed = out.dayClaimed || other.dayClaimed; }
    if (other.lastDailyDay > out.lastDailyDay) { out.lastDailyDay = other.lastDailyDay; out.streak = other.streak; }
    else if (other.lastDailyDay === out.lastDailyDay) out.streak = Math.max(out.streak, other.streak);
    out.settings = Object.assign({}, out.settings, other.settings);
    out.created = Math.min(Number(out.created) || Date.now(), Number(other.created) || Date.now());
    return out;
  }

  function lu() { return LS.get('cb_users', {}); }
  function saveUsers(u) { LS.set('cb_users', u); }
  function getRec(key) { return lu()[key] || null; }
  function saveLocal() {
    if (!me || !S) return;
    LS.set('cb_state_' + me.key, S);
    var u = lu(), rec = u[me.key];
    if (rec) {
      rec.data = S;
      rec.displayName = me.displayName || rec.displayName || me.name;
      rec.lastSeen = Date.now();
      u[me.key] = rec; saveUsers(u);
    }
    dirty = false;
  }
  function allLocalBoard() {
    var u = lu();
    return Object.keys(u).map(function (k) {
      var d = u[k].data || {};
      return { k: k, n: u[k].displayName || u[k].n || k, username: u[k].n || k, s: Math.max(0, Number(d.total) || 0), c: Number(u[k].c) || 0, level: Number(d.level) || 1 };
    }).sort(function (a, b) { return b.s - a.s || a.c - b.c || (a.k < b.k ? -1 : 1); });
  }
  function moderation() { return LS.get('cb_moderation', {}); }
  function isBanned(key) {
    var m = moderation()[key];
    if (!m) return null;
    if (m.until && m.until <= Date.now()) { var all = moderation(); delete all[key]; LS.set('cb_moderation', all); return null; }
    return m;
  }
  function failedLogin(key) { return LS.get('cb_loginfail_' + key, { count: 0, until: 0 }); }
  function recordFailedLogin(key) {
    var f = failedLogin(key); f.count++;
    if (f.count >= 5) { f.count = 0; f.until = Date.now() + 30000; }
    LS.set('cb_loginfail_' + key, f);
  }

  function register(name, pw) {
    var key = name.toLowerCase(), u = lu();
    if (u[key]) return Promise.reject(new Error('That username is already registered on this device.'));
    var salt, created = Date.now();
    try { salt = rndHex(16); } catch (e) { return Promise.reject(e); }
    var st = newState(); st.created = created;
    return hashPw(pw, salt, HASH_ITERATIONS).then(function (h) {
      u[key] = { n: name, displayName: name, salt: salt, h: h, pwIterations: HASH_ITERATIONS, c: created, data: st,
        friends: [], friendRequests: [], notifications: [], notificationSettings: { site: true } };
      saveUsers(u);
      return { me: { key: key, name: name, displayName: name, created: created }, state: st };
    });
  }
  function login(name, pw) {
    var key = name.toLowerCase(), f = failedLogin(key);
    if (f.until > Date.now()) return Promise.reject(new Error('Too many attempts. Try again in ' + Math.ceil((f.until - Date.now()) / 1000) + ' seconds.'));
    var rec = getRec(key);
    if (!rec || !rec.h) return Promise.reject(new Error('No account with that name on this device.'));
    var verify = rec.h.charAt(0) === 'x' ? Promise.resolve(legacyHash(pw, rec.salt)) : hashPw(pw, rec.salt, Number(rec.pwIterations) || 60000);
    return verify.then(function (h) {
      if (h !== rec.h) { recordFailedLogin(key); throw new Error('Wrong password.'); }
      LS.del('cb_loginfail_' + key);
      var ban = isBanned(key);
      if (ban) throw new Error('This account is banned. Reason: ' + (ban.reason || 'No reason supplied') + (ban.until ? ' · until ' + new Date(ban.until).toLocaleString() : ' · permanent'));
      var st = normalizeState(rec.data || {}), cached = LS.get('cb_state_' + key, null);
      if (cached) st = mergeStates(st, normalizeState(cached));
      return { me: { key: key, name: rec.n || name, displayName: rec.displayName || rec.n || name, created: rec.c || Date.now() }, state: st };
    });
  }

  /* ---------- UI helpers ---------- */
  function toast(msg, kind) {
    var el = document.createElement('div'); el.className = 'toast ' + (kind || ''); el.textContent = msg;
    var box = $('#toasts'); while (box.children.length > 3) box.removeChild(box.firstChild);
    box.appendChild(el); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 3000);
  }
  function show(id) { $('#auth').classList.toggle('hidden', id !== 'auth'); $('#game').classList.toggle('hidden', id !== 'game'); }
  function setHtml(id, html) { if (lastHtml[id] !== html) { lastHtml[id] = html; $(id).innerHTML = html; } }
  function toggleFS() {
    var d = document, el = d.documentElement, inFS = d.fullscreenElement || d.webkitFullscreenElement;
    try {
      if (inFS) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); }
      else { var rq = el.requestFullscreen || el.webkitRequestFullscreen; if (!rq) { toast('Fullscreen is not supported by this browser.'); return; } var p = rq.call(el); if (p && p.catch) p.catch(function () { toast('Fullscreen was blocked by the browser.'); }); }
    } catch (e) { toast('Fullscreen was blocked by the browser.'); }
  }
  function fsIcon() { var on = document.fullscreenElement || document.webkitFullscreenElement; $$('.fs-btn use').forEach(function (u) { u.setAttribute('href', on ? '#i-minimize' : '#i-maximize'); }); }
  function playSfx(type) {
    if (!S || !S.settings.sound) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      audioCtx = audioCtx || new AC(); if (audioCtx.state === 'suspended') audioCtx.resume();
      var osc = audioCtx.createOscillator(), gain = audioCtx.createGain(), now = audioCtx.currentTime;
      osc.type = 'sine'; osc.frequency.setValueAtTime(type === 'buy' ? 620 : 430, now);
      osc.frequency.exponentialRampToValueAtTime(type === 'buy' ? 880 : 590, now + 0.07);
      gain.gain.setValueAtTime(0.055, now); gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain); gain.connect(audioCtx.destination); osc.start(now); osc.stop(now + 0.1);
    } catch (e) {}
  }
  function notify(key, message) {
    var u = lu(), rec = u[key]; if (!rec) return;
    if (rec.data && rec.data.settings && rec.data.settings.notifications === false) return;
    rec.notifications = Array.isArray(rec.notifications) ? rec.notifications : [];
    rec.notifications.unshift({ text: String(message).slice(0, 180), at: Date.now(), read: false });
    rec.notifications = rec.notifications.slice(0, 40); u[key] = rec; saveUsers(u);
  }
  function add(n, raw) {
    if (!S) return 0;
    n = Math.max(0, Math.floor(Number(n) || 0));
    if (!raw) n = Math.floor(n * gainMultiplier());
    if (!n) return 0;
    S.bal += n; S.total += n; S.xp += n; dirty = true;
    var levelUps = 0;
    while (S.level < 10000 && S.xp >= xpNeeded(S.level)) { S.xp -= xpNeeded(S.level); S.level++; levelUps++; }
    if (levelUps) { toast('Level up! You are now Level ' + S.level, 'king'); notify(me.key, 'You reached Level ' + S.level + '!'); }
    return n;
  }
  function xpNeeded(level) { return Math.floor(500 * Math.pow(Math.max(1, level), 1.12)); }
  function up(k) { return Math.max(0, Number(S && S.upgrades && S.upgrades[k]) || 0); }
  function gainMultiplier() { return (1 + Math.max(0, S.level - 1) * 0.02) * (1 + up('multiplier') * 0.08) * (1 + up('combo') * 0.02); }
  function perTap() { return 1 + S.tapLvl + up('tapBoost'); }
  function perSec() { return S.autoLvl + up('idle'); }
  var SHOP = [
    { id: 'tap', name: 'Tap Power', desc: '+1 base Cashy per tap', base: 40, grow: 1.55, old: true },
    { id: 'auto', name: 'Auto Earner', desc: '+1 base Cashy every second', base: 120, grow: 1.60, old: true },
    { id: 'tapBoost', name: 'Tap Booster', desc: '+1 extra Cashy per tap', base: 250, grow: 1.72 },
    { id: 'idle', name: 'Idle Engine', desc: '+1 extra Cashy per second', base: 500, grow: 1.78 },
    { id: 'multiplier', name: 'Cashy Multiplier', desc: '+8% Cashy from all earnings', base: 900, grow: 1.86 },
    { id: 'critical', name: 'Critical Tap', desc: '+4% chance for a double tap reward', base: 1300, grow: 1.9 },
    { id: 'daily', name: 'Daily Bonus', desc: '+25 Cashy on daily check-in', base: 1700, grow: 1.92 },
    { id: 'lucky', name: 'Lucky Box Plus', desc: '+20 Cashy to Lucky Box rewards', base: 2200, grow: 1.95 },
    { id: 'streak', name: 'Streak Master', desc: '+10 Cashy per streak day', base: 2800, grow: 1.98 },
    { id: 'saver', name: 'Smart Saver', desc: 'Shop prices reduced by 3% (max 30%)', base: 3500, grow: 2.0 },
    { id: 'combo', name: 'Combo Core', desc: '+2% to all Cashy earnings', base: 4400, grow: 2.02 },
    { id: 'jackpot', name: 'Jackpot Spark', desc: '+1.5% chance for a +100 Cashy tap bonus', base: 5600, grow: 2.05 }
  ];
  function levelOf(k) { return k === 'tap' ? S.tapLvl : (k === 'auto' ? S.autoLvl : up(k)); }
  function cost(k) {
    var item = SHOP.filter(function (x) { return x.id === k; })[0]; if (!item) return Infinity;
    var base = Math.round(item.base * Math.pow(item.grow, levelOf(k)));
    return Math.max(1, Math.round(base * (1 - Math.min(0.3, up('saver') * 0.03))));
  }

  /* ---------- gameplay ---------- */
  function rollDay() { var d = dayStr(); if (S.day !== d) { S.day = d; S.dayTaps = 0; S.dayClaimed = false; dirty = true; } }
  function effStreak() { return (S.lastDailyDay === dayStr() || S.lastDailyDay === dayStr(-1)) ? S.streak : 0; }
  function spawn(x, y, g) {
    if (!S.settings.animations) return;
    var zone = $('#tapzone'), r = zone.getBoundingClientRect(), fx = $('#fx');
    if (fx.children.length > 14) fx.removeChild(fx.firstChild);
    var s = document.createElement('span'); s.textContent = '+' + fmt(g);
    s.style.left = (x - r.left + rint(-18, 18)) + 'px'; s.style.top = (y - r.top - 10) + 'px'; fx.appendChild(s);
    setTimeout(function () { if (s.parentNode) s.parentNode.removeChild(s); }, 900);
  }
  function tap(x, y) {
    if (!S) return;
    var now = performance.now(); if (now - lastTapAt < 35) return;
    lastTapAt = now; rollDay();
    var base = perTap();
    if (Math.random() < Math.min(0.65, up('critical') * 0.04)) base *= 2;
    if (Math.random() < Math.min(0.5, up('jackpot') * 0.015)) base += 100;
    S.taps++; S.dayTaps++; var gained = add(base);
    spawn(x, y, gained); playSfx('tap');
    if (navigator.vibrate && S.settings.sound) navigator.vibrate(6);
    hud();
  }
  var ACH = [
    { id: 'tap10', ic: 'hand', title: 'First steps', desc: 'Tap 10 times', goal: 10, reward: 25, val: function () { return S.taps; } },
    { id: 'tap500', ic: 'hand', title: 'Warming up', desc: 'Tap 500 times', goal: 500, reward: 250, val: function () { return S.taps; } },
    { id: 'tap5k', ic: 'zap', title: 'Finger of steel', desc: 'Tap 5,000 times', goal: 5000, reward: 1500, val: function () { return S.taps; } },
    { id: 'earn1k', ic: 'trend', title: 'Pocket money', desc: 'Earn 1,000 Cashy in total', goal: 1000, reward: 200, val: function () { return S.total; } },
    { id: 'earn25k', ic: 'trend', title: 'Big spender', desc: 'Earn 25,000 Cashy in total', goal: 25000, reward: 3000, val: function () { return S.total; } },
    { id: 'upg1', ic: 'up', title: 'Level up', desc: 'Buy your first upgrade', goal: 1, reward: 100, val: function () { return S.tapLvl + S.autoLvl + Object.keys(S.upgrades).reduce(function (a, k) { return a + S.upgrades[k]; }, 0); } },
    { id: 'str7', ic: 'flame', title: 'On fire', desc: 'Reach a 7-day streak', goal: 7, reward: 1000, val: function () { return effStreak(); } },
    { id: 'top10', ic: 'medal', title: 'Top 10', desc: 'Reach the top 10 on this device', goal: 1, reward: 500, val: function () { return rank > 0 && rank <= 10 && board.length >= 2 ? 1 : 0; } },
    { id: 'king', ic: 'crown', title: 'Take the crown', desc: 'Be #1 with 100+ Cashy', goal: 1, reward: 2500, val: function () { return rank === 1 && board.length >= 2 && S.total >= 100 ? 1 : 0; } }
  ];
  function taskList() {
    var now = Date.now(), today = dayStr(), claimed = S.lastDailyDay === today, eff = effStreak();
    var nextStreak = claimed ? eff : (S.lastDailyDay === dayStr(-1) ? S.streak + 1 : 1);
    var dReward = 100 + 50 * (Math.min(nextStreak, 7) - 1) + up('daily') * 25 + up('streak') * nextStreak * 10;
    var daily = [{ id: 'daily', ic: 'gift', title: 'Daily check-in', desc: 'Streak: day ' + (claimed ? eff : nextStreak) + ' · reward improves with upgrades', reward: dReward, st: claimed ? 'wait' : 'ready', until: claimed ? midnight() : 0 }];
    var boxReady = now - S.lastBox >= BOX_CD;
    daily.push({ id: 'box', ic: 'box', title: 'Lucky box', desc: 'Random Cashy · every 2 hours', reward: 0, st: boxReady ? 'ready' : 'wait', until: boxReady ? 0 : S.lastBox + BOX_CD });
    var dt = Math.min(S.dayTaps, DAILY_TAP_GOAL);
    daily.push({ id: 'dtap', ic: 'zap', title: 'Daily tap goal', desc: 'Tap ' + DAILY_TAP_GOAL + ' times today', reward: 200, goal: DAILY_TAP_GOAL, prog: dt, st: S.dayClaimed ? 'wait' : (dt >= DAILY_TAP_GOAL ? 'ready' : 'prog'), until: S.dayClaimed ? midnight() : 0 });
    var ach = ACH.map(function (a) { var v = Math.min(a.val(), a.goal); return { id: a.id, ic: a.ic, title: a.title, desc: a.desc, reward: a.reward, goal: a.goal, prog: v, st: S.done[a.id] ? 'done' : (v >= a.goal ? 'ready' : 'prog') }; });
    return { daily: daily, ach: ach };
  }
  function claim(id) {
    if (!S) return; rollDay(); var now = Date.now(), r = 0;
    if (id === 'daily') {
      var today = dayStr(); if (S.lastDailyDay === today) return;
      S.streak = S.lastDailyDay === dayStr(-1) ? S.streak + 1 : 1; S.lastDailyDay = today;
      r = 100 + 50 * (Math.min(S.streak, 7) - 1) + up('daily') * 25 + up('streak') * S.streak * 10;
    } else if (id === 'box') {
      if (now - S.lastBox < BOX_CD) return;
      var x = Math.random(); r = (x < 0.6 ? rint(25, 75) : (x < 0.9 ? rint(80, 200) : rint(250, 500))) + up('lucky') * 20;
      S.lastBox = now;
    } else if (id === 'dtap') { if (S.dayClaimed || S.dayTaps < DAILY_TAP_GOAL) return; S.dayClaimed = true; r = 200; }
    else {
      var a = ACH.filter(function (q) { return q.id === id; })[0]; if (!a || S.done[id] || a.val() < a.goal) return; S.done[id] = 1; r = a.reward;
    }
    if (r) { var actual = add(r); toast('+' + fmt(actual) + ' Cashy', 'gain'); playSfx('buy'); }
    hud(); renderVisible(true);
  }
  function buy(k) {
    if (!S) return; var c = cost(k);
    if (S.bal < c) { toast('Not enough Cashy', 'warn'); return; }
    S.bal -= c;
    if (k === 'tap') S.tapLvl++; else if (k === 'auto') S.autoLvl++; else S.upgrades[k] = up(k) + 1;
    dirty = true; hud(); renderVisible(true); toast('Upgrade purchased!', 'gain'); playSfx('buy');
  }

  /* ---------- ranks and rendering ---------- */
  function isOwner() { return !!(me && me.key === OWNER_NAME); }
  function titleFor(r) {
    if (isOwner() && r === rank) return 'Jerron · Owner';
    if (r === 1) return 'Highest · Rank #1';
    if (r === 2) return 'Rank #2';
    if (r === 3) return 'Rank #3';
    return 'NineTNine · Rank #' + r;
  }
  function tierHtml() {
    if (isOwner()) return '<span class="tier owner-tier">◆ Jerron Owner</span>';
    if (!rank) return '<span class="tier nine">Unranked</span>';
    if (rank === 1) return '<span class="tier king">' + icon('crown') + 'Highest · #1</span>';
    return '<span class="tier nine">NineTNine Tier <b>#' + rank + '</b></span>';
  }
  function goalHtml() {
    if (!rank || !board.length) return '';
    if (board.length === 1) return icon('crown') + '<span>You are the only local player so far. Invite someone to try the game on this device.</span>';
    if (rank === 1) return icon('crown') + '<span>You are <b>#1 Highest</b> on this device. Lead: <b>' + fmt(S.total - board[1].s) + '</b></span>';
    var t = board[rank - 2]; return icon('flame') + '<span>Earn <b>' + fmt(t.s - S.total + 1) + '</b> more to pass <b>' + esc(t.n) + '</b> (#' + (rank - 1) + ')</span>';
  }
  function hud() {
    if (!S) return;
    $('#bal').textContent = fmt(S.bal); $('#perTap').textContent = fmt(Math.floor(perTap() * gainMultiplier())); $('#perSec').textContent = fmt(Math.floor(perSec() * gainMultiplier()));
    setHtml('#tierChip', tierHtml()); setHtml('#goal', goalHtml());
    var t = taskList(), any = t.daily.concat(t.ach).some(function (x) { return x.st === 'ready'; });
    $('#taskDot').classList.toggle('hidden', !any);
  }
  function taskRow(t) {
    var label = t.st === 'ready' ? (t.reward ? '+' + fmt(t.reward) : 'Open') : t.st === 'wait' ? '<span class="cd" data-until="' + t.until + '">' + cd(t.until - Date.now()) + '</span>' : t.st === 'done' ? icon('check') : fmt(t.prog) + '/' + fmt(t.goal);
    var bar = t.goal && t.goal > 1 && t.st !== 'done' ? '<div class="bar"><i style="width:' + Math.round(100 * t.prog / t.goal) + '%"></i></div>' : '';
    var rw = t.reward && t.st !== 'done' && t.st !== 'ready' ? ' · reward ' + fmt(t.reward) : '';
    return '<div class="task ' + t.st + '"><div class="ti">' + icon(t.ic) + '</div><div class="tb"><b>' + esc(t.title) + '</b><span>' + esc(t.desc) + rw + '</span>' + bar + '</div><button class="claim" data-claim="' + t.id + '"' + (t.st === 'ready' ? '' : ' disabled') + '>' + label + '</button></div>';
  }
  function renderTasks() { var t = taskList(); setHtml('#tasksBox', '<h2>Daily things</h2>' + t.daily.map(taskRow).join('') + '<h2>Achievements</h2>' + t.ach.map(taskRow).join('')); }
  function renderShop() {
    var html = '<h2>Upgrades · 12 available</h2>';
    SHOP.forEach(function (item) {
      var lv = levelOf(item.id), c = cost(item.id), can = S.bal >= c;
      html += '<div class="shopcard"><div class="ti">' + icon(item.id === 'auto' || item.id === 'idle' ? 'zap' : item.id === 'critical' || item.id === 'jackpot' ? 'flame' : item.id === 'saver' ? 'check' : item.id === 'daily' || item.id === 'streak' ? 'gift' : 'up') + '</div>' +
        '<div class="tb"><span class="lvl">LEVEL ' + lv + '</span><b>' + esc(item.name) + '</b><span>' + esc(item.desc) + '</span></div>' +
        '<button class="buy ' + (can ? 'can' : '') + '" data-buy="' + item.id + '">Upgrade<small><svg class="coinsvg"><use href="#i-coin"/></svg>' + fmt(c) + '</small></button></div>';
    });
    html += '<div class="empty">Your Cashy Level boosts all earnings by 2% per level. Shop upgrades are saved with your progress.</div>';
    setHtml('#shopBox', html);
  }
  function row(e, i, isMe) {
    var r = i + 1, king = r === 1, badge = r === 1 ? icon('crown') : (r <= 3 ? icon('medal') : '#' + r);
    return '<div class="row ' + (isMe ? 'me ' : '') + (r <= 3 ? 'r' + r : '') + '"><div class="rk">' + badge + '</div>' +
      '<div class="av" style="--h:' + hue(e.n) + '">' + esc(String(e.n).charAt(0).toUpperCase()) + '</div>' +
      '<div class="nm"><b>' + esc(e.n) + (isMe ? ' (you)' : '') + '</b><span class="tr ' + (king ? 'king' : 'nine') + '">' + esc(isOwner() && isMe ? 'Jerron · Owner' : titleFor(r)) + '</span></div>' +
      '<div class="sc">' + fmt(e.s) + '</div></div>';
  }
  function localCounts() {
    var u = lu(), keys = Object.keys(u), now = Date.now(), online = keys.filter(function (k) { return Number(u[k].lastSeen) > now - 120000; }).length;
    return { total: keys.length, online: online, offline: Math.max(0, keys.length - online) };
  }
  function renderBoard() {
    var counts = localCounts(), html = '<div class="bhead"><h3>Leaderboard</h3><span class="live"><i></i>Device-local</span></div>';
    html += '<div class="stats"><div class="stat"><small>Online here</small><b>' + counts.online + '</b></div><div class="stat"><small>Offline here</small><b>' + counts.offline + '</b></div><div class="stat"><small>Total accounts here</small><b>' + counts.total + '</b></div><div class="stat"><small>Your level</small><b>' + S.level + '</b></div></div>';
    board.slice(0, MAX_BOARD).forEach(function (e, i) { html += row(e, i, e.k === me.key); });
    if (board.length > MAX_BOARD) html += '<div class="gap">• • •</div>';
    if (board.length < 2) html += '<div class="empty">Only accounts saved in this browser appear here. These are not worldwide player counts.</div>';
    setHtml('#boardBox', html);
  }

  /* ---------- community ---------- */
  function friendKeys() { var r = getRec(me.key); return Array.isArray(r && r.friends) ? r.friends : []; }
  function chatStore() { return LS.get('cb_chat_messages', []); }
  function dmKey(a, b) { return 'cb_dm_' + [a, b].sort().join('_'); }
  function friendName(k) { var r = getRec(k); return r ? (r.displayName || r.n || k) : k; }
  function renderCommunity() {
    var tabs = '<div class="subnav"><button data-comm="chat" class="' + (communityMode === 'chat' ? 'on' : '') + '">Global Chat</button><button data-comm="friends" class="' + (communityMode === 'friends' ? 'on' : '') + '">Friends</button><button data-comm="dm" class="' + (communityMode === 'dm' ? 'on' : '') + '">Friend Chat</button><button data-comm="changelog" class="' + (communityMode === 'changelog' ? 'on' : '') + '">Changelog</button></div>';
    var html = '<div class="section-title"><div><h3>Community</h3><p>Social features · browser-local edition</p></div><span class="local-pill">LOCAL</span></div>' +
      '<div class="notice">No backend is connected. Chat, friends, and user counts are stored only in this browser and are not shared with other players online.</div>' + tabs;
    if (communityMode === 'chat') {
      var msgs = chatStore();
      html += '<div class="chat-list" id="globalChatList">' + (msgs.length ? msgs.slice(-60).map(function (m) { return '<div class="chat-msg"><div><b>' + esc(m.displayName || m.name) + '</b><small>' + esc(new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })) + '</small></div><p>' + esc(m.text) + '</p></div>'; }).join('') : '<div class="empty">No messages yet. Start a local conversation.</div>') + '</div>' +
        '<form id="globalChatForm" class="inline-form"><input id="globalChatText" maxlength="180" placeholder="Write a message…" autocomplete="off" required><button class="btn primary" type="submit">Send</button></form>';
    } else if (communityMode === 'friends') {
      var rec = getRec(me.key) || {}, requests = Array.isArray(rec.friendRequests) ? rec.friendRequests : [], fks = friendKeys();
      html += '<form id="addFriendForm" class="inline-form"><input id="friendName" maxlength="30" placeholder="Username or display name" required><button class="btn primary" type="submit">Add friend</button></form>';
      html += '<h2>Friend requests</h2>' + (requests.length ? requests.map(function (k) { return '<div class="friend-row"><div class="av" style="--h:' + hue(k) + '">' + esc(k.charAt(0).toUpperCase()) + '</div><b>' + esc(friendName(k)) + '</b><button class="mini-btn" data-friend-accept="' + esc(k) + '">Accept</button></div>'; }).join('') : '<div class="empty">No pending requests.</div>');
      html += '<h2>Your friends</h2>' + (fks.length ? fks.map(function (k) { return '<div class="friend-row"><div class="av" style="--h:' + hue(k) + '">' + esc(friendName(k).charAt(0).toUpperCase()) + '</div><b>' + esc(friendName(k)) + '</b><button class="mini-btn" data-friend-chat="' + esc(k) + '">Chat</button><button class="mini-btn danger-mini" data-friend-remove="' + esc(k) + '">Remove</button></div>'; }).join('') : '<div class="empty">No friends added yet.</div>');
    } else if (communityMode === 'changelog') {
      html += '<div class="panel-card"><div class="section-title"><div><h3>Changelog · 2.0.0</h3><p>Released by DataRonn</p></div><span class="local-pill">UPDATE</span></div><div class="changelog"><b>Cashy Beater 2.0.0</b><span>Claude Contributor · Jerron Contributor</span><p>• Account security upgrades and password changes</p><p>• Jerron Owner Features Panel</p><p>• 12 shop upgrades and Cashy Level rewards</p><p>• Rank titles and badges, with #1 as Highest</p><p>• Improved UI, faster taps, sound effects, and transitions</p><p>• Local chat, friend requests, and friend chat screens</p><p>• Account editing, in-site notifications, and backup tools</p><p>• Progress compatibility for browser-local 1.0.0 accounts</p></div></div>';
    } else {
      var friends = friendKeys();
      if (!dmTarget || friends.indexOf(dmTarget) < 0) dmTarget = friends[0] || '';
      if (!dmTarget) html += '<div class="empty">Add a friend first to open a private chat.</div>';
      else {
        var dm = LS.get(dmKey(me.key, dmTarget), []);
        html += '<div class="section-title"><div><h3>' + esc(friendName(dmTarget)) + '</h3><p>Private chat · this browser only</p></div></div>' +
          '<div class="chat-list">' + (dm.length ? dm.slice(-60).map(function (m) { return '<div class="chat-msg ' + (m.from === me.key ? 'mine' : '') + '"><div><b>' + esc(m.from === me.key ? 'You' : friendName(m.from)) + '</b><small>' + esc(new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })) + '</small></div><p>' + esc(m.text) + '</p></div>'; }).join('') : '<div class="empty">No messages in this chat.</div>') + '</div>' +
          '<form id="dmForm" class="inline-form"><input id="dmText" maxlength="180" placeholder="Message ' + esc(friendName(dmTarget)) + '…" required><button class="btn primary" type="submit">Send</button></form>';
      }
    }
    setHtml('#communityBox', html);
    var list = $('#globalChatList'); if (list) list.scrollTop = list.scrollHeight;
  }
  function findLocalUser(term) {
    var t = String(term || '').trim().toLowerCase(), u = lu(); if (!t) return '';
    if (u[t]) return t;
    var keys = Object.keys(u);
    for (var i = 0; i < keys.length; i++) if (String(u[keys[i]].displayName || '').toLowerCase() === t || String(u[keys[i]].n || '').toLowerCase() === t) return keys[i];
    return '';
  }
  function sendFriendRequest(term) {
    var target = findLocalUser(term);
    if (!target) { toast('No matching local account found.', 'warn'); return; }
    if (target === me.key) { toast('You cannot add yourself.', 'warn'); return; }
    var u = lu(), rec = u[target]; rec.friendRequests = Array.isArray(rec.friendRequests) ? rec.friendRequests : [];
    if (friendKeys().indexOf(target) >= 0 || rec.friendRequests.indexOf(me.key) >= 0) { toast('Already requested or already friends.', 'warn'); return; }
    rec.friendRequests.push(me.key); u[target] = rec; saveUsers(u); notify(target, me.displayName + ' sent you a friend request.'); toast('Friend request sent.', 'gain');
  }
  function acceptFriend(key) {
    var u = lu(), mine = u[me.key], other = u[key]; if (!other) return;
    mine.friends = Array.isArray(mine.friends) ? mine.friends : []; other.friends = Array.isArray(other.friends) ? other.friends : [];
    if (mine.friends.indexOf(key) < 0) mine.friends.push(key);
    if (other.friends.indexOf(me.key) < 0) other.friends.push(me.key);
    mine.friendRequests = (mine.friendRequests || []).filter(function (x) { return x !== key; });
    u[me.key] = mine; u[key] = other; saveUsers(u); notify(key, me.displayName + ' accepted your friend request.'); toast('Friend added!', 'gain'); renderCommunity();
  }
  function removeFriend(key) {
    var u = lu(), mine = u[me.key], other = u[key]; mine.friends = (mine.friends || []).filter(function (x) { return x !== key; });
    if (other) { other.friends = (other.friends || []).filter(function (x) { return x !== me.key; }); u[key] = other; }
    u[me.key] = mine; saveUsers(u); if (dmTarget === key) dmTarget = ''; renderCommunity(); toast('Friend removed.');
  }

  /* ---------- profile, security, owner panel ---------- */
  function notificationsHtml(rec) {
    var notes = Array.isArray(rec.notifications) ? rec.notifications : [];
    return '<h2>Notifications</h2><div class="notice-list">' + (notes.length ? notes.slice(0, 12).map(function (n) { return '<div class="notice-item"><b>' + esc(n.text) + '</b><small>' + esc(new Date(n.at).toLocaleString()) + '</small></div>'; }).join('') : '<div class="empty">You are all caught up.</div>') + '</div>';
  }
  function ownerPanelHtml() {
    if (!isOwner()) return '';
    return '<div class="panel-card owner-panel"><div class="section-title"><div><h3>Owner Features Panel</h3><p>Jerron owner tools · local accounts only</p></div><span class="local-pill">OWNER</span></div>' +
      '<div class="notice warn-notice">These controls only affect accounts saved in this browser. The name check is not server-secure; do not treat this as protection for a public online game.</div>' +
      '<label>Target username / display name<input id="ownerTarget" maxlength="30" placeholder="Enter player name"></label>' +
      '<label>Ban duration<input id="ownerDuration" type="number" min="1" max="36500" value="7"></label>' +
      '<label>Duration unit<select id="ownerUnit"><option value="days">Days</option><option value="months">Months</option><option value="years">Years</option><option value="permanent">Permanent</option></select></label>' +
      '<label>Ban reason<input id="ownerReason" maxlength="160" placeholder="Reason for this ban"></label>' +
      '<div class="owner-actions"><button class="btn danger" type="button" data-owner="ban">Ban player</button><button class="btn ghost" type="button" data-owner="unban">Unban player</button></div>' +
      '<div class="owner-divider"></div><label>Cashy balance<input id="ownerCash" type="number" min="0" step="1" placeholder="New balance"></label><button class="btn ghost" type="button" data-owner="cash">Change Cashy</button>' +
      '<label>Player level<input id="ownerLevel" type="number" min="1" max="10000" value="1"></label><button class="btn ghost" type="button" data-owner="level">Change Level</button>' +
      '<button class="btn danger" type="button" data-owner="reset">Reset player progress</button>' +
      '<label>Temporary password<input id="ownerPassword" type="password" minlength="8" maxlength="64" placeholder="At least 8 characters"></label><button class="btn ghost" type="button" data-owner="password">Reset player password</button>' +
      '<p class="hint">Reset progress keeps the account login but resets Cashy, level, shop, taps, tasks, and streak.</p></div>';
  }
  function renderMe() {
    var rec = getRec(me.key) || {}, counts = localCounts(), notes = notificationsHtml(rec), owner = ownerPanelHtml();
    var name = me.displayName || me.name;
    var securityHtml = rec.migrationRequired ? '<div class="panel-card"><h2>Finish account migration</h2><div class="notice">Your previous online session and locally cached progress were found. Create a new password for this browser-local account. Your old server password cannot be copied without the old backend.</div><form id="migrationPasswordForm"><label>New password<input id="migrationNewPassword" type="password" minlength="8" maxlength="64" required></label><label>Confirm new password<input id="migrationConfirmPassword" type="password" minlength="8" maxlength="64" required></label><button class="btn primary" type="submit">Secure migrated account</button></form></div>' : '<div class="panel-card"><h2>Account security</h2><form id="passwordForm"><label>Current password<input id="oldPassword" type="password" autocomplete="current-password" required></label><label>New password<input id="newPassword" type="password" minlength="8" maxlength="64" autocomplete="new-password" placeholder="At least 8 characters" required></label><label>Confirm new password<input id="confirmPassword" type="password" minlength="8" maxlength="64" autocomplete="new-password" required></label><button class="btn primary" type="submit">Update password</button></form><p class="hint">Passwords are hashed in this browser. There is no email-based recovery in this offline version. Save a backup and keep your password safe.</p></div>';
    var html = '<div class="me-head"><div class="av" style="--h:' + hue(name) + '">' + esc(name.charAt(0).toUpperCase()) + '</div><h3>' + esc(name) + '</h3><span class="username-muted">@' + esc(me.name) + '</span>' + tierHtml() + (isOwner() ? '<span class="contrib-tag">Jerron Contributor</span>' : '') + '</div>' +
      '<div class="stats"><div class="stat"><small>Rank</small><b>' + (rank ? '#' + rank : '—') + '</b></div><div class="stat"><small>Cashy Level</small><b>' + S.level + '</b></div><div class="stat"><small>Total earned</small><b>' + fmt(S.total) + '</b></div><div class="stat"><small>Balance</small><b>' + fmt(S.bal) + '</b></div><div class="stat"><small>Taps</small><b>' + fmt(S.taps) + '</b></div><div class="stat"><small>Streak</small><b>' + effStreak() + ' days</b></div><div class="stat"><small>Online here</small><b>' + counts.online + '</b></div><div class="stat"><small>Total accounts here</small><b>' + counts.total + '</b></div></div>' +
      '<div class="panel-card"><h2>Account edit</h2><form id="displayNameForm"><label>Display name<input id="displayNameInput" maxlength="20" value="' + esc(name) + '" required></label><button class="btn ghost" type="submit">Save display name</button></form></div>' +
      securityHtml +
      '<div class="panel-card"><h2>Notifications & effects</h2><label class="toggle-row"><span>In-site notifications</span><input type="checkbox" data-setting="notifications" ' + (S.settings.notifications ? 'checked' : '') + '></label><label class="toggle-row"><span>Sound effects</span><input type="checkbox" data-setting="sound" ' + (S.settings.sound ? 'checked' : '') + '></label><label class="toggle-row"><span>Animations</span><input type="checkbox" data-setting="animations" ' + (S.settings.animations ? 'checked' : '') + '></label></div>' +
      '<div class="panel-card"><h2>Backup & restore</h2><div class="btnrow"><button class="btn ghost" data-act="export">Export account backup</button><label class="file-button">Import backup<input id="backupFile" type="file" accept="application/json,.json"></label></div><p class="hint">Export a backup before changing devices or clearing browser data. Import merges records and never removes accounts.</p></div>' +
      '<div class="panel-card"><h2>Updates · 2.0.0</h2><div class="changelog"><b>Cashy Beater 2.0.0</b><span>By DataRonn · Claude Contributor · Jerron Contributor</span><p>New owner tools, 12 upgrades, Cashy Levels, rank titles, account editing, password updates, local chat, friends, notifications, sound, animations, and refreshed UI.</p><p><b>Progress safety:</b> existing browser-local account keys are retained and older saved progress is merged into the new data fields.</p></div></div>' + notes + owner +
      '<div class="btnrow"><button class="btn ghost" data-act="share">' + icon('share') + 'Invite friends</button><button class="btn danger" data-act="logout">' + icon('logout') + 'Log out</button></div>' +
      '<div class="empty">Cashy Beater 2.0.0 · by <b class="gold">DataRonn</b><br>Claude Contributor · Jerron Contributor<br>Local-only build · no Firebase</div>';
    setHtml('#meBox', html);
  }
  function renderVisible(force) {
    if (!me) return;
    if (force) lastHtml = {};
    if (tab === 'tasks') renderTasks(); else if (tab === 'shop') renderShop(); else if (tab === 'board') renderBoard(); else if (tab === 'community') renderCommunity(); else if (tab === 'me') renderMe();
  }
  function setTab(t) {
    tab = t; $$('.tab').forEach(function (el) { el.classList.toggle('on', el.id === 'tab-' + t); });
    $$('.nav button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === t); });
    $('#main').scrollTop = 0; renderVisible();
  }

  /* ---------- local user sync ---------- */
  function computeRank() {
    var l = allLocalBoard();
    var myRec = getRec(me.key) || {}, meName = myRec.displayName || me.displayName || me.name;
    var exists = l.some(function (x) { return x.k === me.key; });
    if (!exists) l.push({ k: me.key, n: meName, s: S.total, c: me.created, level: S.level });
    l.sort(function (a, b) { return b.s - a.s || a.c - b.c || (a.k < b.k ? -1 : 1); });
    board = l; rank = l.findIndex(function (e) { return e.k === me.key; }) + 1;
    if (rank === 1 && !S.wasKing) { S.wasKing = true; dirty = true; if (board.length > 1 && S.total > 0) toast('You are #1 Highest!', 'king'); }
    else if (rank > 1 && S.wasKing) { S.wasKing = false; dirty = true; toast(board[0].n + ' took the #1 spot.', 'warn'); }
  }
  function sync() {
    if (!me || busy) return Promise.resolve(); busy = true;
    saveLocal(); computeRank(); hud();
    if (tab === 'board' || tab === 'me' || tab === 'community') renderVisible();
    busy = false; return Promise.resolve();
  }
  function tick() {
    if (!me) return; rollDay();
    if (perSec() > 0) add(perSec());
    var rec = getRec(me.key); if (rec) { rec.lastSeen = Date.now(); var u = lu(); u[me.key] = rec; saveUsers(u); }
    $('#bal').textContent = fmt(S.bal);
    var expired = false, now = Date.now();
    $$('.cd').forEach(function (el) { var u = Number(el.getAttribute('data-until')); if (u <= now) expired = true; else el.textContent = cd(u - now); });
    if (tab === 'tasks' || tab === 'shop') renderVisible();
    if (expired || tab === 'earn') hud();
    if (dirty) saveLocal();
  }
  function startLoops() { if (loops) return; loops = [setInterval(tick, 1000), setInterval(sync, 5000)]; }
  function stopLoops() { if (loops) loops.forEach(clearInterval); loops = null; }

  /* ---------- session and authentication ---------- */
  function enter(m, st) {
    me = m; S = normalizeState(st); LS.set('cb_session', m); dirty = true; saveLocal();
    lastHtml = {}; board = []; rank = 0; busy = false; rollDay(); show('game'); setTab('earn'); hud(); startLoops(); sync();
    if (!S.settings.animations) document.body.classList.add('reduced-motion'); else document.body.classList.remove('reduced-motion');
  }
  function logout() {
    var activeRec = getRec(me.key);
    if (activeRec && activeRec.migrationRequired) { toast('Secure this migrated account with a new password before logging out.', 'warn'); return; }
    saveLocal(); var u = lu(), rec = u[me.key]; if (rec) { rec.lastSeen = Date.now() - 180000; u[me.key] = rec; saveUsers(u); }
    stopLoops(); LS.del('cb_session'); me = null; S = null; lastHtml = {}; $('#fPass').value = ''; show('auth');
  }
  function setAuthMode(m) {
    authMode = m; $$('[data-auth]').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-auth') === m); });
    $('#authBtn').textContent = m === 'login' ? 'Login' : 'Create account';
    $('#fPass').setAttribute('autocomplete', m === 'login' ? 'current-password' : 'new-password');
    $('#fPass').setAttribute('placeholder', m === 'login' ? 'Your password' : 'At least 8 characters');
    $('#authErr').textContent = '';
  }
  function submitAuth(e) {
    e.preventDefault();
    var name = $('#fUser').value.trim(), pw = $('#fPass').value, err = $('#authErr'), btn = $('#authBtn'); err.textContent = '';
    if (!/^[A-Za-z0-9_]{3,14}$/.test(name)) { err.textContent = 'Username: 3–14 letters, numbers or _.'; return; }
    if (authMode === 'register' && pw.length < 8) { err.textContent = 'Use at least 8 characters for a new password.'; return; }
    if (authMode === 'login' && pw.length < 1) { err.textContent = 'Enter your password.'; return; }
    btn.disabled = true; var old = btn.textContent; btn.textContent = 'Please wait…';
    (authMode === 'login' ? login(name, pw) : register(name, pw)).then(function (r) { enter(r.me, r.state); })
      .catch(function (ex) { err.textContent = (ex && ex.message) || 'Something went wrong.'; })
      .then(function () { btn.disabled = false; btn.textContent = old; });
  }
  function finishSessionMigration(e) {
    e.preventDefault();
    var newPw = $('#migrationNewPassword').value, confirmPw = $('#migrationConfirmPassword').value;
    if (newPw.length < 8) { toast('New password must have at least 8 characters.', 'warn'); return; }
    if (newPw !== confirmPw) { toast('Passwords do not match.', 'warn'); return; }
    var rec = getRec(me.key); if (!rec || !rec.migrationRequired) { toast('This account does not need migration.', 'warn'); return; }
    var salt = rndHex(16);
    hashPw(newPw, salt, HASH_ITERATIONS).then(function (h) {
      var u = lu(); u[me.key].salt = salt; u[me.key].h = h; u[me.key].pwIterations = HASH_ITERATIONS; delete u[me.key].migrationRequired; saveUsers(u);
      $('#migrationPasswordForm').reset(); toast('Local account secured with your new password.', 'gain'); renderMe();
    }).catch(function (err) { toast(err.message || 'Could not secure the account.', 'warn'); });
  }
  function changePassword(e) {
    e.preventDefault(); var oldPw = $('#oldPassword').value, newPw = $('#newPassword').value, confirmPw = $('#confirmPassword').value;
    if (newPw.length < 8) { toast('New password must have at least 8 characters.', 'warn'); return; }
    if (newPw !== confirmPw) { toast('New passwords do not match.', 'warn'); return; }
    var rec = getRec(me.key); if (!rec) { toast('Account record was not found.', 'warn'); return; }
    var verify = rec.h.charAt(0) === 'x' ? Promise.resolve(legacyHash(oldPw, rec.salt)) : hashPw(oldPw, rec.salt, Number(rec.pwIterations) || 60000);
    verify.then(function (h) {
      if (h !== rec.h) throw new Error('Current password is incorrect.');
      var salt = rndHex(16); return hashPw(newPw, salt, HASH_ITERATIONS).then(function (nextHash) {
        var u = lu(); u[me.key].salt = salt; u[me.key].h = nextHash; u[me.key].pwIterations = HASH_ITERATIONS; saveUsers(u);
        $('#passwordForm').reset(); toast('Password updated successfully.', 'gain'); notify(me.key, 'Your account password was changed.');
      });
    }).catch(function (err) { toast(err.message || 'Could not update password.', 'warn'); });
  }
  function saveDisplayName(e) {
    e.preventDefault(); var v = $('#displayNameInput').value.trim();
    if (v.length < 2 || v.length > 20) { toast('Display name must be 2–20 characters.', 'warn'); return; }
    var u = lu(), rec = u[me.key]; rec.displayName = v; u[me.key] = rec; saveUsers(u); me.displayName = v; LS.set('cb_session', me); lastHtml = {}; computeRank(); renderMe(); toast('Display name updated.', 'gain');
  }
  function share() {
    var url = location.href.split('#')[0], text = 'Try Cashy Beater 2.0.0 by DataRonn!';
    if (navigator.share) navigator.share({ title: 'Cashy Beater', text: text, url: url }).catch(function () {});
    else if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { toast('Link copied!', 'gain'); }, function () { toast(url); }); else toast(url);
  }

  /* ---------- owner actions (local-only) ---------- */
  function ownerTarget() {
    if (!isOwner()) { toast('Owner access required.', 'warn'); return null; }
    var term = $('#ownerTarget') && $('#ownerTarget').value;
    var key = findLocalUser(term);
    if (!key) { toast('Target account not found on this device.', 'warn'); return null; }
    if (key === OWNER_NAME) { toast('Owner account cannot be modified here.', 'warn'); return null; }
    return key;
  }
  function ownerAction(action) {
    if (!isOwner()) return;
    var key = ownerTarget(); if (!key) return;
    var u = lu(), rec = u[key];
    if (action === 'ban') {
      var reason = ($('#ownerReason').value || 'No reason supplied').trim().slice(0, 160), unit = $('#ownerUnit').value;
      var amount = Math.max(1, Math.min(36500, Number($('#ownerDuration').value) || 1)), until = 0;
      if (unit === 'days') until = Date.now() + amount * 864e5;
      else if (unit === 'months') until = Date.now() + amount * 30 * 864e5;
      else if (unit === 'years') until = Date.now() + amount * 365 * 864e5;
      var all = moderation(); all[key] = { until: until, reason: reason, by: me.name, at: Date.now() }; LS.set('cb_moderation', all);
      notify(key, 'Your account was banned. Reason: ' + reason); toast('Player banned on this device.', 'warn');
    } else if (action === 'unban') {
      var bans = moderation(); if (!bans[key]) { toast('This player is not banned.'); return; } delete bans[key]; LS.set('cb_moderation', bans); notify(key, 'Your local account ban was removed.'); toast('Player unbanned.', 'gain');
    } else if (action === 'cash') {
      var amountCash = Number($('#ownerCash').value); if (!Number.isFinite(amountCash) || amountCash < 0 || amountCash > 1e15) { toast('Enter a valid Cashy amount.', 'warn'); return; }
      rec.data = normalizeState(rec.data); rec.data.bal = Math.floor(amountCash); u[key] = rec; saveUsers(u); LS.set('cb_state_' + key, rec.data); notify(key, 'Your Cashy balance was changed by the owner.'); toast('Cashy balance updated.', 'gain');
    } else if (action === 'level') {
      var level = Math.floor(Number($('#ownerLevel').value)); if (!Number.isFinite(level) || level < 1 || level > 10000) { toast('Level must be from 1 to 10000.', 'warn'); return; }
      rec.data = normalizeState(rec.data); rec.data.level = level; rec.data.xp = 0; u[key] = rec; saveUsers(u); LS.set('cb_state_' + key, rec.data); notify(key, 'Your Cashy Level was changed to ' + level + '.'); toast('Player level updated.', 'gain');
    } else if (action === 'reset') {
      var created = rec.c || Date.now(), fresh = newState(); fresh.created = created; rec.data = fresh; rec.friends = []; rec.friendRequests = []; u[key] = rec; saveUsers(u); LS.set('cb_state_' + key, fresh); notify(key, 'Your game progress was reset by the owner. Your login account remains.'); toast('Player progress reset. Login was kept.', 'gain');
    } else if (action === 'password') {
      var newPw = $('#ownerPassword').value; if (newPw.length < 8) { toast('Temporary password needs at least 8 characters.', 'warn'); return; }
      var salt = rndHex(16); hashPw(newPw, salt, HASH_ITERATIONS).then(function (h) {
        var uu = lu(); uu[key].salt = salt; uu[key].h = h; uu[key].pwIterations = HASH_ITERATIONS; saveUsers(uu); $('#ownerPassword').value = ''; notify(key, 'Your password was reset by the owner. Ask the owner for the temporary password.'); toast('Temporary password set.', 'gain');
      }).catch(function (err) { toast(err.message, 'warn'); }); return;
    }
    renderMe();
  }

  /* ---------- backup tools ---------- */
  function exportBackup() {
    saveLocal();
    var payload = { app: 'Cashy Beater', version: APP_VERSION, exportedAt: new Date().toISOString(), users: lu(), chat: chatStore(), moderation: moderation() };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = 'cashy-beater-backup-' + dayStr() + '.json'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000); toast('Backup exported.', 'gain');
  }
  function importBackup(file) {
    if (!file) return; var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(reader.result); if (!data || !data.users || typeof data.users !== 'object') throw new Error('This backup does not contain account data.');
        var current = lu(), incoming = data.users;
        Object.keys(incoming).forEach(function (k) {
          if (!current[k]) current[k] = incoming[k];
          else {
            var a = normalizeState(current[k].data), b = normalizeState(incoming[k] && incoming[k].data);
            if (b.total > a.total || b.bal > a.bal) current[k].data = b;
            if (!current[k].friends) current[k].friends = incoming[k].friends || [];
            if (!current[k].friendRequests) current[k].friendRequests = incoming[k].friendRequests || [];
          }
        });
        saveUsers(current);
        if (Array.isArray(data.chat)) { var old = chatStore(), seen = {}; old.concat(data.chat).forEach(function (m) { seen[String(m.at) + '|' + m.name + '|' + m.text] = m; }); LS.set('cb_chat_messages', Object.keys(seen).map(function (k) { return seen[k]; }).sort(function (a, b) { return a.at - b.at; }).slice(-100)); }
        if (data.moderation && typeof data.moderation === 'object') { var bans = moderation(); Object.keys(data.moderation).forEach(function (k) { if (!bans[k]) bans[k] = data.moderation[k]; }); LS.set('cb_moderation', bans); }
        toast('Backup merged. Existing accounts were not deleted.', 'gain'); if (me) { computeRank(); renderVisible(true); }
      } catch (err) { toast(err.message || 'Could not import backup.', 'warn'); }
      $('#backupFile').value = '';
    };
    reader.onerror = function () { toast('Could not read that backup file.', 'warn'); };
    reader.readAsText(file);
  }

  /* ---------- event handlers ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-act],[data-tab],[data-claim],[data-buy],[data-auth],[data-comm],[data-owner],[data-friend-accept],[data-friend-chat],[data-friend-remove]');
    if (!t) return;
    if (t.hasAttribute('data-auth')) setAuthMode(t.getAttribute('data-auth'));
    else if (t.hasAttribute('data-tab')) setTab(t.getAttribute('data-tab'));
    else if (t.hasAttribute('data-claim')) claim(t.getAttribute('data-claim'));
    else if (t.hasAttribute('data-buy')) buy(t.getAttribute('data-buy'));
    else if (t.hasAttribute('data-comm')) { communityMode = t.getAttribute('data-comm'); renderCommunity(); }
    else if (t.hasAttribute('data-owner')) ownerAction(t.getAttribute('data-owner'));
    else if (t.hasAttribute('data-friend-accept')) acceptFriend(t.getAttribute('data-friend-accept'));
    else if (t.hasAttribute('data-friend-chat')) { dmTarget = t.getAttribute('data-friend-chat'); communityMode = 'dm'; renderCommunity(); }
    else if (t.hasAttribute('data-friend-remove')) removeFriend(t.getAttribute('data-friend-remove'));
    else {
      var a = t.getAttribute('data-act');
      if (a === 'fs') toggleFS(); else if (a === 'logout') logout(); else if (a === 'share') share(); else if (a === 'export') exportBackup();
    }
  });
  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t.matches('[data-setting]')) {
      var k = t.getAttribute('data-setting'); S.settings[k] = !!t.checked; dirty = true; saveLocal();
      document.body.classList.toggle('reduced-motion', !S.settings.animations); toast('Setting saved.');
    } else if (t.id === 'backupFile') importBackup(t.files && t.files[0]);
  });
  document.addEventListener('submit', function (e) {
    if (e.target.id === 'authForm') submitAuth(e);
    else if (e.target.id === 'passwordForm') changePassword(e);
    else if (e.target.id === 'migrationPasswordForm') finishSessionMigration(e);
    else if (e.target.id === 'displayNameForm') saveDisplayName(e);
    else if (e.target.id === 'globalChatForm') {
      e.preventDefault(); var field = $('#globalChatText'), message = field.value.trim(); if (!message) return;
      var msgs = chatStore(); msgs.push({ name: me.name, displayName: me.displayName || me.name, text: message.slice(0, 180), at: Date.now() }); LS.set('cb_chat_messages', msgs.slice(-100)); field.value = ''; renderCommunity();
    } else if (e.target.id === 'addFriendForm') { e.preventDefault(); sendFriendRequest($('#friendName').value); $('#friendName').value = ''; renderCommunity(); }
    else if (e.target.id === 'dmForm') {
      e.preventDefault(); if (!dmTarget) return; var txt = $('#dmText').value.trim(); if (!txt) return;
      var key = dmKey(me.key, dmTarget), messages = LS.get(key, []); messages.push({ from: me.key, text: txt.slice(0, 180), at: Date.now() }); LS.set(key, messages.slice(-100)); renderCommunity();
    }
  });
  document.addEventListener('fullscreenchange', fsIcon); document.addEventListener('webkitfullscreenchange', fsIcon);
  document.addEventListener('contextmenu', function (e) { if (e.target.closest && e.target.closest('#game')) e.preventDefault(); });
  window.addEventListener('pagehide', saveLocal);
  document.addEventListener('visibilitychange', function () { if (!document.hidden && me) sync(); });
  var coin = $('#coinBtn');
  coin.addEventListener('pointerdown', function (e) { e.preventDefault(); coin.classList.add('press'); tap(e.clientX, e.clientY); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { coin.addEventListener(n, function () { coin.classList.remove('press'); }); });
  coin.addEventListener('keydown', function (e) { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); var r = coin.getBoundingClientRect(); tap(r.left + r.width / 2, r.top + r.height / 2); } });

  /* ---------- boot ---------- */
  $('#modeNote').textContent = '2.0.0 · Local accounts on this device. No Firebase. Export a backup before changing devices or clearing browser data.';
  var ses = LS.get('cb_session', null);
  if (ses && ses.key) {
    var rec = getRec(ses.key), st = LS.get('cb_state_' + ses.key, null);
    if (!st && rec) st = rec.data;
    if (!rec && st) {
      rec = { n: ses.name || ses.key, displayName: ses.displayName || ses.name || ses.key, c: ses.created || Date.now(), salt: '', h: '', data: st,
        friends: [], friendRequests: [], notifications: [], notificationSettings: { site: true }, migrationRequired: true };
      var migratedUsers = lu(); migratedUsers[ses.key] = rec; saveUsers(migratedUsers);
    }
    if (rec && st) {
      var ban = isBanned(ses.key);
      if (ban) { LS.del('cb_session'); $('#authErr').textContent = 'This local account is banned. Reason: ' + (ban.reason || 'No reason supplied'); show('auth'); }
      else enter({ key: ses.key, name: rec.n || ses.name, displayName: rec.displayName || ses.displayName || rec.n || ses.name, created: rec.c || ses.created }, st);
    } else {
      LS.del('cb_session'); show('auth');
      if (ses.key) $('#modeNote').textContent = 'This account has no local progress backup. A static no-Firebase build cannot download old server accounts automatically. Keep the old backend/repository until you have exported or migrated those records.';
    }
  } else show('auth');
})();
