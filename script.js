/* مدير المهام. الأقسام: 1) المنطق (لا يلمس الصفحة)  2) التخزين  3) الواجهة */

/* ============ 1) المنطق ============ */
const POINTS = 10;
const BONUS = 5;
const DAY = 24 * 60 * 60 * 1000;

/** المخرجات: معرّف نصي فريد */
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

/** المدخلات: اسم. المخرجات: مشروع جديد بالحالات الثلاث */
function createProject(name) {
  return {
    id: uid(), name, tasks: [],
    statuses: [
      { id: uid(), key: 'todo', name: '', color: '#8b93a7', isDone: false },
      { id: uid(), key: 'doing', name: '', color: '#f59e0b', isDone: false },
      { id: uid(), key: 'done', name: '', color: '#16a34a', isDone: true },
    ],
  };
}

/** المدخلات: مشروع، عنوان، موعد. المخرجات: مهمة جديدة في أول حالة غير منجزة */
function createTask(project, title, deadline = '') {
  const first = project.statuses.find((s) => !s.isDone);
  return { id: uid(), title, statusId: first.id, deadline, subtasks: [], deps: [], gate: 'and', awarded: false, priority: 'medium', notes: '', completedAt: 0 };
}

/** المخرجات: حالة الإتمام في المشروع */
function doneStatus(project) { return project.statuses.find((s) => s.isDone); }

/** المخرجات: هل المهمة أو الفرع منجز */
function isDone(project, item) { return item.statusId === doneStatus(project).id; }

/** المخرجات: المهام التي تعتمد عليها المهمة (الموجودة فقط) */
function getDeps(project, task) {
  return task.deps.map((id) => project.tasks.find((t) => t.id === id)).filter(Boolean);
}

/** المخرجات: true إن لم تتحقق بوابة المهمة (and: كلها، or: واحدة) */
function isLocked(project, task) {
  const deps = getDeps(project, task);
  if (!deps.length) return false;
  const done = (t) => isDone(project, t);
  return task.gate === 'or' ? !deps.some(done) : !deps.every(done);
}

