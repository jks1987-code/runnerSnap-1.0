'use strict';

/* =====================================================
   RunnerSnap app
   - Saves runs in this browser (localStorage)
   - Big voice button → parser.js fills the run sheet
   - Log tab (totals + recent), Calendar tab, History tab
   - CSV export / import
   (parser.js is loaded before this file and provides
    parseRun, RUN_TYPES, SURFACES, WEATHERS, FUEL_WHENS,
    HYDRATIONS and FEELS.)
   ===================================================== */

// ===== Constants =====
const STORAGE_KEY = 'runnersnap_runs';
const RECENT_MAX  = 10;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
                'July', 'August', 'September', 'October', 'November', 'December'];

// ===== Short helper to grab an element by id =====
const $ = (id) => document.getElementById(id);

// ===== DOM references =====
const recordBtn      = $('recordBtn');
const recordLabel    = recordBtn.querySelector('.record-label');
const statusBar      = $('statusBar');
const timerEl        = $('timer');
const transcriptEl   = $('transcript');
const transcriptText = $('transcriptText');
const voiceHint      = $('voiceHint');
const manualBtn      = $('manualBtn');

const recentList  = $('recentList');
const recentEmpty = $('recentEmpty');
const runCount    = $('runCount');

const calGrid       = $('calGrid');
const calMonthLabel = $('calMonthLabel');
const calMonthTotal = $('calMonthTotal');
const dayLabel      = $('dayLabel');
const dayList       = $('dayList');
const dayEmpty      = $('dayEmpty');

const searchFilter    = $('searchFilter');
const filterChips     = $('filterChips');
const dateFrom        = $('dateFrom');
const dateTo          = $('dateTo');
const historyList     = $('historyList');
const historyEmpty    = $('historyEmpty');
const historyEmptyMsg = $('historyEmptyMsg');
const historyCount    = $('historyCount');
const importFile      = $('importFile');

const runModal  = $('runModal');
const fDate     = $('fDate');
const fDist     = $('fDist');
const fH        = $('fH');
const fM        = $('fM');
const fS        = $('fS');
const fPace     = $('fPace');
const fShoes    = $('fShoes');
const fPain     = $('fPain');
const fPainNote = $('fPainNote');
const fFuelWhat = $('fFuelWhat');
const fNotes    = $('fNotes');
const fuelSection = $('fuelSection');
const toast     = $('toast');

// ===== State =====
let recognition    = null;
let isRecording    = false;
let timerInterval  = null;
let elapsedSecs    = 0;
let toastTimeout   = null;
let activePage     = 'log';
let missingWarned  = false;          // true after the "missing distance/time" reminder was shown
let editingId      = null;           // id of the run open in the sheet (null = new run)
let historyType    = '';             // History type filter ('' = all)
let calYear, calMonth;               // month shown in the calendar
let selectedDay    = todayStr();     // day selected in the calendar


// ============================================================
// STORAGE
// ============================================================
function loadRuns() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; }
  catch { return []; }
}

function persistRuns(runs) {
  // Newest date first; same date → newest saved first
  runs.sort((a, b) => (b.date.localeCompare(a.date)) || (b.createdAt || '').localeCompare(a.createdAt || ''));
  localStorage.setItem(STORAGE_KEY, JSON.stringify(runs));
}

function newId() {
  return 'r_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
}


// ============================================================
// TABS
// ============================================================
document.querySelectorAll('.tab, .tab-link').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

function switchTab(name) {
  activePage = name;
  document.querySelectorAll('.tab').forEach(t => {
    const on = t.dataset.tab === name;
    t.classList.toggle('active', on);
    t.setAttribute('aria-selected', on);
  });
  $('logPage').classList.toggle('hidden', name !== 'log');
  $('calendarPage').classList.toggle('hidden', name !== 'calendar');
  $('historyPage').classList.toggle('hidden', name !== 'history');
  renderAll();
  window.scrollTo(0, 0);
}


// ============================================================
// VOICE (speech recognition)
// ============================================================
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;

// Phones stop listening after a pause, so one "tap to tap" recording can be
// several listening sessions. savedText = words from finished sessions,
// sessionText = words (final or not) from the session running now.
let savedText      = '';
let sessionText    = '';
let waitingToOpen  = false;   // true between "tap when done" and opening the sheet
let openFallback   = null;

