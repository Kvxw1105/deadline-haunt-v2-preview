/**
 * app.js
 * Wires everything: form handling, task creation, tick loop, event detection,
 * rendering, persistence, and restore on load.
 *
 * Modules:
 *   deriveRisk    — js/state-engine.js
 *   deriveVisual  — js/visual-engine.js
 *   store         — js/store.js
 *   scene         — js/scene.js (applyScene, cancelRuneFlights)
 *
 * Audio module (js/audio-synth.js) is not yet built.
 * Sound preference is persisted; playback hooks are clearly marked stubs.
 */

import { deriveRisk }   from './state-engine.js';
import { deriveVisual } from './visual-engine.js';
import { loadStore, saveStore, saveVisualHistory, defaultStore } from './store.js';
import { applyScene, cancelRuneFlights } from './scene.js';
import { createAudio } from './audio-synth.js';
import { createDemoSession } from './demo-clock.js';

// ── Unique ID helper ──────────────────────────────────────────────────────────

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/** Returns the current time in ms: simulated clock in demo mode, real clock otherwise. */
function _now() {
  return (demoActive && demoSession) ? demoSession.clock.now() : Date.now();
}

// ── Formatting helpers ────────────────────────────────────────────────────────

/**
 * Format a duration in milliseconds as "Xd Xh Xm Xs".
 * Shows negative as "0s" (overdue handled separately).
 */