/** المخرجات: true إن كان ربط taskId بالمهمة depId يصنع حلقة */
function createsCycle(project, taskId, depId) {
  const seen = new Set();
  const stack = [depId];
  while (stack.length) {
    const id = stack.pop();
    if (id === taskId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    const task = project.tasks.find((t) => t.id === id);
    if (task) stack.push(...task.deps);
  }
  return false;
}

/** المخرجات: مفتاح نص المنع، أو '' إن كان تغيير حالة المهمة مسموحاً */
function whyBlocked(project, task, statusId) {
  if (isLocked(project, task)) return 'blockLocked';
  if (statusId === doneStatus(project).id && task.subtasks.some((s) => !isDone(project, s))) {
    return 'blockSubs';
  }
  return '';
}

/** الأثر: يزامن المهام الكبيرة مع فروعها حتى يستقر المشروع */
function syncParents(project) {
  const done = doneStatus(project).id;
  const open = project.statuses.filter((s) => !s.isDone);
  const reopenTo = (open[1] || open[0]).id;
  let changed = true;
  while (changed) {
    changed = false;
    for (const task of project.tasks) {
      if (!task.subtasks.length) continue;
      const all = task.subtasks.every((s) => isDone(project, s));
      if (all && task.statusId !== done && !isLocked(project, task)) { task.statusId = done; changed = true; }
      if (!all && task.statusId === done) { task.statusId = reopenTo; changed = true; }
    }
  }
}

/** الأثر: يمنح نقاط كل مهمة منجزة مرة واحدة. المخرجات: المهام المكافأة الآن ونقاطها */
function awardPoints(state, project, now) {
  const awarded = [];
  for (const task of project.tasks) {
    if (task.awarded || !isDone(project, task)) continue;
    const onTime = task.deadline && now <= new Date(task.deadline).getTime();
    const points = POINTS + (onTime ? BONUS : 0);
    task.awarded = true;
    state.points += points;
    awarded.push({ id: task.id, points });
  }
  return awarded;
}

/** المخرجات: 'late' أو 'soon' (أقل من يوم) أو '' */
function deadlineState(project, task, now) {
  if (!task.deadline || isDone(project, task)) return '';
  const left = new Date(task.deadline).getTime() - now;
  if (left < 0) return 'late';
  return left <= DAY ? 'soon' : '';
}

/** الأثر: يسجل وقت إتمام كل مهمة، ويمسحه إن أعيد فتحها */
function stampDone(project, now) {
  for (const task of project.tasks) {
    if (!isDone(project, task)) task.completedAt = 0;
    else if (!task.completedAt) task.completedAt = now;
  }
}

/** المخرجات: عدد المهام المنجزة في كل يوم من آخر 7 أيام (الأخير هو اليوم) */
function lastWeek(projects, now) {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  const dayStart = (ms) => new Date(ms).setHours(0, 0, 0, 0);
  for (const task of projects.flatMap((p) => p.tasks)) {
    if (!task.completedAt) continue;
    const ago = Math.round((dayStart(now) - dayStart(task.completedAt)) / DAY);
    if (ago >= 0 && ago < 7) counts[6 - ago] += 1;
  }
  return counts;
}

/** المخرجات: المهام المطابقة للبحث والأولوية، مرتبة بالأولوية ثم الموعد */
function filterTasks(tasks, query, priority) {
  const rank = { high: 0, medium: 1, low: 2 };
  const q = query.trim().toLowerCase();
  return tasks
    .filter((t) => (!q || `${t.title} ${t.notes}`.toLowerCase().includes(q)) && (!priority || t.priority === priority))
    .sort((a, b) => rank[a.priority] - rank[b.priority] || (a.deadline || '9').localeCompare(b.deadline || '9'));
}

/** المخرجات: نسخة صالحة من البيانات مع الحقول الناقصة (للبيانات القديمة والمستعادة)، أو null */
function normalizeState(data) {
  try {
    const old = { 'لم أبدأ': 'todo', 'جارٍ': 'doing', 'تمت': 'done' };
    const text = (v) => (typeof v === 'string' ? v : '');
    const projects = data.projects.map((p) => {
      const statuses = p.statuses.map((s) => (old[s.name] && !s.key ? { ...s, key: old[s.name], name: '' } : { ...s, name: text(s.name) }));
      if (statuses.filter((s) => s.isDone).length !== 1 || !statuses.some((s) => !s.isDone)) throw new Error('statuses');
      const has = (id) => statuses.some((s) => s.id === id);
      const fallback = statuses.find((s) => !s.isDone).id;
      const fix = (i) => ({ ...i, title: text(i.title), statusId: has(i.statusId) ? i.statusId : fallback });
      const tasks = p.tasks.map((t) => ({
        ...fix(t), deadline: text(t.deadline), notes: text(t.notes), deps: [...(t.deps || [])], subtasks: (t.subtasks || []).map(fix),
        gate: t.gate === 'or' ? 'or' : 'and', priority: ['high', 'low'].includes(t.priority) ? t.priority : 'medium', completedAt: Number(t.completedAt) || 0,
      }));
      return { ...p, name: text(p.name), statuses, tasks };
    });
    return {
      projects, activeId: data.activeId || null, points: Number(data.points) || 0, spent: Number(data.spent) || 0,
      rewards: (data.rewards || []).map((r) => ({ id: r.id, name: text(r.name), cost: Math.max(1, Number(r.cost) || 1) })),
      lang: text(data.lang), theme: ['light', 'dark'].includes(data.theme) ? data.theme : 'auto',
    };
  } catch (e) { return null; }
}

/** المخرجات: نسبة المهام المنجزة 0-100 */
function progress(project) {
  if (!project.tasks.length) return 0;
  return Math.round(100 * project.tasks.filter((t) => isDone(project, t)).length / project.tasks.length);
}

/** الأثر: يحذف مهمة ويزيل روابطها */
function removeTask(project, taskId) {
  project.tasks = project.tasks.filter((t) => t.id !== taskId);
  project.tasks.forEach((t) => { t.deps = t.deps.filter((id) => id !== taskId); });
}

/** الأثر: يحذف حالة غير منجزة وينقل ما فيها إلى moveToId */
function removeStatus(project, statusId, moveToId) {
  const status = project.statuses.find((s) => s.id === statusId);
  const openCount = project.statuses.filter((s) => !s.isDone).length;
  if (!status || status.isDone || openCount < 2 || statusId === moveToId) return false;
  project.statuses = project.statuses.filter((s) => s.id !== statusId);
  project.tasks.flatMap((t) => [t, ...t.subtasks]).forEach((i) => { if (i.statusId === statusId) i.statusId = moveToId; });
  return true;
}

/* ============ 2) التخزين ============ */
const KEY = 'task-manager-v1';

/** المخرجات: البيانات المحفوظة أو بداية جديدة */
function loadState() {
  try {
    const saved = normalizeState(JSON.parse(localStorage.getItem(KEY)));
    if (saved) return saved;
  } catch (e) { /* تخزين غير متاح أو تالف */ }
  return normalizeState({ projects: [] });
}

/** الأثر: يحفظ البيانات. المخرجات: نجاح الحفظ */
function saveState(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); return true; } catch (e) { return false; }
}