// Join two pieces of speech without repeating words.
// (Android sends a growing sentence: "4", "4 miles", "4 miles in 32"…)
function mergeSpeech(a, b) {
  a = a.trim(); b = b.trim();
  if (!a) return b;
  if (!b) return a;
  const la = a.toLowerCase(), lb = b.toLowerCase();
  if (lb.startsWith(la)) return b;        // b is a longer version of a
  if (la.endsWith(lb))   return a;        // b is already included
  return a + ' ' + b;
}

function heardSoFar() { return mergeSpeech(savedText, sessionText); }

function initSpeechRecognition() {
  if (!SpeechRecognition) return false;
  recognition = new SpeechRecognition();
  recognition.continuous     = true;
  recognition.interimResults = true;
  recognition.lang           = navigator.language || 'en-US';

  recognition.onresult = (event) => {
    // Rebuild this session's text from ALL its results each time
    // (final and not-yet-final), so nothing is dropped.
    let text = '';
    for (let i = 0; i < event.results.length; i++) {
      text = mergeSpeech(text, event.results[i][0].transcript);
    }
    sessionText = text;
    transcriptText.textContent = heardSoFar();
  };

  recognition.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      stopListening(false);
      showToast('Voice is blocked. Allow the microphone (on iPhone: Settings → Safari → Microphone), or fill in by hand.', 6000);
      openRunSheet();
    } else if (e.error === 'network') {
      stopListening(false);
      showToast('Voice needs an internet connection. Fill in the run by hand.', 4000);
      openRunSheet();
    }
    // 'no-speech' and 'aborted' are handled by onend
  };

  recognition.onend = () => {
    // Keep what this session heard before anything else happens
    savedText = heardSoFar();
    sessionText = '';
    if (isRecording) {
      // The phone stopped after a pause: keep listening until the user taps again
      try { recognition.start(); } catch (_) {}
    } else if (waitingToOpen) {
      openSheetFromVoice();
    }
  };

  return true;
}

recordBtn.addEventListener('click', () => {
  if (waitingToOpen) return;                       // still finishing the last recording
  if (isRecording) { stopListening(true); return; }
  if (!recognition && !initSpeechRecognition()) {
    showToast('Voice isn’t available in this browser. Fill in the run by hand.', 4000);
    openRunSheet();
    return;
  }
  startListening();
});

manualBtn.addEventListener('click', () => openRunSheet());

function startListening() {
  savedText = '';
  sessionText = '';
  transcriptText.textContent = '';
  isRecording = true;
  try { recognition.start(); } catch (_) {}
  recordBtn.classList.add('recording');
  recordBtn.setAttribute('aria-label', 'Stop and review');
  recordLabel.innerHTML = 'Tap when<br>done';
  statusBar.classList.remove('hidden');
  transcriptEl.classList.remove('hidden');
  voiceHint.classList.add('hidden');
  startTimer();
}

function stopListening(openSheet) {
  isRecording = false;
  stopTimer();
  recordBtn.classList.remove('recording');
  recordBtn.setAttribute('aria-label', 'Tap and say your run');
  recordLabel.innerHTML = 'Tap &amp; say<br>your run';
  statusBar.classList.add('hidden');
  voiceHint.classList.remove('hidden');

  if (openSheet) {
    // The phone may still send the last words after stop(), so wait for it to
    // finish (onend). If it never says it finished, open anyway after 2 seconds.
    waitingToOpen = true;
    transcriptEl.classList.remove('hidden');
    clearTimeout(openFallback);
    openFallback = setTimeout(openSheetFromVoice, 2000);
  } else {
    transcriptEl.classList.add('hidden');
  }
  try { recognition && recognition.stop(); } catch (_) {}
}

function openSheetFromVoice() {
  if (!waitingToOpen) return;                      // already opened
  waitingToOpen = false;
  clearTimeout(openFallback);
  transcriptEl.classList.add('hidden');

  const spoken = heardSoFar().trim();
  if (!spoken) {
    showToast('Didn’t catch that. Fill in the run by hand.', 4000);
    openRunSheet();
    return;
  }
  // Fill the fields from the words, and keep the full words in Notes
  const found = parseRun(spoken, new Date());
  openRunSheet({ ...found, notes: spoken });
  if (!found.distanceMi || !found.timeSec) {
    showToast('Saved your words in Notes. Add any missing distance or time.', 4000);
  }
}

