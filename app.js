// ============================================================
//  Day Planner — App Logic
//  Tasks + Drag & Drop + LocalStorage + Theme Toggle
// ============================================================

const STORAGE_KEY_TASKS  = 'dayplanner_tasks';
const STORAGE_KEY_THEME  = 'dayplanner_theme';

const CHIP_COLORS = [
  '#6c63ff', '#ff6584', '#43b89c', '#f7b731',
  '#fd7272', '#45aaf2', '#a55eea', '#26de81',
];

let tasks = [];
let colorIndex = 0;
let draggedId  = null;

// ── Helpers ───────────────────────────────────────────────────

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function nextColor() {
  const c = CHIP_COLORS[colorIndex % CHIP_COLORS.length];
  colorIndex++;
  return c;
}

function hexToRgba(hex, alpha) {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// ── LocalStorage ──────────────────────────────────────────────

function saveTasks() {
  localStorage.setItem(STORAGE_KEY_TASKS, JSON.stringify(tasks));
}

function loadTasks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_TASKS);
    tasks = raw ? JSON.parse(raw) : [];
    // backwards-compat: tasks saved before `done` field was added
    tasks.forEach(t => { if (t.done === undefined) t.done = false; });
    // sync colorIndex past used colors
    const usedColors = tasks.map(t => t.color);
    CHIP_COLORS.forEach((c, i) => {
      if (usedColors.includes(c)) colorIndex = Math.max(colorIndex, i + 1);
    });
  } catch {
    tasks = [];
  }
}

// ── Theme ─────────────────────────────────────────────────────

function loadTheme() {
  const saved = localStorage.getItem(STORAGE_KEY_THEME) || 'dark';
  applyTheme(saved);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(STORAGE_KEY_THEME, theme);
  updateToggleButton(theme);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  applyTheme(current === 'dark' ? 'light' : 'dark');
}

function updateToggleButton(theme) {
  const btn = document.getElementById('theme-toggle');
  if (!btn) return;
  if (theme === 'dark') {
    btn.querySelector('.toggle-icon').textContent  = '☀️';
    btn.querySelector('.toggle-label').textContent = 'Light';
    btn.title = 'Switch to light mode';
  } else {
    btn.querySelector('.toggle-icon').textContent  = '🌙';
    btn.querySelector('.toggle-label').textContent = 'Dark';
    btn.title = 'Switch to dark mode';
  }
}

// ── Date Header ───────────────────────────────────────────────