/* ============ 3) الواجهة ============ */
let state;
let view = 'projects';
let openTaskId = null;
let query = '';
let priorityFilter = '';
let fresh = new Set();
let celebrated = new Set();
let unlocked = new Set();
let toastTimer;
let toastBox;

const ICONS = {
  projects: '<path d="M3 6h6l2 2h10v11H3z"/>',
  board: '<path d="M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z"/>',
  stats: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4a4 4 0 0 0 4 4M16 6h4a4 4 0 0 1-4 4M12 13v4M8 20h8"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M5.6 18.4l2.2-2.2M16.2 7.8l2.2-2.2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
};

const $ = (sel) => document.querySelector(sel);

/** المدخلات: مفتاح. المخرجات: النص باللغة الحالية */
function t(key) {
  const i = Math.max(0, LANGS.findIndex(([code]) => code === state.lang));
  return TEXT[key][i];
}

/** المخرجات: اسم الحالة (المخصص أو المترجم) */
function statusName(status) { return status.name || (TEXT[status.key] ? t(status.key) : ''); }

/** المدخلات: وسم، خصائص، أبناء. المخرجات: عنصر (النصوص تُدرج كنص لا كـ HTML) */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on') || (key in node && key !== 'list')) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== false && c !== ''));
  return node;
}