function startTimer() {
  elapsedSecs = 0;
  timerEl.textContent = '0:00';
  timerInterval = setInterval(() => {
    elapsedSecs++;
    timerEl.textContent = `${Math.floor(elapsedSecs / 60)}:${String(elapsedSecs % 60).padStart(2, '0')}`;
  }, 1000);
}
function stopTimer() { clearInterval(timerInterval); timerInterval = null; }


// ============================================================
// CHIP GROUPS (in the run sheet)
// ============================================================
// Each chip row in the sheet has data-group="..." – build its chips here.
const CHIP_OPTIONS = {
  type:      RUN_TYPES.map(v => ({ value: v, label: v, type: v })),
  surface:   SURFACES.map(v => ({ value: v, label: v })),
  feel:      FEELS.map(f => ({ value: String(f.value), label: f.emoji, title: f.label })),
  weather:   WEATHERS.map(v => ({ value: v, label: v })),
  fuelWhen:  FUEL_WHENS.map(v => ({ value: v, label: v })),
  hydration: HYDRATIONS.map(v => ({ value: v, label: v }))
};

function buildChipGroups() {
  document.querySelectorAll('#runModal [data-group]').forEach(row => {
    const opts = CHIP_OPTIONS[row.dataset.group];
    row.innerHTML = opts.map(o => `
      <button type="button" class="chip ${o.type ? 't-' + o.type : ''}"
              data-value="${escapeHtml(o.value)}" ${o.type ? `data-type="${o.type}"` : ''}
              ${o.title ? `title="${o.title}" aria-label="${o.title}"` : ''}>${escapeHtml(o.label)}</button>`).join('');

    row.addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      const multi = row.dataset.multi === 'true';
      const wasOn = chip.classList.contains('active');
      if (!multi) row.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
      chip.classList.toggle('active', !wasOn);   // tapping a selected chip turns it off
    });
  });
}

function getChips(group) {
  const row = document.querySelector(`#runModal [data-group="${group}"]`);
  const vals = [...row.querySelectorAll('.chip.active')].map(c => c.dataset.value);
  return row.dataset.multi === 'true' ? vals : (vals[0] || '');
}

function setChips(group, value) {
  const row = document.querySelector(`#runModal [data-group="${group}"]`);
  const wanted = Array.isArray(value) ? value.map(String) : [String(value ?? '')];
  row.querySelectorAll('.chip').forEach(c => c.classList.toggle('active', wanted.includes(c.dataset.value)));
}


// ============================================================
// RUN SHEET (add / edit)
// ============================================================
// data = an existing run (to edit) or values from the voice parser (new run)
function openRunSheet(data = {}, existingId = null) {
  editingId = existingId;
  resetMissingWarning();
  $('runModalTitle').textContent = existingId ? 'Edit Run' : 'New Run';
  $('deleteRunBtn').classList.toggle('hidden', !existingId);

  fDate.value = data.date || (activePage === 'calendar' && !existingId ? selectedDay : todayStr());
  fDist.value = data.distanceMi ? data.distanceMi : '';
  const t = data.timeSec || 0;
  fH.value = t ? Math.floor(t / 3600) || '' : '';
  fM.value = t ? Math.floor((t % 3600) / 60) : '';
  fS.value = t ? t % 60 : '';

  setChips('type',     data.type || '');
  setChips('surface',  data.surface || '');
  setChips('feel',     data.feel || '');
  setChips('weather',  data.weather || []);
  setChips('fuelWhen', data.fuel?.when ?? data.fuelWhen ?? '');
  setChips('hydration', data.fuel?.hydration ?? data.hydration ?? '');

  fShoes.value    = data.shoes || '';
  fPain.checked   = !!(data.pain?.flag ?? data.pain);
  fPainNote.value = data.pain?.note ?? data.painNote ?? '';
  fPainNote.classList.toggle('hidden', !fPain.checked);
  fFuelWhat.value = data.fuel?.what ?? data.fuelWhat ?? '';
  fNotes.value    = data.notes || '';

  // Open the fuel section if anything in it is filled in
  fuelSection.open = !!(fFuelWhat.value || getChips('fuelWhen') || getChips('hydration'));

  fillShoeSuggestions();
  updatePace();
  runModal.classList.remove('hidden');
  runModal.querySelector('.modal-box').scrollTop = 0;
}

