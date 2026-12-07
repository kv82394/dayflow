/* DayFlow — habits, learning & todos. All data lives in localStorage on this device. */
(() => {
  'use strict';

  const KEY = 'dayflow.v1';
  const COLORS = ['#0f766e', '#d97706', '#2563eb', '#db2777', '#7c3aed', '#16a34a', '#dc2626', '#0891b2'];

  // ---------- date helpers ----------
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = () => fmt(new Date());
  const parse = (s) => new Date(s + 'T00:00:00');
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return fmt(d); };
  const uid = () => Math.random().toString(36).slice(2, 9);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const mins = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ' ' + (m % 60) + 'm' : ''}` : `${m}m`);
  const pad = (n) => String(n).padStart(2, '0');
  const toMin = (t) => { if (!t) return null; const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  // Bedtime as minutes from the start of its day. A clock time earlier than that day's
  // wake-up (or before noon if wake-up isn't logged) means it was after midnight.
  const bedAbs = (d) => {
    const L = S.log[d] || {}, b = toMin(L.bed), w = toMin(L.wake);
    if (b == null) return null;
    return (w != null ? b <= w : b < 720) ? b + 1440 : b;
  };
  const clock = (m) => { m = ((Math.round(m) % 1440) + 1440) % 1440; const h = Math.floor(m / 60); return `${h % 12 || 12}:${pad(m % 60)} ${h < 12 ? 'AM' : 'PM'}`; };
  const HCOLORS = ['#0f766e', '#2563eb', '#d97706', '#7c3aed', '#db2777', '#16a34a', '#0891b2', '#dc2626'];

  // ---------- default data ----------
  const topics = (arr) => arr.map((t) => ({ id: uid(), t, done: false }));
  const defaults = () => ({
    habits: [
      { id: 'yoga', name: 'Yoga', emoji: '🧘' },
      { id: 'exercise', name: 'Exercise', emoji: '💪' },
      { id: 'running', name: 'Running', emoji: '🏃' },
      { id: 'meditation', name: 'Meditation', emoji: '🕉️' },
      { id: 'pranayam', name: 'Pranayam', emoji: '🌬️' },
    ],
    tracks: [
      { id: 'java', name: 'Java', emoji: '☕', goal: 45, color: COLORS[1],
        topics: topics(['OOP & SOLID', 'Collections framework', 'Generics', 'Exceptions', 'Streams & Lambdas', 'Concurrency & CompletableFuture', 'JVM, memory & GC', 'Java 17–21 features']) },
      { id: 'spring', name: 'Spring Boot', emoji: '🌱', goal: 45, color: COLORS[5],
        topics: topics(['Spring Core & DI', 'Auto-configuration & starters', 'REST controllers', 'Spring Data JPA', 'Validation & exception handling', 'Spring Security & JWT', 'Testing (JUnit, Mockito)', 'Actuator & observability', 'Microservices with Spring Cloud']) },
      { id: 'sysdesign', name: 'System Design', emoji: '🏗️', goal: 30, color: COLORS[2],
        topics: topics(['Scalability basics', 'Load balancing', 'Caching strategies', 'Replication & sharding', 'CAP & consistency', 'Message queues & Kafka', 'Design: URL shortener', 'Design: Rate limiter', 'Design: News feed', 'Design: Chat system']) },
      { id: 'dsa', name: 'DSA', emoji: '🧩', goal: 60, color: COLORS[3],
        topics: topics(['Arrays & strings', 'Hashing', 'Two pointers & sliding window', 'Binary search', 'Linked lists', 'Stacks & queues', 'Trees & BST', 'Heaps', 'Graphs (BFS/DFS)', 'Dynamic programming', 'Backtracking']) },
      { id: 'dotnet', name: '.NET', emoji: '🟣', goal: 30, color: COLORS[4],
        topics: topics(['C# fundamentals', 'LINQ', 'async / await & Tasks', 'DI in ASP.NET Core', 'Middleware pipeline', 'Web API & minimal APIs', 'EF Core', 'Memory, GC & Span<T>', 'Auth & Identity']) },
    ],
    todos: [],
    log: {}, // { 'YYYY-MM-DD': { h: {habitId: 1}, hm: {habitId: minutes}, m: {trackId: minutes}, wake: 'HH:MM', bed: 'HH:MM' } }
  });

  // ---------- state ----------
  let S;
  try { S = JSON.parse(localStorage.getItem(KEY)) || defaults(); } catch { S = defaults(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
  const ui = { tab: 'today', date: today(), filter: 'active', open: {} };
  try { Object.assign(ui, { tab: localStorage.getItem('dayflow.tab') || 'today' }); } catch {}

  const day = (d) => (S.log[d] ||= { h: {}, m: {} });
  const peek = (d) => S.log[d] || { h: {}, m: {} };

  // ---------- derived ----------
  function habitStreak(id) {
    let d = today(), n = 0;
    if (!peek(d).h[id]) d = addDays(d, -1);
    while (peek(d).h[id]) { n++; d = addDays(d, -1); }
    return n;
  }
  function bestStreak(id) {
    const days = Object.keys(S.log).filter((d) => S.log[d].h?.[id]).sort();
    let best = 0, cur = 0, prev = null;
    for (const d of days) { cur = prev && addDays(prev, 1) === d ? cur + 1 : 1; best = Math.max(best, cur); prev = d; }
    return best;
  }
  function trackStreak(id) {
    let d = today(), n = 0;
    if (!(peek(d).m[id] > 0)) d = addDays(d, -1);
    while (peek(d).m[id] > 0) { n++; d = addDays(d, -1); }
    return n;
  }
  // Sleep for day d = bedtime logged on d-1 → wake-up logged on d.
  function sleepFor(d) {
    const w = toMin(peek(d).wake), b = bedAbs(addDays(d, -1));
    if (w == null || b == null) return null;
    const s = w + 1440 - b;
    return s > 0 && s < 20 * 60 ? s : null;
  }
  // Awake time on day d = wake-up → bedtime (or → now, for today before bedtime is logged).
  function awakeSpan(d) {
    const L = peek(d), w = toMin(L.wake);
    if (w == null) return null;
    let e = bedAbs(d);
    if (e == null) {
      if (d !== today()) return null;
      const n = new Date(); e = n.getHours() * 60 + n.getMinutes();
    }
    return e > w ? e - w : null;
  }
  function dayBreakdown(d) {
    const L = peek(d);
    const routine = S.habits.map((h) => ({ label: `${h.emoji} ${h.name}`, min: L.hm?.[h.id] || 0, c: 'var(--c-routine)' })).filter((x) => x.min);
    const learning = S.tracks.map((t) => ({ label: `${t.emoji} ${t.name}`, min: L.m[t.id] || 0, c: 'var(--c-learn)' })).filter((x) => x.min);
    const r = routine.reduce((a, x) => a + x.min, 0), l = learning.reduce((a, x) => a + x.min, 0);
    const scr = L.screen || 0;
    const screen = scr ? [{ label: '📱 Screen time', min: scr, c: 'var(--c-screen)' }] : [];
    const sleep = sleepFor(d), awake = awakeSpan(d);
    return {
      items: [...routine, ...learning, ...screen].sort((a, b) => b.min - a.min), r, l, scr, sleep, awake,
      other: awake != null ? Math.max(0, awake - r - l - scr) : null,
    };
  }
  const trackTotal = (id) => Object.values(S.log).reduce((a, l) => a + (l.m?.[id] || 0), 0);
  const trackRange = (id, from, n) => { let s = 0; for (let i = 0; i < n; i++) s += peek(addDays(from, -i)).m[id] || 0; return s; };

  // ---------- render helpers ----------
  const $ = (s) => document.querySelector(s);
  function dateLabel(d) {
    const t = today();
    if (d === t) return 'Today';
    if (d === addDays(t, -1)) return 'Yesterday';
    if (d === addDays(t, 1)) return 'Tomorrow';
    return parse(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  }
  function todoRow(t) {
    const tr = S.tracks.find((x) => x.id === t.track);
    const over = !t.done && t.due && t.due < today();
    return `<div class="todo ${t.done ? 'done' : ''}">
      <button class="check ${t.done ? 'on' : ''}" data-act="todo-toggle" data-id="${t.id}" aria-label="Toggle">${t.done ? '✓' : ''}</button>
      <span class="txt">${esc(t.text)}</span>
      ${t.prio === 'high' ? '<span class="tag hi">!</span>' : ''}
      ${tr ? `<span class="tag">${tr.emoji} ${esc(tr.name)}</span>` : ''}
      ${t.due ? `<span class="tag ${over ? 'over' : ''}">${over ? 'overdue · ' : ''}${esc(dateLabel(t.due))}</span>` : ''}
      <button class="del" data-act="todo-del" data-id="${t.id}" aria-label="Delete">×</button>
    </div>`;
  }
  const trackOptions = (sel = '') => `<option value="">No tag</option>` + S.tracks.map((t) => `<option value="${t.id}" ${sel === t.id ? 'selected' : ''}>${t.emoji} ${esc(t.name)}</option>`).join('');

  function sleepMetaHtml(d) {
    const L = peek(d), sl = sleepFor(d), aw = awakeSpan(d);
    const parts = [];
    parts.push(sl != null ? `😴 Slept <b>${mins(sl)}</b>` : `😴 Sleep shows once you log the previous night's bedtime and this morning's wake-up`);
    if (aw != null) parts.push(`☀️ Awake <b>${mins(aw)}</b>${!L.bed && d === today() ? ' so far' : ''}`);
    return parts.join(' · ');
  }
  function breakdownHtml(d) {
    const B = dayBreakdown(d);
    const segs = [['😴 Sleep', B.sleep || 0, 'var(--c-sleep)'], ['🧘 Routine', B.r, 'var(--c-routine)'], ['📚 Learning', B.l, 'var(--c-learn)'], ['📱 Screen', B.scr, 'var(--c-screen)'], ['⏳ Untracked', B.other || 0, 'var(--c-other)']]
      .filter((s) => s[1] > 0);
    if (!segs.length) return '<div class="empty">Log your wake-up time, screen time, and tap ⏱ on a habit to see where your day goes.</div>';
    const maxItem = Math.max(1, ...B.items.map((x) => x.min));
    const hint = B.awake == null ? 'Add your wake-up time to see your untracked hours too.'
      : !peek(d).bed && d === today() ? 'Awake time counts up to now until you log bedtime.' : '';
    return `<div class="daybar">${segs.map((s) => `<i style="flex:${s[1]};background:${s[2]}" title="${s[0]}: ${mins(s[1])}"></i>`).join('')}</div>
      <div class="legend daylegend">${segs.map((s) => `<span><i style="background:${s[2]}"></i>${s[0]} <b>${mins(s[1])}</b></span>`).join('')}</div>
      ${B.items.length ? `<div class="breakdown">${B.items.map((x) => `<div class="bd-row">
        <span class="bd-lbl">${esc(x.label)}</span>
        <span class="bd-bar"><i style="width:${(x.min / maxItem) * 100}%;background:${x.c}"></i></span>
        <b>${mins(x.min)}</b></div>`).join('')}</div>` : ''}
      ${hint ? `<div class="hint">${hint}</div>` : ''}`;
  }
  function refreshTimeBits() {
    const m = $('#sleepMeta'), b = $('#dayBreak');
    if (m) m.innerHTML = sleepMetaHtml(ui.date);
    if (b) b.innerHTML = breakdownHtml(ui.date);
  }

  // "45", "2h", "2h 30m", "2:30", "1.5h" → minutes
  function parseDur(s) {
    s = String(s || '').trim().toLowerCase();
    if (!s) return 0;
    let m = s.match(/^(\d+):(\d{1,2})$/);
    if (m) return +m[1] * 60 + +m[2];
    m = s.match(/^(?:(\d+(?:\.\d+)?)\s*h(?:rs?|ours?)?)?\s*(?:(\d+)\s*m(?:ins?|inutes?)?)?$/);
    if (m && (m[1] || m[2])) return Math.round((+m[1] || 0) * 60 + (+m[2] || 0));
    const n = Number(s);
    return Number.isFinite(n) ? Math.round(n) : NaN;
  }

  const SCREEN = '__screen';
  function openSheet(id) {
    const isScreen = id === SCREEN;
    const h = isScreen ? { emoji: '📱' } : S.habits.find((x) => x.id === id);
    if (!h) return;
    const cur = (isScreen ? peek(ui.date).screen : peek(ui.date).hm?.[id]) || '';
    const presets = isScreen ? [15, 30, 60, 90, 120, 180, 240, 300] : [5, 10, 15, 20, 30, 45, 60, 90];
    const el = $('#sheet');
    el.innerHTML = `<form class="sheet card" data-form="habit-time" data-id="${id}">
      <div class="sheet-title">${h.emoji} ${isScreen ? 'How much screen time?' : `How long did you do ${esc(h.name)}?`}</div>
      <div class="sub">${esc(dateLabel(ui.date))}${cur ? ` · logged ${mins(cur)}` : ''}${isScreen ? ' · check your phone\'s Screen Time / Digital Wellbeing' : ''}</div>
      <div class="chips">${presets.map((n) => `<button type="button" class="chip ${cur == n ? 'on' : ''}" data-act="sheet-chip" data-id="${id}" data-n="${n}">${mins(n)}</button>`).join('')}</div>
      <div class="sheet-row">
        <input type="text" id="sheetMin" name="min" inputmode="text" autocomplete="off" placeholder="Or type e.g. 45 or 2h 30m" value="${cur ? mins(cur) : ''}" />
        <button class="btn primary">Save</button>
      </div>
      <div class="sheet-row">
        ${cur ? `<button type="button" class="btn danger" data-act="sheet-clear" data-id="${id}">Clear time</button>` : ''}
        <span style="flex:1"></span>
        <button type="button" class="btn" data-act="sheet-close">Cancel</button>
      </div>
    </form>`;
    el.hidden = false;
  }
  const closeSheet = () => { const el = $('#sheet'); el.hidden = true; el.innerHTML = ''; };
  function setHabitTime(id, n) {
    const L = day(ui.date);
    if (id === SCREEN) {
      if (n > 0) L.screen = n; else delete L.screen;
      closeSheet(); commit();
      if (n > 0) toast(`Screen time: ${mins(n)} logged`);
      return;
    }
    L.hm ||= {};
    if (n > 0) { L.hm[id] = n; L.h[id] = 1; } else delete L.hm[id];
    closeSheet(); commit();
    const h = S.habits.find((x) => x.id === id);
    if (n > 0 && h) toast(`${h.name}: ${mins(n)} logged`);
  }

  // ---------- views ----------
  function renderToday() {
    const d = ui.date, L = peek(d);
    const done = S.habits.filter((h) => L.h[h.id]).length;
    const total = S.habits.length;
    const learnMin = S.tracks.reduce((a, t) => a + (L.m[t.id] || 0), 0);
    const goalMin = S.tracks.reduce((a, t) => a + (t.goal || 0), 0);
    const pct = total ? Math.round((done / total) * 100) : 0;
    const routineMin = S.habits.reduce((a, h) => a + (L.hm?.[h.id] || 0), 0);
    const isToday = d === today();
    const timeField = (k, icon, label) => `<div class="tf">
        <span class="tf-lbl">${icon} ${label}</span>
        <span class="tf-row">
          <input type="time" value="${L[k] || ''}" data-change="${k}" aria-label="${label}" />
          ${isToday ? `<button class="pill" data-act="stamp" data-k="${k}">Now</button>` : ''}
        </span>
      </div>`;
    const dueTodos = S.todos.filter((t) => !t.done && (t.due === d || (d === today() && t.due && t.due < d) || (!t.due && d === today())))
      .sort((a, b) => (b.prio === 'high') - (a.prio === 'high'));

    $('#view-today').innerHTML = `
      <div class="card summary">
        <div class="ring" style="--p:${pct}"><b>${pct}%</b></div>
        <div class="meta">
          <strong>${done === total && total ? 'All habits done 🎉' : `${done} of ${total} habits done`}</strong>
          ${routineMin ? `<span>🧘 ${mins(routineMin)} on routine</span>` : ''}
          <span>📚 ${mins(learnMin)} learning${goalMin ? ` of ${mins(goalMin)} goal` : ''}</span>
          <span>✅ ${dueTodos.length} open todo${dueTodos.length === 1 ? '' : 's'}</span>
        </div>
      </div>

      <h2>Sleep, wake & screen</h2>
      <div class="card time-card">
        ${timeField('wake', '☀️', 'Woke up')}
        ${timeField('bed', '🌙', 'Went to bed')}
        <div class="tf tf-screen">
          <span class="tf-lbl">📱 Screen time</span>
          <span class="tf-row"><button class="screen-btn ${L.screen ? 'on' : ''}" data-act="screen-time">${L.screen ? `📱 ${mins(L.screen)} · edit` : '+ Add screen time'}</button></span>
        </div>
        <div class="tf-meta" id="sleepMeta">${sleepMetaHtml(d)}</div>
      </div>

      <h2>Daily routine <span class="h-note">tap ⏱ to log time</span></h2>
      <div class="habits">
        ${S.habits.map((h) => {
          const m = L.hm?.[h.id] || 0;
          return `<div class="habit ${L.h[h.id] ? 'done' : ''}">
            <button class="habit-main" data-act="habit" data-id="${h.id}">
              <span class="emo">${h.emoji}</span>
              <span class="nm">${esc(h.name)}</span>
            </button>
            <div class="habit-foot">
              <span class="st">🔥 ${habitStreak(h.id)}d streak</span>
              <button class="habit-time ${m ? 'on' : ''}" data-act="habit-time" data-id="${h.id}" aria-label="Log time for ${esc(h.name)}">⏱ ${m ? mins(m) : 'time'}</button>
            </div>
          </div>`;
        }).join('') || '<div class="empty">No habits yet — add some in Stats → Manage.</div>'}
      </div>

      <h2>Learning <button class="link" data-act="tab" data-tab="learn">Topics ›</button></h2>
      <div class="card list">
        ${S.tracks.map((t) => {
          const m = L.m[t.id] || 0, p = t.goal ? Math.min(100, (m / t.goal) * 100) : 0;
          return `<div class="row">
            <div class="grow">
              <div class="title">${t.emoji} ${esc(t.name)}</div>
              <div class="sub">${mins(m)}${t.goal ? ` / ${mins(t.goal)}` : ''} · 🔥 ${trackStreak(t.id)}d</div>
              <div class="bar ${p >= 100 ? 'full' : ''}"><i style="width:${p}%"></i></div>
            </div>
            <div class="pill-btns">
              <button class="pill" data-act="learn-add" data-id="${t.id}" data-n="-15" aria-label="Remove 15 minutes">−</button>
              <button class="pill" data-act="learn-add" data-id="${t.id}" data-n="15">+15</button>
              <button class="pill primary" data-act="learn-add" data-id="${t.id}" data-n="30">+30</button>
            </div>
          </div>`;
        }).join('') || '<div class="empty">No learning tracks yet.</div>'}
      </div>

      <h2>Where your time went</h2>
      <div class="card pad" id="dayBreak">${breakdownHtml(d)}</div>

      <h2>Todos ${d === today() ? '· today & overdue' : '· due ' + esc(dateLabel(d))}<button class="link" data-act="tab" data-tab="todos">All ›</button></h2>
      <div class="card">
        <form class="addform" data-form="quick-todo">
          <input type="text" name="text" placeholder="Add a todo for ${esc(dateLabel(d).toLowerCase())}…" autocomplete="off" required />
          <button class="btn primary">Add</button>
        </form>
        <div class="list" style="border-top:1px solid var(--border)">
          ${dueTodos.map(todoRow).join('') || '<div class="empty">Nothing pending. Nice.</div>'}
        </div>
      </div>`;
  }

  function renderLearn() {
    const t0 = today();
    $('#view-learn').innerHTML = `
      <h2>Learning tracks</h2>
      ${S.tracks.map((t) => {
        const doneN = t.topics.filter((x) => x.done).length, p = t.topics.length ? Math.round((doneN / t.topics.length) * 100) : 0;
        const open = ui.open[t.id];
        return `<div class="card track ${open ? 'open' : ''}">
          <button class="track-head" data-act="track-open" data-id="${t.id}">
            <span class="emo">${t.emoji}</span>
            <span class="grow" style="flex:1;min-width:0">
              <span class="title" style="font-weight:700">${esc(t.name)}</span>
              <span class="sub" style="display:block;font-size:12px;color:var(--muted)">${doneN}/${t.topics.length} topics · ${p}% · ${mins(trackTotal(t.id))} total</span>
              <span class="bar ${p === 100 ? 'full' : ''}" style="display:block"><i style="width:${p}%"></i></span>
            </span>
            <span class="chev">›</span>
          </button>
          <div class="track-body">
            <div class="kpis">
              <div class="kpi"><b>${mins(peek(t0).m[t.id] || 0)}</b><span>today</span></div>
              <div class="kpi"><b>${mins(trackRange(t.id, t0, 7))}</b><span>7 days</span></div>
              <div class="kpi"><b>${(trackTotal(t.id) / 60).toFixed(1)}h</b><span>all time</span></div>
              <div class="kpi"><b>🔥${trackStreak(t.id)}</b><span>streak</span></div>
            </div>
            ${t.topics.map((x) => `<div class="topic ${x.done ? 'done' : ''}">
              <button class="check ${x.done ? 'on' : ''}" data-act="topic-toggle" data-id="${t.id}" data-x="${x.id}" aria-label="Toggle topic">${x.done ? '✓' : ''}</button>
              <span class="txt">${esc(x.t)}</span>
              <button class="del" data-act="topic-del" data-id="${t.id}" data-x="${x.id}" aria-label="Delete topic">×</button>
            </div>`).join('')}
            <form class="track-foot" data-form="topic" data-id="${t.id}">
              <input type="text" name="t" placeholder="Add a topic…" autocomplete="off" required />
              <button class="btn">Add</button>
            </form>
            <div class="track-foot">
              <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--muted)">Daily goal
                <input type="number" min="0" step="5" value="${t.goal || 0}" data-change="goal" data-id="${t.id}" style="width:80px" /> min</label>
              <span style="flex:1"></span>
              <button class="btn danger" data-act="track-del" data-id="${t.id}">Delete track</button>
            </div>
          </div>
        </div>`;
      }).join('')}

      <h2>New track</h2>
      <form class="card addform" data-form="track">
        <input type="text" name="emoji" placeholder="📘" maxlength="4" style="width:60px;flex:none;text-align:center" />
        <input type="text" name="name" placeholder="e.g. Kubernetes, React, Azure…" required autocomplete="off" />
        <button class="btn primary">Add track</button>
      </form>`;
  }

  function renderTodos() {
    const f = ui.filter, t0 = today();
    let list = S.todos.slice();
    if (f === 'active') list = list.filter((t) => !t.done);
    else if (f === 'done') list = list.filter((t) => t.done);
    else if (f === 'today') list = list.filter((t) => !t.done && t.due && t.due <= t0);
    else if (f.startsWith('track:')) list = list.filter((t) => t.track === f.slice(6));
    list.sort((a, b) => a.done - b.done || (b.prio === 'high') - (a.prio === 'high') || (a.due || '9999').localeCompare(b.due || '9999') || b.created - a.created);
    const openN = S.todos.filter((t) => !t.done).length;

    $('#view-todos').innerHTML = `
      <h2>Add todo</h2>
      <form class="card addform" data-form="todo">
        <input type="text" name="text" placeholder="What needs doing?" required autocomplete="off" />
        <input type="date" name="due" value="${ui.date}" aria-label="Due date" />
        <select name="track" aria-label="Tag">${trackOptions()}</select>
        <select name="prio" aria-label="Priority"><option value="normal">Normal</option><option value="high">High !</option></select>
        <button class="btn primary">Add</button>
      </form>

      <div class="chips">
        ${[['active', `Open (${openN})`], ['today', 'Due / overdue'], ['done', 'Done'], ['all', 'All']]
          .map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-act="filter" data-f="${k}">${l}</button>`).join('')}
        ${S.tracks.map((t) => `<button class="chip ${f === 'track:' + t.id ? 'on' : ''}" data-act="filter" data-f="track:${t.id}">${t.emoji} ${esc(t.name)}</button>`).join('')}
      </div>

      <div class="card list">${list.map(todoRow).join('') || '<div class="empty">No todos here.</div>'}</div>
      ${S.todos.some((t) => t.done) ? `<div class="btn-row" style="padding-left:0"><button class="btn" data-act="clear-done">Clear completed</button></div>` : ''}`;
  }

  function renderStats() {
    const t0 = today(), N = 28;
    const days = Array.from({ length: N }, (_, i) => addDays(t0, i - N + 1));
    const totalHabitDays = days.reduce((a, d) => a + S.habits.filter((h) => peek(d).h[h.id]).length, 0);
    const consistency = S.habits.length ? Math.round((totalHabitDays / (S.habits.length * N)) * 100) : 0;
    const week = Array.from({ length: 7 }, (_, i) => addDays(t0, i - 6));
    const avg = (arr) => (arr.length ? arr.reduce((a, x) => a + x, 0) / arr.length : null);
    const avgSleep = avg(week.map(sleepFor).filter((x) => x != null));
    const avgWake = avg(week.map((d) => toMin(peek(d).wake)).filter((x) => x != null));
    const avgBed = avg(week.map(bedAbs).filter((x) => x != null));
    const avgScreen = avg(week.map((d) => peek(d).screen).filter((x) => x > 0));
    const routineWeek = week.reduce((a, d) => a + S.habits.reduce((b, h) => b + (peek(d).hm?.[h.id] || 0), 0), 0);

    // Stacked 7-day bar chart. segs(d) → [{min, color, name}]
    const stackChart = (segs, floor, sub) => {
      const data = week.map(segs), tot = data.map((s) => s.reduce((a, x) => a + x.min, 0));
      const max = Math.max(floor, ...tot);
      return `<div class="chart">${week.map((d, i) => `<div class="col">
          <span class="v">${tot[i] ? mins(tot[i]) : ''}</span>
          <div class="stack" style="height:${(tot[i] / max) * 100}%">${data[i].filter((x) => x.min).map((x) => `<i style="height:${(x.min / tot[i]) * 100}%;background:${x.color}" title="${esc(x.name)}: ${mins(x.min)}"></i>`).join('')}</div>
        </div>`).join('')}</div>
        <div class="chart-x">${week.map((d) => `<span>${parse(d).toLocaleDateString(undefined, { weekday: 'short' })}${sub ? `<small>${sub(d) || '·'}</small>` : ''}</span>`).join('')}</div>`;
    };
    const allLearn = S.tracks.reduce((a, t) => a + trackTotal(t.id), 0);
    const best = Math.max(0, ...S.habits.map((h) => habitStreak(h.id)));

    const heat = (fn, lvl) => `<div class="heat">${days.map((d) => `<i class="${lvl(fn(d))}" title="${d}"></i>`).join('')}</div>`;

    $('#view-stats').innerHTML = `
      <div class="big-stats">
        <div class="card"><b>${consistency}%</b><span>habit consistency · 28d</span></div>
        <div class="card"><b>🔥 ${best}</b><span>best current streak</span></div>
        <div class="card"><b>${(allLearn / 60).toFixed(1)}h</b><span>total learning</span></div>
        <div class="card"><b>${avgSleep != null ? mins(Math.round(avgSleep)) : '—'}</b><span>😴 avg sleep · 7d</span></div>
        <div class="card"><b>${avgWake != null ? clock(avgWake) : '—'}</b><span>☀️ avg wake-up</span></div>
        <div class="card"><b>${avgBed != null ? clock(avgBed) : '—'}</b><span>🌙 avg bedtime</span></div>
      </div>

      <h2>Your days · last 7 days <span class="h-note">${avgScreen != null ? `📱 avg ${mins(Math.round(avgScreen))}/day` : 'log 📱 screen time on Today'}</span></h2>
      <div class="card">
        ${stackChart((d) => {
          const B = dayBreakdown(d);
          return [
            { min: B.sleep || 0, color: 'var(--c-sleep)', name: 'Sleep' },
            { min: B.r, color: 'var(--c-routine)', name: 'Routine' },
            { min: B.l, color: 'var(--c-learn)', name: 'Learning' },
            { min: B.scr, color: 'var(--c-screen)', name: 'Screen' },
            { min: B.other || 0, color: 'var(--c-other)', name: 'Untracked' },
          ];
        }, 960, (d) => { const s = peek(d).screen; return s ? '📱' + mins(s).replace(' ', '') : ''; })}
        <div class="legend">${[['Sleep', 'sleep'], ['Routine', 'routine'], ['Learning', 'learn'], ['Screen', 'screen'], ['Untracked', 'other']]
          .map(([n, c]) => `<span><i style="background:var(--c-${c})"></i>${n}</span>`).join('')}</div>
      </div>

      <h2>Sleep · last 7 days <span class="h-note">wake-up below</span></h2>
      <div class="card">
        ${stackChart((d) => [{ min: sleepFor(d) || 0, color: 'var(--c-sleep)', name: 'Sleep' }], 480, (d) => { const w = toMin(peek(d).wake); return w == null ? '' : clock(w).replace(' ', '').toLowerCase(); })}
      </div>

      <h2>Routine time · last 7 days <span class="h-note">${mins(routineWeek)} total</span></h2>
      <div class="card">
        ${stackChart((d) => S.habits.map((h, i) => ({ min: peek(d).hm?.[h.id] || 0, color: HCOLORS[i % HCOLORS.length], name: h.name })), 60)}
        <div class="legend">${S.habits.map((h, i) => `<span><i style="background:${HCOLORS[i % HCOLORS.length]}"></i>${esc(h.name)}</span>`).join('')}</div>
      </div>

      <h2>Habits · last 4 weeks</h2>
      <div class="card heat-wrap">
        ${S.habits.map((h) => `<div class="heat-row">
          <span class="lbl">${h.emoji} ${esc(h.name)}</span>
          ${heat((d) => peek(d).h[h.id] ? 1 : 0, (v) => (v ? 'l3' : ''))}
          <span class="sk" title="current streak · best streak">🔥${habitStreak(h.id)} · best ${bestStreak(h.id)}</span>
        </div>`).join('') || '<div class="empty">No habits.</div>'}
      </div>

      <h2>Learning · last 7 days</h2>
      <div class="card">
        ${stackChart((d) => S.tracks.map((t) => ({ min: peek(d).m[t.id] || 0, color: t.color, name: t.name })), 60)}
        <div class="legend">${S.tracks.map((t) => `<span><i style="background:${t.color}"></i>${esc(t.name)}</span>`).join('')}</div>
      </div>

      <h2>Learning · last 4 weeks</h2>
      <div class="card heat-wrap">
        ${S.tracks.map((t) => `<div class="heat-row">
          <span class="lbl">${t.emoji} ${esc(t.name)}</span>
          ${heat((d) => peek(d).m[t.id] || 0, (m) => (!m ? '' : m < (t.goal || 30) / 2 ? 'l1' : m < (t.goal || 30) ? 'l2' : 'l3'))}
          <span class="sk">🔥${trackStreak(t.id)}</span>
        </div>`).join('')}
      </div>

      <h2>Manage habits</h2>
      <div class="card manage">
        ${S.habits.map((h) => `<div class="row">
          <input type="text" value="${esc(h.emoji)}" maxlength="4" style="width:56px;flex:none;text-align:center" data-change="habit-emoji" data-id="${h.id}" aria-label="Emoji" />
          <input type="text" value="${esc(h.name)}" data-change="habit-name" data-id="${h.id}" aria-label="Habit name" />
          <button class="del" data-act="habit-del" data-id="${h.id}" aria-label="Delete habit">×</button>
        </div>`).join('')}
        <form class="addform" data-form="habit" style="border-top:1px solid var(--border)">
          <input type="text" name="emoji" placeholder="✨" maxlength="4" style="width:56px;flex:none;text-align:center" />
          <input type="text" name="name" placeholder="New habit, e.g. Read 20 pages" required autocomplete="off" />
          <button class="btn primary">Add</button>
        </form>
      </div>

      <h2>Your data</h2>
      <div class="card">
        <div class="pad" style="color:var(--muted);font-size:13px">Everything is stored only on this device. Export a backup to move it to another phone or browser.</div>
        <div class="btn-row" style="padding-top:0">
          <button class="btn" data-act="export">⬇ Export backup</button>
          <button class="btn" data-act="import">⬆ Import backup</button>
          <button class="btn danger" data-act="reset">Reset all</button>
        </div>
      </div>`;
  }

  function render() {
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + ui.tab));
    document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === ui.tab));
    $('#dateLabel').textContent = dateLabel(ui.date);
    $('#datenav').classList.toggle('hidden', ui.tab !== 'today');
    ({ today: renderToday, learn: renderLearn, todos: renderTodos, stats: renderStats })[ui.tab]();
  }

  let toastT;
  function toast(msg) {
    const el = $('#toast'); el.textContent = msg; el.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 1800);
  }
  const commit = () => { save(); render(); };

  // ---------- events ----------
  document.addEventListener('click', (e) => {
    const tabBtn = e.target.closest('.tabbar button');
    if (tabBtn) { ui.tab = tabBtn.dataset.tab; try { localStorage.setItem('dayflow.tab', ui.tab); } catch {} render(); window.scrollTo(0, 0); return; }
    if (e.target.id === 'sheet') { closeSheet(); return; }
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const { act, id } = el.dataset;
    const track = S.tracks.find((t) => t.id === id);
    switch (act) {
      case 'prev-day': ui.date = addDays(ui.date, -1); render(); break;
      case 'next-day': ui.date = addDays(ui.date, 1); render(); break;
      case 'go-today': ui.date = today(); render(); break;
      case 'tab': ui.tab = el.dataset.tab; render(); window.scrollTo(0, 0); break;
      case 'habit': {
        const L = day(ui.date);
        if (L.h[id]) { delete L.h[id]; if (L.hm) delete L.hm[id]; } else { L.h[id] = 1; if (navigator.vibrate) navigator.vibrate(10); }
        const all = S.habits.every((h) => L.h[h.id]);
        commit(); if (all && L.h[id]) toast('All habits done for the day 🎉');
        break;
      }
      case 'habit-time': openSheet(id); break;
      case 'screen-time': openSheet(SCREEN); break;
      case 'install': install(); break;
      case 'sheet-chip': setHabitTime(id, Number(el.dataset.n)); break;
      case 'sheet-clear': setHabitTime(id, 0); break;
      case 'sheet-close': closeSheet(); break;
      case 'stamp': {
        const n = new Date(), k = el.dataset.k;
        // Tapping "Went to bed" just after midnight belongs to the previous day's night.
        const d = k === 'bed' && n.getHours() < 5 ? addDays(today(), -1) : ui.date;
        day(d)[k] = `${pad(n.getHours())}:${pad(n.getMinutes())}`;
        commit(); toast(`${k === 'wake' ? 'Wake-up' : 'Bedtime'} set to ${clock(n.getHours() * 60 + n.getMinutes())}`);
        break;
      }
      case 'learn-add': {
        const L = day(ui.date);
        L.m[id] = Math.max(0, (L.m[id] || 0) + Number(el.dataset.n));
        if (!L.m[id]) delete L.m[id];
        commit();
        if (track?.goal && L.m[id] >= track.goal && L.m[id] - Number(el.dataset.n) < track.goal) toast(`${track.name} goal reached 🎯`);
        break;
      }
      case 'todo-toggle': { const t = S.todos.find((x) => x.id === id); if (t) { t.done = !t.done; t.doneAt = t.done ? Date.now() : null; commit(); } break; }
      case 'todo-del': S.todos = S.todos.filter((x) => x.id !== id); commit(); break;
      case 'clear-done': S.todos = S.todos.filter((x) => !x.done); commit(); toast('Cleared'); break;
      case 'filter': ui.filter = el.dataset.f; render(); break;
      case 'track-open': ui.open[id] = !ui.open[id]; render(); break;
      case 'topic-toggle': { const x = track?.topics.find((y) => y.id === el.dataset.x); if (x) { x.done = !x.done; commit(); if (x.done) toast('Topic completed ✓'); } break; }
      case 'topic-del': if (track) { track.topics = track.topics.filter((y) => y.id !== el.dataset.x); commit(); } break;
      case 'track-del': if (track && confirm(`Delete "${track.name}" and its topics? Logged minutes stay in history.`)) { S.tracks = S.tracks.filter((t) => t.id !== id); commit(); } break;
      case 'habit-del': { const h = S.habits.find((x) => x.id === id); if (h && confirm(`Remove habit "${h.name}"?`)) { S.habits = S.habits.filter((x) => x.id !== id); commit(); } break; }
      case 'export': {
        const blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `dayflow-backup-${today()}.json`; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        break;
      }
      case 'import': $('#importFile').click(); break;
      case 'reset': if (confirm('Erase all habits, learning logs and todos on this device?')) { S = defaults(); commit(); toast('Reset done'); } break;
    }
  });

  document.addEventListener('submit', (e) => {
    const f = e.target.closest('form[data-form]');
    if (!f) return;
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f));
    if (f.dataset.form === 'habit-time') {
      const n = parseDur(v.min);
      if (Number.isNaN(n) || n > 1440) { toast('Try something like 45, 2h or 2h 30m'); return; }
      setHabitTime(f.dataset.id, Math.max(0, n));
      return;
    }
    switch (f.dataset.form) {
      case 'quick-todo': if (v.text.trim()) S.todos.push({ id: uid(), text: v.text.trim(), due: ui.date, done: false, created: Date.now() }); break;
      case 'todo': if (v.text.trim()) S.todos.push({ id: uid(), text: v.text.trim(), due: v.due || null, track: v.track || null, prio: v.prio, done: false, created: Date.now() }); break;
      case 'topic': { const t = S.tracks.find((x) => x.id === f.dataset.id); if (t && v.t.trim()) t.topics.push({ id: uid(), t: v.t.trim(), done: false }); break; }
      case 'track': if (v.name.trim()) { const id = uid(); S.tracks.push({ id, name: v.name.trim(), emoji: v.emoji.trim() || '📘', goal: 30, color: COLORS[S.tracks.length % COLORS.length], topics: [] }); ui.open[id] = true; } break;
      case 'habit': if (v.name.trim()) S.habits.push({ id: uid(), name: v.name.trim(), emoji: v.emoji.trim() || '✨' }); break;
    }
    commit();
    const again = document.querySelector(`form[data-form="${f.dataset.form}"]${f.dataset.id ? `[data-id="${f.dataset.id}"]` : ''} input[type=text]:not([name=emoji])`);
    again?.focus();
  });

  document.addEventListener('change', (e) => {
    const el = e.target.closest('[data-change]');
    if (!el) return;
    const { change, id } = el.dataset;
    if (change === 'wake' || change === 'bed') {
      // Save without a full re-render so the time picker keeps focus while editing.
      const L = day(ui.date);
      if (el.value) L[change] = el.value; else delete L[change];
      save(); refreshTimeBits();
      return;
    }
    if (change === 'goal') { const t = S.tracks.find((x) => x.id === id); if (t) t.goal = Math.max(0, Number(el.value) || 0); }
    if (change === 'habit-name') { const h = S.habits.find((x) => x.id === id); if (h && el.value.trim()) h.name = el.value.trim(); }
    if (change === 'habit-emoji') { const h = S.habits.find((x) => x.id === id); if (h && el.value.trim()) h.emoji = el.value.trim(); }
    commit(); toast('Saved');
  });

  $('#importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.habits) || !Array.isArray(data.tracks) || !Array.isArray(data.todos) || typeof data.log !== 'object') throw new Error('bad');
      S = data; commit(); toast('Backup imported');
    } catch { toast('That file is not a DayFlow backup'); }
    e.target.value = '';
  });

  // ---------- install ----------
  // Chrome/Edge/Android fire beforeinstallprompt; iPhone Safari never does, so there we show a how-to instead.
  let installEvt = null;
  const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function refreshInstallUI() {
    $('#installBtn').hidden = isStandalone() || !(installEvt || isIos());
  }
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; refreshInstallUI(); });
  window.addEventListener('appinstalled', () => { installEvt = null; refreshInstallUI(); toast('DayFlow installed 🎉'); });
  window.addEventListener('pageshow', refreshInstallUI);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshInstallUI(); });

  async function install() {
    if (installEvt) {
      const evt = installEvt;
      installEvt = null; // the prompt can only be shown once
      evt.prompt();
      const { outcome } = await evt.userChoice.catch(() => ({ outcome: 'dismissed' }));
      refreshInstallUI();
      if (outcome !== 'accepted') toast('You can install later from the browser menu');
      return;
    }
    const el = $('#sheet');
    el.innerHTML = `<div class="sheet card">
      <div class="sheet-title">📲 Add DayFlow to your Home Screen</div>
      <ol class="steps">
        <li>Tap the <b>Share</b> button <span class="share-ico" aria-hidden="true">⬆︎</span> in Safari's toolbar.</li>
        <li>Scroll down and tap <b>Add to Home Screen</b>.</li>
        <li>Tap <b>Add</b>. DayFlow opens full-screen from its icon and works offline.</li>
      </ol>
      <div class="sub">On iPhone this works from Safari (and from other browsers on iOS 16.4+). Your data stays on this phone.</div>
      <div class="sheet-row"><span style="flex:1"></span><button type="button" class="btn primary" data-act="sheet-close">Got it</button></div>
    </div>`;
    el.hidden = false;
  }

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet(); });

  // Roll over to the new day if the app stays open past midnight
  let lastDay = today();
  setInterval(() => { const t = today(); if (t !== lastDay) { if (ui.date === lastDay) ui.date = t; lastDay = t; render(); } }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && today() !== lastDay) { if (ui.date === lastDay) ui.date = today(); lastDay = today(); render(); } });

  save();
  render();
  refreshInstallUI();

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