function formatDuration(ms) {
  if (!Number.isFinite(ms)) return '0s';
  const totalSec = Math.floor(Math.abs(ms) / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const parts = [];
  if (d > 0) parts.push(`${d}d`);
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  parts.push(`${s}s`);
  return parts.join(' ');
}

/**
 * Format a minutes value as a human-readable string, e.g. "90m (1h 30m)".
 */
function formatMinutes(mins) {
  if (mins === null || mins === undefined || !Number.isFinite(mins)) return '—';
  const m = Math.round(mins);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `${h}h` : `${h}h ${rem}m`;
}

/**
 * Format a timestamp as a locale date+time string.
 */
function formatDateTime(ms) {
  if (!ms) return '—';
  return new Date(ms).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

/**
 * Convert a Date to a datetime-local input value string.
 */
function toDatetimeLocal(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ── Audio ─────────────────────────────────────────────────────────────────────

const audioSynth = createAudio({ isEnabled: false });

// ── App state ─────────────────────────────────────────────────────────────────

/** Currently active task (null = none). */
let currentTask = null;

/** Last computed risk (for event detection). */
let prevRisk = null;

/** Last computed visual state. */
let prevVisual = null;

/** Sound preference. */
let soundEnabled = false;

/** Tick loop handle. */
let tickHandle = null;

/** Whether the overdue crossing has been signalled this task session. */
let overdueSignalled = false;

/** Storage result notice (shown on corrupt/mismatch). */
let storageNotice = null;

// ── Demo state ────────────────────────────────────────────────────────────────

/** Active demo session object (null when not in demo mode). */
let demoSession = null;

/** Whether demo mode is active. */
let demoActive = false;

// ── DOM references ────────────────────────────────────────────────────────────

const appRoot         = document.getElementById('app');
const setupSection    = document.getElementById('setup');
const trackerSection  = document.getElementById('tracker');
const liveRegion      = document.getElementById('live-region');

// Setup form
const taskTitleInput  = document.getElementById('task-title-input');
const deadlineInput   = document.getElementById('deadline-input');
const stepRowsContainer = document.getElementById('step-rows');
const addStepBtn      = document.getElementById('add-step-btn');
const startBtn        = document.getElementById('start-btn');
const setupErrorEl    = document.getElementById('setup-error');

// Tracker
const trackerTitle    = document.getElementById('tracker-task-title');
const countdownEl     = document.getElementById('countdown');
const riskLineEl      = document.getElementById('risk-line');
const nextStepHint    = document.getElementById('next-step-hint');
const stepsList       = document.getElementById('steps-list');
const completionRecord = document.getElementById('completion-record');
const bannerArea      = document.getElementById('banner-area');

// Controls
const soundToggleBtn  = document.getElementById('sound-toggle-btn');
const demoToggleBtn   = document.getElementById('demo-toggle-btn');
const startOverBtn    = document.getElementById('start-over-btn');
const storageNoticeEl = document.getElementById('storage-notice');

// Demo UI elements (injected into the DOM dynamically when entering demo mode)
let demoLabelEl    = null;
let demoControlsEl = null;

// Deadline change row in tracker
const deadlineChangeInput = document.getElementById('deadline-change-input');
const deadlineChangeBtn   = document.getElementById('deadline-change-btn');

// ── Announce helper (aria-live) ───────────────────────────────────────────────

/**
 * Post a message to the polite aria-live region.
 * Only for important state changes — not every tick.
 */
function announce(msg) {
  if (!liveRegion) return;
  // Clear and re-set to ensure re-announcement
  liveRegion.textContent = '';
  setTimeout(() => { liveRegion.textContent = msg; }, 50);
}

// ── Setup form: step row management ──────────────────────────────────────────

let stepRowCount = 0;

function addStepRow(text = '', estMinutes = '') {
  if (stepRowCount >= 10) return;
  stepRowCount++;
  const idx = stepRowCount;

  const row = document.createElement('div');
  row.className = 'step-row';
  row.dataset.rowIndex = String(idx);

  row.innerHTML = `
    <span class="step-num" aria-hidden="true">${idx}.</span>
    <input type="text"
           class="step-text-input"
           placeholder="Step description"
           maxlength="200"
           aria-label="Step ${idx} description"
           value="${_escAttr(text)}">
    <label class="est-label" for="step-est-${idx}">est&nbsp;min</label>
    <input type="number"
           class="step-est-input"
           id="step-est-${idx}"
           placeholder="opt"
           min="1"
           max="10080"
           step="1"
           aria-label="Step ${idx} estimated minutes (optional)"
           value="${_escAttr(String(estMinutes))}">
    <button type="button"
            class="btn-ghost remove-step-btn"
            aria-label="Remove step ${idx}"
            data-row-idx="${idx}">✕</button>
  `;

  row.querySelector('.remove-step-btn').addEventListener('click', () => {
    row.remove();
    _renumberStepRows();
  });

  stepRowsContainer.appendChild(row);
  _updateAddStepBtn();
}

function _renumberStepRows() {
  const rows = stepRowsContainer.querySelectorAll('.step-row');
  rows.forEach((row, i) => {
    const n = i + 1;
    row.dataset.rowIndex = String(n);
    const numEl = row.querySelector('.step-num');
    if (numEl) numEl.textContent = `${n}.`;
    const textInput = row.querySelector('.step-text-input');
    if (textInput) textInput.setAttribute('aria-label', `Step ${n} description`);
    const estInput = row.querySelector('.step-est-input');
    if (estInput) {
      estInput.id = `step-est-${n}`;
      estInput.setAttribute('aria-label', `Step ${n} estimated minutes (optional)`);
    }
    const label = row.querySelector('.est-label');
    if (label) label.setAttribute('for', `step-est-${n}`);
    const removeBtn = row.querySelector('.remove-step-btn');
    if (removeBtn) {
      removeBtn.setAttribute('aria-label', `Remove step ${n}`);
      removeBtn.dataset.rowIdx = String(n);
    }
  });
  stepRowCount = rows.length;
  _updateAddStepBtn();
}

function _updateAddStepBtn() {
  if (!addStepBtn) return;
  addStepBtn.disabled = stepRowCount >= 10;
  addStepBtn.title = stepRowCount >= 10 ? 'Maximum 10 steps' : '';
}

/** Read current step rows from the form. Returns array of {text, estMinutes}. */
function readStepRows() {
  const rows = stepRowsContainer.querySelectorAll('.step-row');
  return Array.from(rows).map(row => {
    const text = (row.querySelector('.step-text-input')?.value ?? '').trim();
    const estRaw = row.querySelector('.step-est-input')?.value ?? '';
    const est = estRaw === '' ? null : parseInt(estRaw, 10);
    return { text, estMinutes: est };
  });
}

// ── Form validation ───────────────────────────────────────────────────────────

function validateSetupForm() {
  const title = taskTitleInput?.value.trim() ?? '';
  if (!title) return 'Please enter a task title.';

  const deadlineVal = deadlineInput?.value ?? '';
  if (!deadlineVal) return 'Please choose a deadline date and time.';

  const deadlineMs = new Date(deadlineVal).getTime();
  if (!Number.isFinite(deadlineMs)) return 'The deadline date is not valid.';

  const nowMs = Date.now();
  if (deadlineMs <= nowMs) return 'The deadline must be in the future.';

  const steps = readStepRows();
  if (steps.length === 0) return 'Add at least one step.';

  for (let i = 0; i < steps.length; i++) {
    const { text, estMinutes } = steps[i];
    if (!text) return `Step ${i + 1} needs a description.`;
    if (estMinutes !== null) {
      if (!Number.isInteger(estMinutes) || estMinutes < 1 || estMinutes > 10080) {
        return `Step ${i + 1}: estimated minutes must be a whole number between 1 and 10080, or left blank.`;
      }
    }
  }

  return null; // valid
}

function showSetupError(msg) {
  if (!setupErrorEl) return;
  setupErrorEl.textContent = msg ?? '';
  setupErrorEl.hidden = !msg;
}

// ── Task creation ─────────────────────────────────────────────────────────────

function createTask(title, deadlineMs, stepDefs) {
  const nowMs = Date.now();
  return {
    id: uid(),
    title,
    createdAt: nowMs,
    startAt: nowMs,
    originalDeadlineAt: deadlineMs,
    deadlineAt: deadlineMs,
    completedAt: null,
    steps: stepDefs.map(({ text, estMinutes }) => ({
      id: uid(),
      text,
      estMinutes: estMinutes === null ? undefined : estMinutes,
      status: 'pending',
      completedAt: null,
      scopedOutAt: null,
    })),
    events: [],
  };
}

// ── Persistence helpers ───────────────────────────────────────────────────────

function saveCurrentState() {
  if (!currentTask) return;
  if (demoActive) return; // demo never writes to storage
  const store = {
    schemaVersion: 2,
    task: currentTask,
    preferences: { soundEnabled },
    visualHistory: prevVisual
      ? { prevPhase: prevVisual.prevPhase, prevVisualBand: prevVisual.prevVisualBand }
      : { prevPhase: null, prevVisualBand: 0 },
  };
  saveStore(store);
}

function savePreferences() {
  if (demoActive) return; // demo never writes to storage
  // Load current store to preserve task + visualHistory
  const loaded = loadStore();
  if (!loaded.ok) return;
  const updated = { ...loaded.data, preferences: { soundEnabled } };
  saveStore(updated);
}

// ── Step actions ──────────────────────────────────────────────────────────────

function completeStep(stepId) {
  if (!currentTask) return;
  const step = currentTask.steps.find(s => s.id === stepId);
  if (!step || step.status !== 'pending') return;
  step.status = 'completed';
  step.completedAt = _now();
  _appendEvent('step_completed', { stepId });
  _tickWithEvent('step_completed');
  saveCurrentState();
}

function reopenStep(stepId) {
  if (!currentTask) return;
  const step = currentTask.steps.find(s => s.id === stepId);
  if (!step || step.status !== 'completed') return;
  step.status = 'pending';
  step.completedAt = null;
  _appendEvent('step_reopened', { stepId });
  cancelRuneFlights();
  _tickWithEvent('step_reopened');
  saveCurrentState();
}

function scopeOutStep(stepId) {
  if (!currentTask) return;
  const step = currentTask.steps.find(s => s.id === stepId);
  if (!step || step.status === 'completed') return;
  if (!confirm(`Remove "${step.text}" from scope? This cannot be undone.`)) return;
  step.status = 'scoped_out';
  step.scopedOutAt = _now();
  _appendEvent('step_scoped_out', { stepId });
  _tickWithEvent('step_scoped_out');
  saveCurrentState();
}

function changeDeadline(newDeadlineMs) {
  if (!currentTask) return;
  if (!Number.isFinite(newDeadlineMs)) return;
  currentTask.deadlineAt = newDeadlineMs;
  _appendEvent('deadline_changed', { newDeadlineAt: newDeadlineMs });
  _tickWithEvent('deadline_changed');
  saveCurrentState();
}

function _appendEvent(type, data = {}) {
  if (!currentTask) return;
  currentTask.events.push({ type, ...data, at: _now() });
}

// ── Tick / risk loop ──────────────────────────────────────────────────────────

function _tickWithEvent(event) {
  if (!currentTask) return;
  const nowMs = _now();
  const risk = deriveRisk(currentTask, nowMs);

  // ── Overdue crossing detection ───────────────────────────────────────
  // Fires exactly once per task: when previous phase was not haunted and
  // current phase is haunted (R has just crossed 0).
  let resolvedEvent = event;
  if (
    event === 'tick' &&
    !overdueSignalled &&
    prevRisk &&
    prevRisk.phase !== 'haunted' &&
    risk.phase === 'haunted'
  ) {
    overdueSignalled = true;
    resolvedEvent = 'overdue_crossed';
    _appendEvent('overdue_crossed', {});
    announce('Deadline passed — the haunting begins.');
  }

  const visualState = deriveVisual(
    risk,
    prevVisual ? { prevPhase: prevVisual.prevPhase, prevVisualBand: prevVisual.prevVisualBand } : { prevPhase: null, prevVisualBand: 0 },
    resolvedEvent
  );

  // ── Phase transition announcement ────────────────────────────────────
  if (visualState.phaseTransition && event === 'tick') {
    const phaseLabel = {
      safe: 'Safe — you have plenty of time.',
      uneasy: 'Getting uneasy — time is tightening.',
      possessed: 'Possessed — work outpaces remaining time.',
      haunted: 'Haunted — deadline has passed.',
      purified: 'Purified — all steps complete!',
    }[risk.phase] ?? '';
    if (phaseLabel) announce(phaseLabel);
  }

  // ── Purified announcement ────────────────────────────────────────────
  if (visualState.finalRitual) {
    announce('All steps complete — the deadline is exorcised!');
    if (currentTask) {
      currentTask.completedAt = _now();
      _buildCompletionRecord();
      saveCurrentState();
    }
  }

  prevRisk = risk;

  // Save visual history only on change
  if (prevVisual && !demoActive) {
    saveVisualHistory(
      { prevPhase: prevVisual.prevPhase, prevVisualBand: prevVisual.prevVisualBand },
      { prevPhase: visualState.prevPhase, prevVisualBand: visualState.prevVisualBand }
    );
  }
  prevVisual = visualState;

  // ── Audio ────────────────────────────────────────────────────────────
  if (soundEnabled) {
    if (resolvedEvent === 'step_completed') {
      audioSynth.playSeal();
    }
    // Warn once when entering haunted phase (overdue crossing or tick transition)
    if (
      (resolvedEvent === 'overdue_crossed') ||
      (visualState.phaseTransition && risk.phase === 'haunted')
    ) {
      audioSynth.playWarn();
    }
    if (visualState.finalRitual) {
      audioSynth.playPurify();
    }
  }

  _render(risk, visualState);
}

function startTickLoop() {
  if (tickHandle) clearInterval(tickHandle);
  tickHandle = setInterval(() => _tickWithEvent('tick'), 1000);
}

function stopTickLoop() {
  if (tickHandle) {
    clearInterval(tickHandle);
    tickHandle = null;
  }
}

// ── Rendering ─────────────────────────────────────────────────────────────────

function _render(risk, visualState) {
  if (!currentTask) return;

  const completedStepIds = currentTask.steps
    .filter(s => s.status === 'completed')
    .sort((a, b) => (a.completedAt ?? 0) - (b.completedAt ?? 0))
    .map(s => s.id);

  // Apply atmosphere
  applyScene(risk, visualState, completedStepIds, currentTask.steps.length);

  // ── Countdown ────────────────────────────────────────────────────────
  const nowMs = _now();
  const msLeft = currentTask.deadlineAt - nowMs;
  if (countdownEl) {
    if (risk.phase === 'purified') {
      countdownEl.textContent = 'Done ✓';
    } else if (risk.status === 'scope-cleared') {
      countdownEl.textContent = '—';
    } else if (msLeft <= 0) {
      countdownEl.textContent = `+${formatDuration(-msLeft)} overdue`;
    } else {
      countdownEl.textContent = formatDuration(msLeft);
    }
  }

  // ── Risk line ────────────────────────────────────────────────────────
  if (riskLineEl) {
    riskLineEl.innerHTML = _buildRiskLine(risk);
  }

  // ── Next-step hint ────────────────────────────────────────────────────
  if (nextStepHint) {
    const nextStep = risk.nextStepId
      ? currentTask.steps.find(s => s.id === risk.nextStepId)
      : null;
    if (nextStep && risk.status === 'active') {
      nextStepHint.textContent = `Next: ${nextStep.text}`;
      nextStepHint.dataset.hidden = 'false';
    } else {
      nextStepHint.textContent = '';
      nextStepHint.dataset.hidden = 'true';
    }
  }

  // ── Steps list ────────────────────────────────────────────────────────
  _renderStepsList(risk);

  // ── Status / banner ───────────────────────────────────────────────────
  _renderBanner(risk);

  // ── Completion record visibility ──────────────────────────────────────
  if (completionRecord) {
    const show = risk.status === 'completed' && risk.phase === 'purified';
    completionRecord.hidden = !show;
  }
}

function _buildRiskLine(risk) {
  const { status, phase, riskMode, remainingMinutes, remainingWorkMinutes, deficitMinutes } = risk;

  if (status === 'scope-cleared') {
    return '<span>Scope cleared — no work completed.</span>';
  }
  if (status === 'completed' && phase === 'purified') {
    return '<span>All steps complete.</span>';
  }
  if (status === 'invalid' || status === 'empty') {
    return '';
  }

  const parts = [];

  // Remaining time
  if (remainingMinutes !== null && Number.isFinite(remainingMinutes)) {
    if (remainingMinutes <= 0) {
      parts.push(`<span class="deficit">Overdue by ${formatMinutes(-remainingMinutes)}</span>`);
    } else {
      parts.push(`${formatMinutes(remainingMinutes)} remaining`);
    }
  }

  // Remaining work
  if (riskMode === 'estimated' && remainingWorkMinutes !== null) {
    parts.push(`${formatMinutes(remainingWorkMinutes)} of work`);
  }

  // Deficit
  if (riskMode === 'estimated' && deficitMinutes !== null && deficitMinutes > 0) {
    parts.push(`<span class="deficit">${formatMinutes(deficitMinutes)} deficit</span>`);
  }

  // Deadline-only label
  const dlLabel = riskMode === 'deadline-only'
    ? ' <span class="risk-label deadline-only-label">Deadline-only reminder</span>'
    : '';

  return parts.join(' · ') + dlLabel;
}

function _renderStepsList(risk) {
  if (!stepsList || !currentTask) return;
  stepsList.innerHTML = '';

  currentTask.steps.forEach(step => {
    const li = document.createElement('li');
    li.className = 'step-item';
    li.dataset.stepId = step.id;
    if (step.status === 'completed')  li.classList.add('is-completed');
    if (step.status === 'scoped_out') li.classList.add('is-scoped-out');

    const estText = step.estMinutes ? ` (${formatMinutes(step.estMinutes)})` : '';
    const statusIcon = step.status === 'completed'
      ? '✓'
      : step.status === 'scoped_out'
      ? '✕'
      : '';

    li.innerHTML = `
      <span class="step-text" id="step-label-${_escAttr(step.id)}">${_escHtml(step.text)}</span>
      ${estText ? `<span class="step-est">${_escHtml(estText)}</span>` : ''}
      <span class="step-actions" role="group" aria-label="Actions for ${_escAttr(step.text)}">
      </span>
    `;

    // Add a visible status badge if scoped out or completed
    if (statusIcon) {
      const badge = document.createElement('span');
      badge.className = 'step-status-icon';
      badge.setAttribute('aria-hidden', 'true');
      badge.textContent = statusIcon;
      li.prepend(badge);
    }

    const actionsEl = li.querySelector('.step-actions');

    if (step.status === 'pending') {
      // Complete button
      const completeBtn = document.createElement('button');
      completeBtn.type = 'button';
      completeBtn.className = 'btn-ghost';
      completeBtn.setAttribute('aria-label', `Complete step: ${step.text}`);
      completeBtn.textContent = '✓ Done';
      completeBtn.addEventListener('click', () => completeStep(step.id));
      actionsEl.appendChild(completeBtn);

      // Scope out button (not available on completed)
      const scopeBtn = document.createElement('button');
      scopeBtn.type = 'button';
      scopeBtn.className = 'btn-danger-link';
      scopeBtn.setAttribute('aria-label', `Scope out step: ${step.text}`);
      scopeBtn.textContent = 'Scope out';
      scopeBtn.addEventListener('click', () => scopeOutStep(step.id));
      actionsEl.appendChild(scopeBtn);
    } else if (step.status === 'completed') {
      // Reopen button
      const reopenBtn = document.createElement('button');
      reopenBtn.type = 'button';
      reopenBtn.className = 'btn-ghost';
      reopenBtn.setAttribute('aria-label', `Reopen step: ${step.text}`);
      reopenBtn.textContent = 'Reopen';
      reopenBtn.addEventListener('click', () => reopenStep(step.id));
      actionsEl.appendChild(reopenBtn);
    }
    // scoped_out: no actions

    stepsList.appendChild(li);
  });
}

function _renderBanner(risk) {
  if (!bannerArea) return;
  const { status, phase } = risk;

  if (status === 'completed' && phase === 'purified') {
    bannerArea.textContent = '✨ The deadline is exorcised! ✨';
  } else if (status === 'scope-cleared') {
    bannerArea.textContent = 'Scope cleared — no work completed.';
  } else {
    bannerArea.textContent = '';
  }
}

// ── Completion record ─────────────────────────────────────────────────────────

function _buildCompletionRecord() {
  if (!completionRecord || !currentTask) return;

  const steps = currentTask.steps;
  const completedCount = steps.filter(s => s.status === 'completed').length;
  const scopedOutCount = steps.filter(s => s.status === 'scoped_out').length;
  const completedAt = currentTask.completedAt ?? _now();
  const deadlineChanged = currentTask.deadlineAt !== currentTask.originalDeadlineAt;
  const onTimeVsOriginal = completedAt <= currentTask.originalDeadlineAt;
  const onTimeVsFinal    = completedAt <= currentTask.deadlineAt;

  completionRecord.innerHTML = `
    <p class="record-title">Completion Record</p>
    <div class="record-row">
      <span class="record-label">Completed at</span>
      <span class="record-value">${formatDateTime(completedAt)}</span>
    </div>
    <div class="record-row">
      <span class="record-label">Original deadline</span>
      <span class="record-value">${formatDateTime(currentTask.originalDeadlineAt)}</span>
    </div>
    ${deadlineChanged ? `
    <div class="record-row">
      <span class="record-label">Final deadline</span>
      <span class="record-value">${formatDateTime(currentTask.deadlineAt)}</span>
    </div>` : ''}
    <div class="record-row">
      <span class="record-label">Steps completed</span>
      <span class="record-value">${completedCount}</span>
    </div>
    ${scopedOutCount > 0 ? `
    <div class="record-row">
      <span class="record-label">Steps scoped out</span>
      <span class="record-value">${scopedOutCount}</span>
    </div>` : ''}
    ${deadlineChanged ? `
    <div class="record-row">
      <span class="record-label">Deadline extended</span>
      <span class="record-value" style="color:var(--accent-danger)">Yes</span>
    </div>` : ''}
    <div class="record-row">
      <span class="record-label">vs original deadline</span>
      <span class="record-value ${onTimeVsOriginal ? 'on-time' : 'overdue'}">
        ${onTimeVsOriginal ? 'On time ✓' : 'Overdue'}
      </span>
    </div>
    ${deadlineChanged ? `
    <div class="record-row">
      <span class="record-label">vs final deadline</span>
      <span class="record-value ${onTimeVsFinal ? 'on-time' : 'overdue'}">
        ${onTimeVsFinal ? 'On time ✓' : 'Overdue'}
      </span>
    </div>` : ''}
  `;
}

// ── Show / hide sections ──────────────────────────────────────────────────────

function showSetup() {
  if (setupSection)  setupSection.hidden  = false;
  if (trackerSection) trackerSection.hidden = true;
  if (completionRecord) completionRecord.hidden = true;
  if (bannerArea) bannerArea.textContent = '';
}

function showTracker() {
  if (setupSection)  setupSection.hidden  = true;
  if (trackerSection) trackerSection.hidden = false;
  if (trackerTitle) trackerTitle.textContent = currentTask?.title ?? '';
}

// ── Start over ────────────────────────────────────────────────────────────────

function startOver() {
  stopTickLoop();
  currentTask = null;
  prevRisk = null;
  prevVisual = null;
  overdueSignalled = false;

  // Reset to default store (keep preferences)
  const store = defaultStore();
  store.preferences.soundEnabled = soundEnabled;
  saveStore(store);

  // Reset form
  if (taskTitleInput) taskTitleInput.value = '';
  if (deadlineInput)  deadlineInput.value  = '';
  stepRowsContainer.innerHTML = '';
  stepRowCount = 0;
  addStepRow(); // start with one empty row

  showSetupError(null);

  // Reset atmosphere
  if (appRoot) {
    appRoot.dataset.status     = '';
    appRoot.dataset.phase      = '';
    appRoot.dataset.visualBand = '0';
    appRoot.dataset.riskMode   = '';
    appRoot.style.setProperty('--haunt-intensity', '0');
  }

  cancelRuneFlights();
  showSetup();
  _tickWithEvent('task_reset');
}

// ── App init / restore ────────────────────────────────────────────────────────

function init() {
  // Load store
  const loaded = loadStore();

  if (!loaded.ok) {
    // Corrupt or schema mismatch — show notice, continue in memory
    if (storageNoticeEl) {
      storageNoticeEl.textContent =
        'Your saved data could not be read. Starting fresh — previous task was not lost (raw data preserved).';
      storageNoticeEl.hidden = false;
    }
    soundEnabled = false;
    _initSetupForm();
    showSetup();
    _tickWithEvent('init');
    return;
  }

  const data = loaded.data;
  soundEnabled = data.preferences?.soundEnabled ?? false;

  _updateSoundToggle();

  if (data.task) {
    currentTask = data.task;
    overdueSignalled = currentTask.events?.some(e => e.type === 'overdue_crossed') ?? false;

    // Restore visual history
    const vh = data.visualHistory;
    prevVisual = {
      prevPhase: vh.prevPhase,
      prevVisualBand: vh.prevVisualBand,
      // Remaining fields will be repopulated by next deriveVisual call
      visualBand: vh.prevVisualBand,
      intensity: 0,
      phaseTransition: false,
      stepPurifyFx: false,
      finalRitual: false,
    };

    showTracker();
    _buildCompletionRecord();
    startTickLoop();
    _tickWithEvent('restore');
  } else {
    _initSetupForm();
    showSetup();
    _tickWithEvent('init');
  }
}

function _initSetupForm() {
  stepRowsContainer.innerHTML = '';
  stepRowCount = 0;
  addStepRow(); // one empty row to start
}

// ── Event wiring ──────────────────────────────────────────────────────────────

// Add step button
addStepBtn?.addEventListener('click', () => addStepRow());

// Start button
startBtn?.addEventListener('click', () => {
  const errorMsg = validateSetupForm();
  if (errorMsg) {
    showSetupError(errorMsg);
    return;
  }
  showSetupError(null);

  const title    = taskTitleInput.value.trim();
  const deadline = new Date(deadlineInput.value).getTime();
  const steps    = readStepRows();

  currentTask = createTask(title, deadline, steps);
  overdueSignalled = false;
  prevRisk = null;
  prevVisual = null;

  saveCurrentState();
  showTracker();
  startTickLoop();
  _tickWithEvent('init');
});

// Start over button
startOverBtn?.addEventListener('click', () => {
  if (currentTask && !confirm('Start over? Your current task progress will be lost.')) return;
  startOver();
});

// Sound toggle
soundToggleBtn?.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  _updateSoundToggle();
  savePreferences();
  if (soundEnabled) {
    audioSynth.enable();
    announce('Sound enabled.');
  } else {
    audioSynth.disable();
    announce('Sound disabled.');
  }
});

// Demo toggle
demoToggleBtn?.addEventListener('click', () => {
  if (demoActive) {
    _exitDemo();
  } else {
    _enterDemo();
  }
});

// Deadline change
deadlineChangeBtn?.addEventListener('click', () => {
  const val = deadlineChangeInput?.value ?? '';
  if (!val) return;
  const ms = new Date(val).getTime();
  if (!Number.isFinite(ms)) {
    announce('Invalid date — deadline not changed.');
    return;
  }
  if (currentTask && ms <= currentTask.startAt) {
    announce('New deadline must be after the task start time.');
    return;
  }
  changeDeadline(ms);
  announce('Deadline updated.');
});

function _updateSoundToggle() {
  if (!soundToggleBtn) return;
  soundToggleBtn.textContent = soundEnabled ? '🔊 Sound on' : '🔇 Sound off';
  soundToggleBtn.setAttribute('aria-pressed', String(soundEnabled));
}

// ── Escape helpers ────────────────────────────────────────────────────────────

function _escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function _escAttr(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ── Demo mode ─────────────────────────────────────────────────────────────────

/**
 * Snapshot of the real session before demo mode started.
 * Used to restore the view on exit without touching storage.
 */
let _realTaskSnapshot = null;
let _realPrevRiskSnapshot = null;
let _realPrevVisualSnapshot = null;
let _realOverdueSignalledSnapshot = false;

/** Enter demo mode: suspend real task, switch to in-memory demo task. */
function _enterDemo() {
  if (demoActive) return;

  // Snapshot real session state (may be null if no task active)
  _realTaskSnapshot           = currentTask;
  _realPrevRiskSnapshot       = prevRisk;
  _realPrevVisualSnapshot     = prevVisual;
  _realOverdueSignalledSnapshot = overdueSignalled;

  // Create demo session
  demoSession = createDemoSession();
  demoActive  = true;

  // Swap active task to demo task
  currentTask     = demoSession.task;
  prevRisk        = null;
  prevVisual      = null;
  overdueSignalled = false;

  // Update demo toggle button label
  if (demoToggleBtn) {
    demoToggleBtn.textContent = '🧪 Exit demo';
    demoToggleBtn.setAttribute('aria-label', 'Exit demo mode');
    demoToggleBtn.disabled = false;
    demoToggleBtn.removeAttribute('title');
  }

  // Show tracker (the demo task)
  showTracker();
  _injectDemoUI();
  startTickLoop();
  _tickWithEvent('init');
  announce('Demo mode active. Simulated time.');
}

/** Exit demo mode: discard demo session, restore real task view. */
function _exitDemo() {
  if (!demoActive) return;

  demoActive   = false;
  demoSession  = null;

  // Restore real session
  currentTask     = _realTaskSnapshot;
  prevRisk        = _realPrevRiskSnapshot;
  prevVisual      = _realPrevVisualSnapshot;
  overdueSignalled = _realOverdueSignalledSnapshot;

  _realTaskSnapshot = null;
  _realPrevRiskSnapshot = null;
  _realPrevVisualSnapshot = null;

  // Update demo toggle button label
  if (demoToggleBtn) {
    demoToggleBtn.textContent = '🧪 Demo';
    demoToggleBtn.setAttribute('aria-label', 'Demo mode');
    demoToggleBtn.disabled = false;
    demoToggleBtn.removeAttribute('title');
  }

  // Remove demo UI elements
  _removeDemoUI();

  if (currentTask) {
    showTracker();
    startTickLoop();
    _tickWithEvent('restore');
    announce('Demo mode ended. Real task restored.');
  } else {
    stopTickLoop();
    showSetup();
    announce('Demo mode ended.');
  }
}

/**
 * Inject the demo label and time-advance controls into the tracker section.
 * These are purely in-DOM elements that live only during demo mode.
 */
function _injectDemoUI() {
  if (!trackerSection) return;

  // ── DEMO label ──────────────────────────────────────────────────────
  demoLabelEl = document.createElement('div');
  demoLabelEl.id = 'demo-label';
  demoLabelEl.setAttribute('aria-live', 'off');
  demoLabelEl.setAttribute('aria-label', 'Demo mode active — simulated time');
  demoLabelEl.textContent = 'DEMO · Simulated Time';
  demoLabelEl.style.cssText = [
    'display:inline-block',
    'padding:4px 10px',
    'margin-bottom:8px',
    'border-radius:4px',
    'font-size:0.75rem',
    'font-weight:700',
    'letter-spacing:0.08em',
    'background:var(--accent-warn, #c97b1a)',
    'color:#fff',
    'text-transform:uppercase',
  ].join(';');
  trackerSection.insertBefore(demoLabelEl, trackerSection.firstChild);

  // ── Demo time controls ───────────────────────────────────────────────
  demoControlsEl = document.createElement('div');
  demoControlsEl.id = 'demo-controls';
  demoControlsEl.setAttribute('aria-label', 'Demo time controls');
  demoControlsEl.style.cssText = [
    'display:flex',
    'gap:8px',
    'flex-wrap:wrap',
    'margin:12px 0 4px',
    'align-items:center',
  ].join(';');

  const labelSpan = document.createElement('span');
  labelSpan.textContent = 'Advance time:';
  labelSpan.style.cssText = 'font-size:0.8rem;color:var(--text-muted,#aaa);white-space:nowrap;';
  demoControlsEl.appendChild(labelSpan);

  // Scripted advance steps from R11:
  //   +33 min → R=12 (possessed, deficit 8)
  //   +13 min → R=-1 (haunted / overdue)
  for (const mins of [33, 13]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-secondary';
    btn.textContent = `+${mins} min`;
    btn.setAttribute('aria-label', `Advance simulated time by ${mins} minutes`);
    btn.style.cssText = 'min-height:44px;min-width:44px;';
    btn.addEventListener('click', () => _demoAdvance(mins));
    demoControlsEl.appendChild(btn);
  }

  // Insert demo controls after the next-step hint
  const afterEl = nextStepHint ?? stepsList;
  if (afterEl && afterEl.parentNode === trackerSection) {
    trackerSection.insertBefore(demoControlsEl, afterEl);
  } else {
    trackerSection.appendChild(demoControlsEl);
  }
}

/** Remove the injected demo UI elements. */
function _removeDemoUI() {
  demoLabelEl?.remove();
  demoLabelEl = null;
  demoControlsEl?.remove();
  demoControlsEl = null;
}

/**
 * Advance demo time by `minutes` and re-tick.
 * Step buttons in the tracker are reused unchanged (they call completeStep
 * which writes to currentTask, and currentTask is the demo task in memory).
 */
function _demoAdvance(minutes) {
  if (!demoActive || !demoSession) return;
  demoSession.clock.advanceBy(minutes);
  _tickWithEvent('tick');
}

// ── Override completeStep / reopenStep / scopeOutStep for demo ────────────────
// These already work correctly for demo because:
//   - currentTask points to the demo task object in memory
//   - saveCurrentState() is guarded by demoActive and returns early
// No changes needed to those functions.

// ── Bootstrap ─────────────────────────────────────────────────────────────────

init();