function closeRunSheet() {
  runModal.classList.add('hidden');
  editingId = null;
}

function readTimeSec() {
  const h = Number(fH.value) || 0;
  const m = Number(fM.value) || 0;
  const s = Number(fS.value) || 0;
  return Math.round(h * 3600 + m * 60 + s);
}

function updatePace() {
  const dist = Number(fDist.value);
  const secs = readTimeSec();
  fPace.textContent = (dist > 0 && secs > 0) ? `${formatPace(secs / dist)} /mi` : '–';
}
[fDist, fH, fM, fS].forEach(el => el.addEventListener('input', () => { updatePace(); resetMissingWarning(); }));

function resetMissingWarning() {
  missingWarned = false;
  $('saveRunBtn').textContent = 'Save';
}

fPain.addEventListener('change', () => {
  fPainNote.classList.toggle('hidden', !fPain.checked);
  if (fPain.checked) fPainNote.focus();
});

$('saveRunBtn').addEventListener('click', () => {
  const distanceMi = Math.round(Number(fDist.value) * 100) / 100;
  const timeSec = readTimeSec();
  const hasDist = distanceMi > 0;
  const hasTime = timeSec > 0;
  if (!fDate.value) { showToast('Please pick a date.'); fDate.focus(); return; }
  if (!hasDist && !hasTime && !fNotes.value.trim()) {
    showToast('Add a distance, time or note first.'); fDist.focus(); return;
  }
  // Missing distance or time: show the reminder once. Tapping Save again saves anyway.
  if ((!hasDist || !hasTime) && !missingWarned) {
    missingWarned = true;
    $('saveRunBtn').textContent = 'Save anyway';
    if (!hasDist) { showToast('Please add the distance, or tap Save anyway.', 4000); fDist.focus(); }
    else          { showToast('Please add the time, or tap Save anyway.', 4000); fM.focus(); }
    return;
  }

  const runs = loadRuns();
  const old  = editingId ? runs.find(r => r.id === editingId) : null;
  const run = {
    id:         old ? old.id : newId(),
    date:       fDate.value,
    distanceMi,
    timeSec,
    type:       getChips('type'),
    surface:    getChips('surface'),
    feel:       Number(getChips('feel')) || 0,
    weather:    getChips('weather'),
    shoes:      fShoes.value.trim(),
    pain:       { flag: fPain.checked, note: fPain.checked ? fPainNote.value.trim() : '' },
    fuel:       { what: fFuelWhat.value.trim(), when: getChips('fuelWhen'), hydration: getChips('hydration') },
    notes:      fNotes.value.trim(),
    createdAt:  old ? old.createdAt : new Date().toISOString()
  };

  const others = runs.filter(r => r.id !== run.id);
  others.push(run);
  persistRuns(others);

  closeRunSheet();
  // Show the run's month/day in the calendar next time it's opened
  selectedDay = run.date;
  showToast(old ? 'Run updated ✓'
    : (hasDist && hasTime) ? `Saved ✓  ${formatMiles(run.distanceMi)}\u00a0mi · ${formatPace(run.timeSec / run.distanceMi)}\u00a0/mi`
    : 'Saved ✓');
  renderAll();
});

$('deleteRunBtn').addEventListener('click', () => {
  if (!editingId) return;
  if (!confirm('Delete this run? This cannot be undone.')) return;
  persistRuns(loadRuns().filter(r => r.id !== editingId));
  closeRunSheet();
  showToast('Run deleted');
  renderAll();
});

$('closeRunBtn').addEventListener('click', closeRunSheet);
$('cancelRunBtn').addEventListener('click', closeRunSheet);
runModal.addEventListener('click', (e) => { if (e.target === runModal) closeRunSheet(); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !runModal.classList.contains('hidden')) closeRunSheet();
});

// Shoes typed before become suggestions
function fillShoeSuggestions() {
  const names = [...new Set(loadRuns().map(r => r.shoes).filter(Boolean))].sort();
  $('shoeList').innerHTML = names.map(n => `<option value="${escapeHtml(n)}"></option>`).join('');
}


// ============================================================
// RENDER: everything
// ============================================================
function renderAll() {
  const runs = loadRuns();
  renderTotals(runs);
  renderRecent(runs);
  if (activePage === 'calendar') renderCalendar(runs);
  if (activePage === 'history')  renderHistory(runs);
}