function renderDateHeader() {
  const now = new Date();
  const dayEl  = document.getElementById('date-day');
  const fullEl = document.getElementById('date-full');
  if (dayEl)  dayEl.textContent  = now.toLocaleDateString('en-US', { weekday: 'long' });
  if (fullEl) fullEl.textContent = now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

// ── Task CRUD ─────────────────────────────────────────────────

function addTask(text) {
  text = text.trim();
  if (!text) return;
  tasks.push({ id: uid(), text, slot: null, color: nextColor(), done: false });
  saveTasks();
  renderAll();
}

function deleteTask(id) {
  tasks = tasks.filter(t => t.id !== id);
  saveTasks();
  renderAll();
}

function setTaskSlot(id, slot) {
  const task = tasks.find(t => t.id === id);
  if (task) {
    task.slot = slot; // null = unscheduled
    saveTasks();
    renderAll();
  }
}

// ── Confirmation Modal ────────────────────────────────────────

function showConfirmModal(onConfirm) {
  const overlay    = document.getElementById('confirm-modal');
  const confirmBtn = document.getElementById('modal-confirm');
  const cancelBtn  = document.getElementById('modal-cancel');

  overlay.hidden = false;
  cancelBtn.focus(); // default focus on safe action

  function close() {
    overlay.hidden = true;
    confirmBtn.removeEventListener('click', handleConfirm);
    cancelBtn.removeEventListener('click', handleCancel);
    overlay.removeEventListener('click', handleOverlayClick);
    document.removeEventListener('keydown', handleKeydown);
  }

  function handleConfirm()           { close(); onConfirm(); }
  function handleCancel()            { close(); }
  function handleOverlayClick(e)     { if (e.target === overlay) close(); }
  function handleKeydown(e)          { if (e.key === 'Escape') close(); }

  confirmBtn.addEventListener('click', handleConfirm);
  cancelBtn.addEventListener('click',  handleCancel);
  overlay.addEventListener('click',    handleOverlayClick);
  document.addEventListener('keydown', handleKeydown);
}

// ── Chip Builder ──────────────────────────────────────────────

function buildChip(task) {
  const chip = document.createElement('div');
  chip.className  = 'task-chip';
  chip.draggable  = true;
  chip.dataset.id = task.id;
  if (task.done) chip.classList.add('chip--done');

  // Colored background tinted from chip color
  chip.style.background    = hexToRgba(task.color, 0.12);
  chip.style.borderColor   = hexToRgba(task.color, 0.3);

  chip.innerHTML = `
    <span class="chip-dot" style="background:${task.color}"></span>
    <input type="checkbox" class="chip-checkbox" ${task.done ? 'checked' : ''} title="Mark as complete">
    <span class="chip-text">${escapeHtml(task.text)}</span>
    <button class="chip-delete" title="Delete task" data-id="${task.id}">×</button>
  `;

  // Checkbox — toggle done state with smooth class animation (no re-render)
  const checkbox = chip.querySelector('.chip-checkbox');
  checkbox.addEventListener('change', e => {
    e.stopPropagation();
    task.done = checkbox.checked;
    chip.classList.toggle('chip--done', task.done);
    saveTasks();
  });

  // Delete button — confirm before removing
  chip.querySelector('.chip-delete').addEventListener('click', e => {
    e.stopPropagation();
    showConfirmModal(() => deleteTask(task.id));
  });

  // Drag events — prevent drag when clicking checkbox or delete
  chip.addEventListener('dragstart', e => {
    if (e.target === checkbox) { e.preventDefault(); return; }
    draggedId = task.id;
    chip.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', task.id);
  });

  chip.addEventListener('dragend', () => {
    draggedId = null;
    chip.classList.remove('dragging');
    clearDropHighlights();
  });

  return chip;
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ── Render ────────────────────────────────────────────────────

function renderInbox() {
  const zone  = document.getElementById('inbox-dropzone');
  const badge = document.getElementById('task-count');
  if (!zone) return;

  const unscheduled = tasks.filter(t => t.slot === null);
  badge.textContent = unscheduled.length;

  zone.innerHTML = '';

  if (unscheduled.length === 0) {
    zone.innerHTML = `
      <div class="inbox-empty">
        <span class="empty-icon">📋</span>
        <p>No unscheduled tasks.<br>Add one above or drag back here.</p>
      </div>`;
    return;
  }

  unscheduled.forEach(task => zone.appendChild(buildChip(task)));
}

function renderTimeline() {
  document.querySelectorAll('.slot-drop').forEach(dropZone => {
    const slotKey = dropZone.dataset.slot;
    dropZone.innerHTML = '';
    tasks
      .filter(t => t.slot === slotKey)
      .forEach(task => dropZone.appendChild(buildChip(task)));
  });
}

function renderAll() {
  renderInbox();
  renderTimeline();
  highlightCurrentHour();
}

// ── Current Hour Highlight ─────────────────────────────────────

function highlightCurrentHour() {
  document.querySelectorAll('.slot-row').forEach(row => row.classList.remove('current-hour'));
  const now    = new Date();
  const hour   = now.getHours();
  const slotId = `slot-${String(hour).padStart(2, '0')}`;
  const row    = document.getElementById(slotId);
  if (row) row.classList.add('current-hour');
}

// ── Drag-and-Drop Wiring ──────────────────────────────────────

function clearDropHighlights() {
  document.querySelectorAll('.drag-over').forEach(el => el.classList.remove('drag-over'));
}

function wireDropZone(el, targetSlot) {
  el.addEventListener('dragover', e => {
    if (!draggedId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    clearDropHighlights();
    el.classList.add('drag-over');
  });

  el.addEventListener('dragleave', e => {
    if (!el.contains(e.relatedTarget)) {
      el.classList.remove('drag-over');
    }
  });

  el.addEventListener('drop', e => {
    e.preventDefault();
    el.classList.remove('drag-over');
    const id = e.dataTransfer.getData('text/plain') || draggedId;
    if (id) setTaskSlot(id, targetSlot);
  });
}

function initDragAndDrop() {
  // Wire inbox drop zone (slot = null → unschedule)
  const inboxZone = document.getElementById('inbox-dropzone');
  if (inboxZone) wireDropZone(inboxZone, null);

  // Wire each hourly slot
  document.querySelectorAll('.slot-drop').forEach(el => {
    wireDropZone(el, el.dataset.slot);
  });
}

// ── Timeline Builder ──────────────────────────────────────────

const SLOTS = (() => {
  const list = [];
  for (let h = 6; h <= 23; h++) {
    const h12   = h % 12 === 0 ? 12 : h % 12;
    const ampm  = h < 12 ? 'AM' : 'PM';
    const label = `${h12}:00 ${ampm}`;
    const key   = `${String(h).padStart(2, '0')}:00`;
    list.push({ h, label, key });
  }
  return list;
})();

function buildTimeline() {
  const container = document.getElementById('timeline-container');
  if (!container) return;

  SLOTS.forEach(({ h, label, key }) => {
    const rowId = `slot-${String(h).padStart(2, '0')}`;

    const row = document.createElement('div');
    row.className  = 'slot-row';
    row.id         = rowId;

    row.innerHTML = `
      <div class="slot-label">${label}</div>
      <div class="slot-drop" data-slot="${key}"></div>
    `;

    container.appendChild(row);
  });
}

// ── Input Handling ────────────────────────────────────────────

function initInput() {
  const input = document.getElementById('task-input');
  const btn   = document.getElementById('add-task-btn');
  if (!input || !btn) return;

  const submit = () => {
    addTask(input.value);
    input.value = '';
    input.focus();
  };

  btn.addEventListener('click', submit);
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') submit();
  });
}

// ── Init ──────────────────────────────────────────────────────

function init() {
  loadTheme();
  loadTasks();
  renderDateHeader();
  buildTimeline();
  initDragAndDrop();
  initInput();
  renderAll();

  // Wire theme toggle
  const toggleBtn = document.getElementById('theme-toggle');
  if (toggleBtn) toggleBtn.addEventListener('click', toggleTheme);

  // Refresh current-hour highlight every minute
  setInterval(highlightCurrentHour, 60_000);
}

document.addEventListener('DOMContentLoaded', init);