/** المخرجات: أيقونة SVG من القائمة الثابتة */
function icon(name) {
  const span = el('span', { className: 'icon', 'aria-hidden': 'true' });
  span.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[name]}</svg>`;
  return span;
}

/** المخرجات: زر */
function button(text, onclick, cls = 'btn') { return el('button', { type: 'button', className: cls, onclick }, text); }

/** المخرجات: قائمة اختيار */
function select(options, value, onchange, label) {
  const node = el('select', { onchange: (e) => onchange(e.target.value), 'aria-label': label },
    options.map(([v, text]) => el('option', { value: v }, text)));
  node.value = value;
  return node;
}

/** المخرجات: شريط تقدم */
function bar(percent) {
  const fill = el('i');
  fill.style.width = `${percent}%`;
  return el('div', { className: 'bar' }, fill);
}

/** المخرجات: المشروع المفتوح */
function activeProject() { return state.projects.find((p) => p.id === state.activeId); }

/** الأثر: يعرض رسالة، مع زر تراجع اختياري */
function toast(message, undo) {
  clearTimeout(toastTimer);
  // النافذة المفتوحة تغطي الصفحة، لذلك تظهر الرسالة داخلها
  ($('#dialog').open ? $('#dialog') : document.body).append(toastBox);
  toastBox.replaceChildren(el('span', {}, message), undo ? button(t('undo'), undo) : '');
  toastBox.className = 'show';
  toastTimer = setTimeout(() => { toastBox.className = ''; }, undo ? 6000 : 2800);
}

/** الأثر: قصاصات احتفال */
function confetti() {
  const colors = ['#4f46e5', '#f59e0b', '#16a34a', '#ec4899'];
  for (let i = 0; i < 40; i++) {
    const piece = el('i');
    piece.style.cssText = `left:${Math.random() * 100}%;background:${colors[i % 4]};animation-delay:${Math.random() * .3}s`;
    $('#confetti').append(piece);
    setTimeout(() => piece.remove(), 2000);
  }
}

/** الأثر: ينفذ تغييراً ثم يطبق القواعد ويحفظ ويعيد الرسم */
function commit(change) {
  const lockedBefore = new Set(state.projects.flatMap((p) => p.tasks.filter((x) => isLocked(p, x)).map((x) => x.id)));
  toastBox.className = '';
  change();
  let gained = 0;
  for (const project of state.projects) {
    syncParents(project);
    stampDone(project, Date.now());
    for (const a of awardPoints(state, project, Date.now())) { gained += a.points; celebrated.add(a.id); }
    project.tasks.forEach((x) => { if (lockedBefore.has(x.id) && !isLocked(project, x)) unlocked.add(x.id); });
  }
  const saved = saveState(state);
  render();
  if (gained) { confetti(); toast(`${t('great')} +${gained} ${t('points')}`); }
  if (!saved) toast(t('saveFail'));
}

/** الأثر: تغيير يمكن التراجع عنه */
function commitWithUndo(message, change) {
  const backup = JSON.stringify(state);
  commit(change);
  toast(message, () => { state = JSON.parse(backup); toastBox.className = ''; saveState(state); render(); });
}

/** الأثر: يغير حالة مهمة إن سمحت القواعد */
function moveTask(taskId, statusId) {
  const project = activeProject();
  const task = project.tasks.find((x) => x.id === taskId);
  if (!task || task.statusId === statusId) return;
  const reason = whyBlocked(project, task, statusId);
  if (reason) { render(); toast(t(reason)); return; }
  commit(() => { task.statusId = statusId; });
}

/** المخرجات: بطاقة مهمة */
function taskCard(project, task) {
  const locked = isLocked(project, task);
  const late = deadlineState(project, task, Date.now());
  const cls = ['card', 'task', task.priority, locked && 'locked', fresh.has(task.id) && 'fresh', celebrated.has(task.id) && 'celebrate', unlocked.has(task.id) && 'unlocked'].filter(Boolean).join(' ');
  const card = el('article', { className: cls, draggable: !locked, ondragstart: (e) => e.dataTransfer.setData('text/plain', task.id) });
  card.append(button((locked ? '🔒 ' : '') + task.title, () => openTask(task.id), 'name'));
  const chips = el('div', { className: 'row' }, el('span', { className: `chip ${task.priority}` }, t(task.priority)));
  if (task.deadline) {
    const when = new Date(task.deadline).toLocaleString(state.lang, { dateStyle: 'medium', timeStyle: 'short' });
    chips.append(el('span', { className: `chip ${late}` }, late ? `${t(late)} · ${when}` : when));
  }
  card.append(chips);
  if (locked) {
    const waiting = getDeps(project, task).filter((x) => !isDone(project, x)).map((x) => x.title);
    card.append(el('small', {}, `${t(task.gate === 'or' ? 'waitAny' : 'waitAll')}: ${waiting.join('، ')}`));
  }
  if (task.subtasks.length) {
    const n = task.subtasks.filter((s) => isDone(project, s)).length;
    card.append(el('small', {}, `${t('subtasks')}: ${n}/${task.subtasks.length}`), bar(100 * n / task.subtasks.length));
  }
  const pick = select(project.statuses.map((s) => [s.id, statusName(s)]), task.statusId, (v) => moveTask(task.id, v), t('status'));
  pick.disabled = locked;
  card.append(pick);
  return card;
}

/** الأثر: يضيف مشروعاً تجريبياً يوضح المزايا */
function addSample() {
  commit(() => {
    const project = createProject(t('sName'));
    const [design, code, ship] = ['sDesign', 'sCode', 'sShip'].map((k) => createTask(project, t(k)));
    design.priority = 'high';
    design.subtasks = ['sSub1', 'sSub2'].map((k) => ({ id: uid(), title: t(k), statusId: project.statuses[0].id }));
    code.deps = [design.id];
    ship.deps = [code.id];
    project.tasks.push(design, code, ship);
    state.projects.push(project);
    state.activeId = project.id;
    view = 'board';
  });
}

/** المخرجات: شاشة المشاريع */
function projectsView() {
  if (!state.projects.length) {
    return el('div', { className: 'empty' }, el('h2', {}, t('noProjects')),
      el('div', { className: 'row center' }, button(t('newProject'), newProject), button(t('sample'), addSample, 'btn ghost')));
  }
  return el('div', { className: 'list' }, state.projects.map((p) => el('article', { className: 'card' },
    button(p.name, () => { state.activeId = p.id; view = 'board'; query = ''; priorityFilter = ''; saveState(state); render(); }, 'name'),
    el('small', {}, `${t('tasks')}: ${p.tasks.length} · ${t('completion')} ${progress(p)}%`),
    bar(progress(p)),
    el('div', { className: 'row' },
      button(t('rename'), () => askName(t('rename'), p.name, (name) => commit(() => { p.name = name; })), 'btn ghost'),
      button(t('del'), () => commitWithUndo(t('deleted'), () => {
        state.projects = state.projects.filter((x) => x.id !== p.id);
        if (state.activeId === p.id) state.activeId = null;
      }), 'btn danger')))));
}

/** المخرجات: أعمدة Kanban حسب البحث والأولوية */
function columns(project) {
  const visible = filterTasks(project.tasks, query, priorityFilter);
  return el('div', { className: 'board' }, project.statuses.map((status) => {
    const tasks = visible.filter((x) => x.statusId === status.id);
    const column = el('section', {
      className: 'column',
      ondragover: (e) => { e.preventDefault(); column.classList.add('over'); },
      ondragleave: () => column.classList.remove('over'),
      ondrop: (e) => { e.preventDefault(); column.classList.remove('over'); moveTask(e.dataTransfer.getData('text/plain'), status.id); },
    }, el('h2', {}, statusName(status), el('span', { className: 'count' }, String(tasks.length))), tasks.map((x) => taskCard(project, x)));
    column.style.borderTopColor = status.color;
    return column;
  }));
}

/** المخرجات: شاشة اللوحة مع البحث */
function boardView(project) {
  let grid = columns(project);
  const refresh = () => { const next = columns(project); grid.replaceWith(next); grid = next; };
  return el('div', { className: 'stack' },
    el('div', { className: 'row' },
      el('input', { type: 'search', className: 'grow', value: query, placeholder: t('search'), 'aria-label': t('search'), oninput: (e) => { query = e.target.value; refresh(); } }),
      select([['', t('all')], ['high', t('high')], ['medium', t('medium')], ['low', t('low')]], priorityFilter, (v) => { priorityFilter = v; refresh(); }, t('priority')),
      button(t('statuses'), statusesDialog, 'btn ghost')),
    bar(progress(project)), grid);
}

/** المخرجات: شاشة الإحصاءات والأوسمة والمكافآت */
function statsView() {
  const balance = state.points - state.spent;
  const now = Date.now();
  const all = state.projects.flatMap((p) => p.tasks.map((x) => [p, x]));
  const tile = (value, label) => el('div', { className: 'card tile' }, el('b', {}, String(value)), el('small', {}, label));
  const week = lastWeek(state.projects, now);
  const max = Math.max(1, ...week);
  const chart = el('div', { className: 'chart' }, week.map((n, i) => {
    const column = el('i');
    column.style.height = `${(n / max) * 80}px`;
    const day = new Date(now - (6 - i) * DAY).toLocaleDateString(state.lang, { weekday: 'short' });
    return el('div', {}, el('small', {}, String(n)), column, el('small', {}, day));
  }));
  const badges = [[10, '🌱'], [100, '⭐'], [300, '🔥'], [1000, '👑']]
    .map(([need, mark]) => el('span', { className: state.points >= need ? 'chip' : 'chip off' }, `${state.points >= need ? mark : '🔒'} ${need}`));
  const name = el('input', { type: 'text', placeholder: t('rewardHint'), required: true, maxLength: 60, className: 'grow' });
  const cost = el('input', { type: 'number', min: 1, value: 50, required: true, 'aria-label': t('cost') });
  const form = el('form', { className: 'row', onsubmit: (e) => {
    e.preventDefault();
    if (!name.value.trim()) return;
    commit(() => state.rewards.push({ id: uid(), name: name.value.trim(), cost: Math.max(1, Math.round(Number(cost.value))) }));
  } }, name, cost, el('button', { className: 'btn' }, t('add')));
  return el('div', { className: 'stack' },
    el('div', { className: 'tiles' },
      tile(all.filter(([p, x]) => isDone(p, x)).length, t('doneTasks')),
      tile(all.filter(([p, x]) => deadlineState(p, x, now) === 'late').length, t('late')),
      tile(balance, t('balance'))),
    el('div', { className: 'card' }, el('h2', {}, `${t('level')} ${Math.floor(state.points / 100) + 1}`), bar(state.points % 100)),
    el('div', { className: 'card' }, el('h3', {}, t('week')), chart),
    el('div', { className: 'card' }, el('h3', {}, t('badges')), el('div', { className: 'row' }, badges)),
    el('div', { className: 'card' }, el('h3', {}, t('rewards')), form,
      state.rewards.map((r) => el('div', { className: 'row' },
        el('span', { className: 'grow' }, `${r.name} · ${r.cost}`),
        Object.assign(button(t('redeem'), () => commitWithUndo(t('enjoy'), () => { state.spent += r.cost; })), { disabled: balance < r.cost }),
        button(t('del'), () => commitWithUndo(t('deleted'), () => { state.rewards = state.rewards.filter((x) => x.id !== r.id); }), 'btn danger')))));
}

/** الأثر: يستعيد البيانات من ملف النسخة الاحتياطية */
async function restore(file) {
  if (!file) return;
  let data = null;
  try { data = normalizeState(JSON.parse(await file.text())); } catch (e) { /* ليس JSON */ }
  if (!data) { toast(t('badFile')); return; }
  commitWithUndo(t('restored'), () => { state = data; state.lang = state.lang || 'ar'; });
}

/** المخرجات: شاشة الإعدادات */
function settingsView() {
  const field = (label, control) => el('label', { className: 'row' }, el('span', { className: 'grow' }, label), control);
  const download = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(state)], { type: 'application/json' }));
    el('a', { href: url, download: 'tasks-backup.json' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const copy = () => Promise.resolve().then(() => navigator.clipboard.writeText(JSON.stringify(state)))
    .then(() => toast(t('copied')), () => toast(t('copyFail')));
  return el('div', { className: 'stack narrow' },
    el('div', { className: 'card' },
      field(t('language'), select(LANGS, state.lang, (v) => commit(() => { state.lang = v; }), t('language'))),
      field(t('theme'), select([['auto', t('auto')], ['light', t('light')], ['dark', t('dark')]], state.theme, (v) => commit(() => { state.theme = v; }), t('theme')))),
    el('div', { className: 'card' }, el('h3', {}, t('backup')), el('small', {}, t('privacy')),
      // التنزيل ممنوع داخل الإطارات المعزولة، فيظهر فقط عند فتح التطبيق مباشرة
      el('div', { className: 'row' }, window.self === window.top ? button(t('download'), download) : '', button(t('copy'), copy, 'btn ghost')),
      el('label', { className: 'stack' }, t('restore'), el('input', { type: 'file', accept: '.json,application/json', onchange: (e) => restore(e.target.files[0]) }))));
}

/** الأثر: يطبق اللغة والاتجاه والمظهر ونصوص الهيكل الثابت */
function applyPreferences() {
  const root = document.documentElement;
  root.lang = state.lang;
  root.dir = state.lang === 'ar' ? 'rtl' : 'ltr';
  if (state.theme === 'auto') delete root.dataset.mode; else root.dataset.mode = state.theme;
  document.title = t('app');
  document.querySelectorAll('[data-view]').forEach((b) => {
    b.replaceChildren(icon(b.dataset.view), el('span', {}, t(b.dataset.view)));
    b.classList.toggle('active', b.dataset.view === view);
  });
  $('#addBtn').setAttribute('aria-label', t('add'));
}

/** الأثر: يرسم الشاشة الحالية */
function render() {
  const project = activeProject();
  if (view === 'board' && !project) view = 'projects';
  applyPreferences();
  $('#title').textContent = view === 'board' ? project.name : t(view);
  $('#balance').textContent = `🏆 ${state.points - state.spent}`;
  $('#addBtn').hidden = view === 'stats' || view === 'settings';
  const scroll = $('.board')?.scrollLeft;
  const views = { projects: projectsView, board: () => boardView(project), stats: statsView, settings: settingsView };
  $('#view').replaceChildren(views[view]());
  if (scroll !== undefined && $('.board')) $('.board').scrollLeft = scroll;
  fresh = new Set(); celebrated = new Set(); unlocked = new Set();
  if (openTaskId) drawTaskDialog();
}

/** الأثر: يفتح النافذة بمحتوى جديد */
function showDialog(...content) {
  const dialog = $('#dialog');
  dialog.replaceChildren(...content);
  if (!dialog.open) dialog.showModal();
}

/** الأثر: يغلق النافذة */
function closeDialog() { openTaskId = null; $('#dialog').close(); }

/** الأثر: نافذة إدخال اسم ثم تستدعي onSave */
function askName(label, value, onSave, extra) {
  const input = el('input', { type: 'text', value, required: true, maxLength: 120, 'aria-label': label });
  showDialog(el('form', { onsubmit: (e) => {
    e.preventDefault();
    if (!input.value.trim()) return;
    closeDialog();
    onSave(input.value.trim());
  } }, el('h2', {}, label), input, extra || '',
  el('div', { className: 'row' }, el('button', { className: 'btn' }, t('save')), button(t('cancel'), closeDialog, 'btn ghost'))));
  input.focus();
}

/** الأثر: إنشاء مشروع */
function newProject() {
  askName(t('newProject'), '', (name) => commit(() => {
    const project = createProject(name);
    state.projects.push(project);
    state.activeId = project.id;
    view = 'board';
  }));
}

/** الأثر: إنشاء مهمة في المشروع المفتوح */
function newTask() {
  const project = activeProject();
  const deadline = el('input', { type: 'datetime-local' });
  let priority = 'medium';
  const pick = select([['high', t('high')], ['medium', t('medium')], ['low', t('low')]], priority, (v) => { priority = v; }, t('priority'));
  askName(t('newTask'), '', (title) => commit(() => {
    const task = { ...createTask(project, title, deadline.value), priority };
    project.tasks.push(task);
    fresh.add(task.id);
    query = ''; priorityFilter = '';
  }), el('div', { className: 'stack' }, el('label', { className: 'stack' }, t('priority'), pick), el('label', { className: 'stack' }, t('deadline'), deadline)));
}

/** الأثر: يفتح تفاصيل مهمة */
function openTask(taskId) { openTaskId = taskId; drawTaskDialog(); }

/** الأثر: يرسم نافذة تفاصيل المهمة */
function drawTaskDialog() {
  const project = activeProject();
  const task = project?.tasks.find((x) => x.id === openTaskId);
  if (!task) { closeDialog(); return; }
  const locked = isLocked(project, task);
  const statuses = project.statuses.map((s) => [s.id, statusName(s)]);

  const subInput = el('input', { type: 'text', placeholder: t('newSubtask'), maxLength: 120, className: 'grow' });
  const subs = el('fieldset', {}, el('legend', {}, t('subtasks')),
    task.subtasks.map((sub) => {
      const pick = select(statuses, sub.statusId, (v) => commit(() => { sub.statusId = v; }), `${t('status')}: ${sub.title}`);
      pick.disabled = locked;
      return el('div', { className: 'row' }, el('span', { className: 'grow' }, sub.title), pick,
        el('button', { type: 'button', className: 'btn danger', 'aria-label': t('del'), onclick: () => commit(() => { task.subtasks = task.subtasks.filter((s) => s !== sub); }) }, '✕'));
    }),
    el('form', { className: 'line', onsubmit: (e) => {
      e.preventDefault();
      const title = subInput.value.trim();
      if (!title) return;
      commit(() => task.subtasks.push({ id: uid(), title, statusId: project.statuses.find((s) => !s.isDone).id }));
    } }, subInput, el('button', { className: 'btn' }, t('add'))));

  const others = project.tasks.filter((x) => x.id !== task.id);
  const links = el('fieldset', {}, el('legend', {}, t('links')),
    others.length ? select([['and', t('and')], ['or', t('or')]], task.gate, (v) => commit(() => { task.gate = v; }), t('gate'))
      : el('span', { className: 'muted' }, t('noLinks')),
    others.map((other) => {
      const checked = task.deps.includes(other.id);
      const box = el('input', { type: 'checkbox', checked, disabled: !checked && createsCycle(project, task.id, other.id),
        onchange: () => commit(() => { task.deps = checked ? task.deps.filter((id) => id !== other.id) : [...task.deps, other.id]; }) });
      return el('label', { className: 'row' }, box, el('span', { className: 'grow' }, other.title + (box.disabled ? ` (${t('cycle')})` : '')));
    }));

  const title = el('input', { type: 'text', value: task.title, maxLength: 120, 'aria-label': t('title'),
    onchange: (e) => { const v = e.target.value.trim(); if (v) commit(() => { task.title = v; }); } });
  const notes = el('textarea', { value: task.notes, rows: 3, maxLength: 2000, onchange: (e) => commit(() => { task.notes = e.target.value; }) });
  const deadline = el('input', { type: 'datetime-local', value: task.deadline,
    onchange: (e) => commit(() => { task.deadline = e.target.value; }) });
  const status = select(statuses, task.statusId, (v) => moveTask(task.id, v), t('status'));
  status.disabled = locked;
  const priority = select([['high', t('high')], ['medium', t('medium')], ['low', t('low')]], task.priority, (v) => commit(() => { task.priority = v; }), t('priority'));

  const top = $('#dialog').scrollTop;
  showDialog(el('div', { className: 'stack' },
    title, locked ? el('p', { className: 'chip soon' }, `🔒 ${t('locked')}`) : '',
    el('div', { className: 'row' }, status, priority),
    el('label', { className: 'stack' }, t('deadline'), deadline),
    el('label', { className: 'stack' }, t('notes'), notes), subs, links,
    el('div', { className: 'row' }, button(t('close'), closeDialog),
      button(t('del'), () => { closeDialog(); commitWithUndo(t('deleted'), () => removeTask(project, task.id)); }, 'btn danger'))));
  $('#dialog').scrollTop = top;
}

/** الأثر: نافذة تخصيص حالات المشروع */
function statusesDialog() {
  const project = activeProject();
  const update = (change) => { commit(change); statusesDialog(); };
  const rows = project.statuses.map((s, i) => {
    const targets = project.statuses.filter((x) => x.id !== s.id && !x.isDone);
    const canDelete = !s.isDone && targets.length > 0;
    const swap = (j) => update(() => { [project.statuses[i], project.statuses[j]] = [project.statuses[j], project.statuses[i]]; });
    const move = (mark, label, j) => el('button', { type: 'button', className: 'btn ghost', 'aria-label': label, onclick: () => swap(j) }, mark);
    let moveTo = targets[0]?.id;
    return el('fieldset', {},
      el('input', { type: 'text', value: statusName(s), maxLength: 30, 'aria-label': t('status'), onchange: (e) => { const v = e.target.value.trim(); if (v) update(() => { s.name = v; }); } }),
      el('div', { className: 'row' },
        el('input', { type: 'color', value: s.color, 'aria-label': t('color'), onchange: (e) => update(() => { s.color = e.target.value; }) }),
        el('label', { className: 'row' }, el('input', { type: 'radio', name: 'done', checked: s.isDone,
          onchange: () => update(() => { project.statuses.forEach((x) => { x.isDone = x.id === s.id; }); }) }), t('doneStatus')),
        i > 0 ? move('▲', t('up'), i - 1) : '',
        i < project.statuses.length - 1 ? move('▼', t('down'), i + 1) : ''),
      canDelete ? el('div', { className: 'row' }, t('moveTo'),
        select(targets.map((x) => [x.id, statusName(x)]), moveTo, (v) => { moveTo = v; }, t('moveTo')),
        button(t('del'), () => update(() => removeStatus(project, s.id, moveTo)), 'btn danger')) : '');
  });
  showDialog(el('div', { className: 'stack' }, el('h2', {}, t('statuses')), rows,
    el('div', { className: 'row' },
      button(t('addStatus'), () => update(() => project.statuses.push({ id: uid(), name: `${t('status')} ${project.statuses.length + 1}`, color: '#6366f1', isDone: false })), 'btn ghost'),
      button(t('close'), closeDialog))));
}

/** الأثر: نقطة البداية */
function initPage() {
  state = loadState();
  // البيانات القديمة بلا لغة كانت بالعربية
  if (!state.lang) {
    const device = (navigator.language || 'ar').slice(0, 2);
    state.lang = !state.projects.length && LANGS.some(([c]) => c === device) ? device : 'ar';
  }
  toastBox = $('#toast');
  if (activeProject()) view = 'board';
  document.querySelectorAll('[data-view]').forEach((b) => {
    b.onclick = () => {
      view = b.dataset.view;
      const missing = view === 'board' && !activeProject();
      render();
      if (missing) toast(t('pickProject'));
    };
  });
  $('#addBtn').append(icon('plus'));
  $('#addBtn').onclick = () => (view === 'board' ? newTask() : newProject());
  $('#dialog').addEventListener('cancel', () => { openTaskId = null; });
  render();
  // تحديث تلوين المواعيد كل دقيقة دون مقاطعة المستخدم
  setInterval(() => { if (view === 'board' && !$('#dialog').open && !document.activeElement?.matches('select, input')) render(); }, 60000);
  if ('serviceWorker' in navigator && location.protocol === 'https:' && $('link[rel=manifest]')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

if (typeof document !== 'undefined') initPage();
if (typeof module !== 'undefined') {
  module.exports = { createProject, createTask, doneStatus, isLocked, createsCycle, whyBlocked, syncParents, awardPoints, stampDone, lastWeek, filterTasks, normalizeState, deadlineState, progress, removeTask, removeStatus };
}