// ----- Totals -----
function renderTotals(runs) {
  const now = new Date();
  const weekStart = startOfWeek(now);                 // Monday
  const weekEnd   = addDays(weekStart, 6);            // Sunday
  const monthKey  = todayStr().slice(0, 7);           // "2026-12"

  const inWeek  = runs.filter(r => r.date >= localDateStr(weekStart) && r.date <= localDateStr(weekEnd));
  const inMonth = runs.filter(r => r.date.slice(0, 7) === monthKey);

  $('weekMiles').textContent  = sumMiles(inWeek).toFixed(1);
  $('monthMiles').textContent = sumMiles(inMonth).toFixed(1);
  $('weekRuns').textContent   = plural(inWeek.length, 'run');
  $('monthRuns').textContent  = plural(inMonth.length, 'run');
}

// ----- Recent list (Log tab) -----
function renderRecent(runs) {
  runCount.textContent = runs.length;
  recentEmpty.classList.toggle('hidden', runs.length > 0);
  fillRunList(recentList, runs.slice(0, RECENT_MAX));
}

// ----- One run card -----
function runCardHTML(run) {
  const typeClass = run.type ? 't-' + run.type : 't-none';
  const feel = FEELS.find(f => f.value === run.feel);
  const meta = [];
  if (run.surface)         meta.push(escapeHtml(run.surface));
  if (run.weather?.length) meta.push('🌤 ' + escapeHtml(run.weather.join(', ')));
  if (run.shoes)           meta.push('👟 ' + escapeHtml(run.shoes));
  if (run.fuel?.what || run.fuel?.when) {
    const bits = [run.fuel.what, run.fuel.when && `${run.fuel.when} before`].filter(Boolean).join(', ');
    meta.push('🍌 ' + escapeHtml(bits));
  }
  if (run.fuel?.hydration) meta.push('💧 ' + escapeHtml(run.fuel.hydration));
  if (run.pain?.flag)      meta.push(`<span class="pain">⚠️ ${escapeHtml(run.pain.note || 'Pain')}</span>`);

  return `
    <li class="run-item ${typeClass}" data-id="${escapeHtml(run.id)}" tabindex="0">
      <div class="run-top">
        <span>${formatDay(run.date)}</span>
        ${run.type ? `<span class="badge">${escapeHtml(run.type)}</span>` : ''}
        ${feel ? `<span class="run-feel" title="${feel.label}">${feel.emoji}</span>` : ''}
      </div>
      <div class="run-main">${runMainHTML(run)}</div>
      ${meta.length ? `<div class="run-meta">${meta.map(m => `<span>${m}</span>`).join('')}</div>` : ''}
      ${run.notes ? `<div class="run-notes">${escapeHtml(run.notes)}</div>` : ''}
    </li>`;
}

// "4 mi · 32:00 · 8:00 /mi", or only the parts that were filled in
function runMainHTML(run) {
  const parts = [];
  if (run.distanceMi > 0) parts.push(`${formatMiles(run.distanceMi)} mi`);
  if (run.timeSec > 0)    parts.push(formatTime(run.timeSec));
  if (run.distanceMi > 0 && run.timeSec > 0) parts.push(`<span class="pace">${formatPace(run.timeSec / run.distanceMi)} /mi</span>`);
  return parts.length
    ? parts.join('<span class="dot-sep">·</span>')
    : '<span class="missing">No distance or time yet. Tap to add.</span>';
}

function fillRunList(listEl, runs) {
  listEl.innerHTML = runs.map(runCardHTML).join('');
  listEl.querySelectorAll('.run-item').forEach(li => {
    const open = () => {
      const run = loadRuns().find(r => r.id === li.dataset.id);
      if (run) openRunSheet(run, run.id);
    };
    li.addEventListener('click', open);
    li.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(); });
  });
}


// ============================================================
// CALENDAR
// ============================================================
function renderCalendar(runs) {
  calMonthLabel.textContent = `${MONTHS[calMonth]} ${calYear}`;

  // Runs grouped by date
  const byDate = {};
  runs.forEach(r => { (byDate[r.date] = byDate[r.date] || []).push(r); });

  const monthKey = `${calYear}-${String(calMonth + 1).padStart(2, '0')}`;
  const monthRuns = runs.filter(r => r.date.slice(0, 7) === monthKey);
  calMonthTotal.textContent = monthRuns.length
    ? `${sumMiles(monthRuns).toFixed(1)} mi · ${plural(monthRuns.length, 'run')}`
    : 'No runs';

  const first = new Date(calYear, calMonth, 1);
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const leadBlanks = (first.getDay() + 6) % 7;        // Monday = 0
  const today = todayStr();

  let html = '';
  for (let i = 0; i < leadBlanks; i++) html += '<div class="cal-day blank"></div>';
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${monthKey}-${String(d).padStart(2, '0')}`;
    const dayRuns = byDate[ds] || [];
    const classes = ['cal-day'];
    if (ds === today)       classes.push('today');
    if (ds === selectedDay) classes.push('selected');
    if (ds > today)         classes.push('future');
    const dots = dayRuns.slice(0, 3).map(r => `<span class="cal-dot ${r.type ? 't-' + r.type : 't-none'}"></span>`).join('');
    const label = `${MONTHS[calMonth]} ${d}${dayRuns.length ? ', ' + plural(dayRuns.length, 'run') : ''}`;
    html += `<button type="button" class="${classes.join(' ')}" data-date="${ds}" aria-label="${label}">
               <span>${d}</span><span class="cal-dots">${dots}</span>
             </button>`;
  }
  calGrid.innerHTML = html;

  calGrid.querySelectorAll('.cal-day[data-date]').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedDay = btn.dataset.date;
      renderCalendar(loadRuns());
    });
  });

  // Selected day's runs
  const sel = byDate[selectedDay] || [];
  dayLabel.textContent = formatDay(selectedDay, true);
  dayEmpty.classList.toggle('hidden', sel.length > 0);
  fillRunList(dayList, sel);
}

function buildCalendarKey() {
  $('calKey').innerHTML = RUN_TYPES.map(t =>
    `<span><span class="cal-dot t-${t}"></span>${t}</span>`).join('') +
    `<span><span class="cal-dot t-none"></span>No type</span>`;
}

function showMonthOf(dateString) {
  const [y, m] = dateString.split('-').map(Number);
  calYear = y; calMonth = m - 1;
}

$('prevMonth').addEventListener('click', () => {
  calMonth--; if (calMonth < 0) { calMonth = 11; calYear--; }
  renderCalendar(loadRuns());
});
$('nextMonth').addEventListener('click', () => {
  calMonth++; if (calMonth > 11) { calMonth = 0; calYear++; }
  renderCalendar(loadRuns());
});
$('todayBtn').addEventListener('click', () => {
  selectedDay = todayStr();
  showMonthOf(selectedDay);
  renderCalendar(loadRuns());
});
$('addOnDayBtn').addEventListener('click', () => openRunSheet({ date: selectedDay }));

// When the Calendar tab opens, jump to the selected day's month
document.querySelector('.tab[data-tab="calendar"]').addEventListener('click', () => {
  showMonthOf(selectedDay);
  renderCalendar(loadRuns());
});


// ============================================================
// HISTORY
// ============================================================
function buildHistoryFilterChips() {
  filterChips.innerHTML =
    `<button type="button" class="chip active" data-value="">All</button>` +
    RUN_TYPES.map(t => `<button type="button" class="chip t-${t}" data-type="${t}" data-value="${t}">${t}</button>`).join('');
  filterChips.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    filterChips.querySelectorAll('.chip').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    historyType = chip.dataset.value;
    renderHistory(loadRuns());
  });
}

function filterRuns(runs) {
  const q    = searchFilter.value.trim().toLowerCase();
  const from = dateFrom.value;
  const to   = dateTo.value;
  return runs.filter(r => {
    if (historyType && r.type !== historyType) return false;
    if (from && r.date < from) return false;
    if (to   && r.date > to)   return false;
    if (q) {
      const hay = [r.notes, r.shoes, r.surface, r.type, r.fuel?.what, r.pain?.note, (r.weather || []).join(' ')]
        .filter(Boolean).join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderHistory(runs) {
  const shown = filterRuns(runs);
  const filtering = searchFilter.value || dateFrom.value || dateTo.value || historyType;
  historyCount.textContent = runs.length
    ? `${plural(shown.length, 'run')} · ${sumMiles(shown).toFixed(1)} mi`
    : '';
  historyEmpty.classList.toggle('hidden', shown.length > 0);
  historyEmptyMsg.textContent = runs.length && filtering ? 'No runs match these filters.' : 'No runs yet.';
  fillRunList(historyList, shown);
}

searchFilter.addEventListener('input', () => renderHistory(loadRuns()));
dateFrom.addEventListener('change',   () => renderHistory(loadRuns()));
dateTo.addEventListener('change',     () => renderHistory(loadRuns()));
$('clearFilters').addEventListener('click', () => {
  searchFilter.value = ''; dateFrom.value = ''; dateTo.value = '';
  historyType = '';
  filterChips.querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c.dataset.value === ''));
  renderHistory(loadRuns());
});


// ============================================================
// CSV EXPORT
// ============================================================
const CSV_HEADER = ['id', 'date', 'distanceMi', 'time', 'pacePerMi', 'type', 'surface', 'feel',
                    'weather', 'shoes', 'pain', 'painNote', 'fuelWhat', 'fuelWhen', 'hydration',
                    'notes', 'createdAt'];

$('exportBtn').addEventListener('click', () => {
  const runs = loadRuns();
  if (!runs.length) { showToast('No runs to export.'); return; }

  const rows = runs.map(r => [
    r.id, r.date, r.distanceMi || '', r.timeSec ? formatTime(r.timeSec) : '',
    (r.distanceMi > 0 && r.timeSec > 0) ? formatPace(r.timeSec / r.distanceMi) : '',
    r.type || '', r.surface || '', r.feel || '',
    (r.weather || []).join(';'), r.shoes || '',
    r.pain?.flag ? 'yes' : '', r.pain?.note || '',
    r.fuel?.what || '', r.fuel?.when || '', r.fuel?.hydration || '',
    r.notes || '', r.createdAt || ''
  ]);
  const csv = [CSV_HEADER, ...rows]
    .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');

  downloadFile(csv, `runnersnap-${todayStr()}.csv`, 'text/csv');
  showToast(`Exported ${plural(runs.length, 'run')}.`);
});


// ============================================================
// CSV IMPORT
// ============================================================
importFile.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => { importCSV(ev.target.result); importFile.value = ''; };
  reader.readAsText(file);
});

function importCSV(text) {
  const rows = parseCSV(text);
  if (rows.length < 2) { showToast('No runs found in that file.'); return; }

  const headers = rows[0].map(h => h.toLowerCase().trim());
  const col = (...names) => names.map(n => headers.indexOf(n.toLowerCase())).find(i => i !== -1) ?? -1;
  const idx = {
    id: col('id'), date: col('date'), dist: col('distanceMi', 'distance', 'miles'),
    time: col('time'), timeSec: col('timeSec'), type: col('type'), surface: col('surface'),
    feel: col('feel'), weather: col('weather'), shoes: col('shoes'), pain: col('pain'),
    painNote: col('painNote'), fuelWhat: col('fuelWhat'), fuelWhen: col('fuelWhen'),
    hydration: col('hydration'), notes: col('notes'), createdAt: col('createdAt')
  };
  if (idx.date === -1) {
    showToast('The CSV needs a "date" column.');
    return;
  }

  const runs = loadRuns();
  const byId = new Map(runs.map(r => [r.id, r]));
  let added = 0, updated = 0, skipped = 0;
  const get = (row, i) => (i === -1 ? '' : (row[i] ?? '').trim());

  for (let i = 1; i < rows.length; i++) {
    const row  = rows[i];
    const date = normaliseDate(get(row, idx.date));
    const distanceMi = Number(get(row, idx.dist));
    const timeSec = idx.timeSec !== -1 && get(row, idx.timeSec)
      ? Number(get(row, idx.timeSec))
      : parseTime(get(row, idx.time));
    if (!date) { skipped++; continue; }

    const pick = (val, list) => list.find(v => v.toLowerCase() === val.toLowerCase()) || '';
    const run = {
      id:        get(row, idx.id) || newId(),
      date,
      distanceMi: distanceMi > 0 ? Math.round(distanceMi * 100) / 100 : 0,
      timeSec:   timeSec > 0 ? Math.round(timeSec) : 0,
      type:      pick(get(row, idx.type), RUN_TYPES),
      surface:   pick(get(row, idx.surface), SURFACES),
      feel:      Math.min(5, Math.max(0, Number(get(row, idx.feel)) || 0)),
      weather:   get(row, idx.weather).split(/[;,]/).map(w => pick(w.trim(), WEATHERS)).filter(Boolean),
      shoes:     get(row, idx.shoes),
      pain:      { flag: /^(yes|true|1|y)$/i.test(get(row, idx.pain)), note: get(row, idx.painNote) },
      fuel:      { what: get(row, idx.fuelWhat), when: pick(get(row, idx.fuelWhen), FUEL_WHENS), hydration: pick(get(row, idx.hydration), HYDRATIONS) },
      notes:     get(row, idx.notes),
      createdAt: get(row, idx.createdAt) || new Date().toISOString()
    };
    if (byId.has(run.id)) updated++; else added++;
    byId.set(run.id, run);       // same id → replace (so importing a backup twice makes no duplicates)
  }

  persistRuns([...byId.values()]);
  renderAll();
  let msg = `Imported: ${added} new, ${updated} updated`;
  if (skipped) msg += `, ${skipped} skipped`;
  showToast(msg + '.', 4000);
}

function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', inQ = false;
  text = text.replace(/^﻿/, '');          // remove Excel's hidden marker if present
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') { inQ = false; }
      else { cell += ch; }
    } else {
      if      (ch === '"') { inQ = true; }
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.some(c => c !== '')) rows.push(row);
        row = [];
      } else { cell += ch; }
    }
  }
  if (cell || row.length) { row.push(cell); if (row.some(c => c !== '')) rows.push(row); }
  return rows;
}

// "1:05:30" or "32:15" → seconds
function parseTime(str) {
  if (!str) return 0;
  const parts = str.split(':').map(Number);
  if (parts.some(isNaN)) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] * 60;            // a single number = minutes
}

// Accepts 2026-12-12 or 12/12/2026 (US month/day/year)
function normaliseDate(str) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const m = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? '20' + m[3] : m[3];
    return `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  }
  return '';
}


// ============================================================
// CLEAR ALL
// ============================================================
$('clearAllBtn').addEventListener('click', () => {
  const runs = loadRuns();
  if (!runs.length) { showToast('No runs to clear.'); return; }
  if (!confirm(`Delete ALL ${runs.length} saved runs? This cannot be undone.\n\nTip: tap Export first to keep a backup.`)) return;
  localStorage.removeItem(STORAGE_KEY);
  renderAll();
  showToast('All runs cleared.');
});


// ============================================================
// TOAST
// ============================================================
function showToast(msg, ms = 2600) {
  clearTimeout(toastTimeout);
  toast.textContent = msg;
  toast.classList.remove('hidden');
  toastTimeout = setTimeout(() => toast.classList.add('hidden'), ms);
}


// ============================================================
// FORMAT HELPERS
// ============================================================
function todayStr() { return localDateStr(new Date()); }      // localDateStr is in parser.js

function startOfWeek(d) {                                       // Monday of d's week
  const day = (d.getDay() + 6) % 7;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
}
function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }

function sumMiles(runs) { return runs.reduce((t, r) => t + (Number(r.distanceMi) || 0), 0); }

function plural(n, word) { return `${n} ${word}${n === 1 ? '' : 's'}`; }

function formatMiles(mi) {
  return Number(mi).toFixed(2).replace(/\.?0+$/, '') || '0';
}

function formatTime(sec) {                                      // 1920 → "32:00", 5100 → "1:25:00"
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
           : `${m}:${String(s).padStart(2, '0')}`;
}

function formatPace(secPerMile) {                               // 480 → "8:00"
  if (!isFinite(secPerMile) || secPerMile <= 0) return '–';
  let m = Math.floor(secPerMile / 60);
  let s = Math.round(secPerMile % 60);
  if (s === 60) { m++; s = 0; }
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatDay(dateString, long = false) {                  // "2026-12-12" → "Sat, Dec 12"
  const [y, m, d] = dateString.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const opts = long
    ? { weekday: 'long', month: 'long', day: 'numeric' }
    : { weekday: 'short', month: 'short', day: 'numeric' };
  if (y !== new Date().getFullYear()) opts.year = 'numeric';
  return dt.toLocaleDateString(undefined, opts);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function downloadFile(content, filename, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}


// ============================================================
// START UP
// ============================================================
buildChipGroups();
buildHistoryFilterChips();
buildCalendarKey();
showMonthOf(selectedDay);
renderAll();
