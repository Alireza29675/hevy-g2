import type { HevyRoutine, HevyFolder, PreviousSessionSet } from './hevy';
import type { SessionState } from './session';
import {
  currentExercise,
  currentSet,
  currentTrack,
  isTimerBased,
  nextExerciseTitle,
  totalExerciseSetsLabel,
} from './session';

export type PhoneView =
  | { kind: 'setup'; error?: string; loading?: boolean }
  | { kind: 'picker'; routines: HevyRoutine[]; folders: HevyFolder[]; loading?: boolean; error?: string }
  | { kind: 'tutorial'; routine: HevyRoutine }
  | { kind: 'session'; session: SessionState; routine: HevyRoutine; last: PreviousSessionSet | null; elapsedSec: number }
  | { kind: 'done'; routine: HevyRoutine };

export type PhoneCallbacks = {
  onSaveApiKey: (key: string) => void;
  onPickRoutine: (routine: HevyRoutine) => void;
  onRefresh: () => void;
  onResetApiKey: () => void;
  onFinishWorkout: () => void;
  onAdvance: () => void;
  onBack: () => void;
  onReturnToPicker: () => void;
  onDismissTutorial: () => void;
};

const root = () => document.getElementById('app')!;

export function render(view: PhoneView, bridgeConnected: boolean, cb: PhoneCallbacks): void {
  const el = root();
  el.innerHTML = '';
  switch (view.kind) {
    case 'setup':
      el.appendChild(renderSetup(view, cb));
      break;
    case 'picker':
      el.appendChild(renderPicker(view, bridgeConnected, cb));
      break;
    case 'tutorial':
      el.appendChild(renderTutorial(view, cb));
      break;
    case 'session':
      el.appendChild(renderSession(view, cb));
      break;
    case 'done':
      el.appendChild(renderDone(view, cb));
      break;
  }
}

function renderTutorial(view: Extract<PhoneView, { kind: 'tutorial' }>, cb: PhoneCallbacks): HTMLElement {
  const wrap = div();

  const title = h1('How it works');
  const sub = div('subtitle');
  sub.textContent = `Before ${view.routine.title}, a quick primer.`;
  wrap.append(title, sub);

  const card = div('card');
  card.style.padding = '20px';
  card.innerHTML = `
    <div style="margin-bottom:18px;display:flex;align-items:flex-start;gap:12px">
      <div style="font-size:22px;line-height:1">👆</div>
      <div>
        <div style="font-weight:600;margin-bottom:2px">Single tap → complete a set</div>
        <div class="card-meta">After each set, tap the temple pad. The next exercise and target show up automatically.</div>
      </div>
    </div>
    <div style="margin-bottom:18px;display:flex;align-items:flex-start;gap:12px">
      <div style="font-size:22px;line-height:1">👆👆</div>
      <div>
        <div style="font-weight:600;margin-bottom:2px">Double tap → go back</div>
        <div class="card-meta">In a workout: back to routine list. On routine list: invokes the host exit dialog.</div>
      </div>
    </div>
    <div style="display:flex;align-items:flex-start;gap:12px">
      <div style="font-size:22px;line-height:1">⏱</div>
      <div>
        <div style="font-weight:600;margin-bottom:2px">Timer sets run a count-up</div>
        <div class="card-meta">Stretches and cardio warmups show a live clock. Tap when done.</div>
      </div>
    </div>
  `;
  wrap.appendChild(card);

  const note = div('card-meta');
  note.style.textAlign = 'center';
  note.style.margin = '10px 0 14px';
  note.textContent = 'You can also single-tap the glasses to start.';
  wrap.appendChild(note);

  const btn = document.createElement('button');
  btn.className = 'primary';
  btn.textContent = 'Got it — start workout';
  btn.addEventListener('click', cb.onDismissTutorial);
  wrap.appendChild(btn);

  const backBtn = document.createElement('button');
  backBtn.className = 'secondary';
  backBtn.textContent = '← Pick a different routine';
  backBtn.addEventListener('click', cb.onReturnToPicker);
  wrap.appendChild(backBtn);

  return wrap;
}

function renderSetup(view: Extract<PhoneView, { kind: 'setup' }>, cb: PhoneCallbacks): HTMLElement {
  const wrap = div();

  const title = h1('Hevy G2');
  const subtitle = div('subtitle');
  subtitle.textContent = 'Paste your Hevy API key to connect.';
  wrap.append(title, subtitle);

  if (view.error) {
    const err = div('error');
    err.textContent = view.error;
    wrap.appendChild(err);
  }

  const info = div('card');
  info.innerHTML =
    '<div class="card-meta">Get your API key at <strong>hevy.com/settings?developer</strong> (Pro only).<br/>The key stays on your phone.</div>';
  wrap.appendChild(info);

  const input = document.createElement('input');
  input.type = 'password';
  input.placeholder = 'Hevy API key';
  input.autocomplete = 'off';
  input.spellcheck = false;
  wrap.appendChild(input);

  const btn = document.createElement('button');
  btn.className = 'primary';
  btn.textContent = view.loading ? 'Connecting…' : 'Connect';
  btn.disabled = !!view.loading;
  btn.addEventListener('click', () => {
    const v = input.value.trim();
    if (v) cb.onSaveApiKey(v);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') btn.click();
  });
  wrap.appendChild(btn);

  return wrap;
}

function renderPicker(
  view: Extract<PhoneView, { kind: 'picker' }>,
  bridgeConnected: boolean,
  cb: PhoneCallbacks,
): HTMLElement {
  const wrap = div();

  const topbar = div('topbar');
  const title = h1('Pick a routine');
  topbar.appendChild(title);
  const spacer = div('spacer');
  topbar.appendChild(spacer);
  const refreshBtn = document.createElement('button');
  refreshBtn.className = 'icon-button';
  refreshBtn.textContent = '↻';
  refreshBtn.title = 'Refresh';
  refreshBtn.addEventListener('click', cb.onRefresh);
  topbar.appendChild(refreshBtn);
  const resetBtn = document.createElement('button');
  resetBtn.className = 'icon-button';
  resetBtn.textContent = 'Reset key';
  resetBtn.addEventListener('click', cb.onResetApiKey);
  topbar.appendChild(resetBtn);
  wrap.appendChild(topbar);

  if (view.error) {
    const err = div('error');
    err.textContent = view.error;
    wrap.appendChild(err);
  }

  if (view.loading) {
    const loading = div('loading');
    loading.textContent = 'Loading routines…';
    wrap.appendChild(loading);
    appendConnectedBanner(wrap, bridgeConnected);
    return wrap;
  }

  if (view.routines.length === 0) {
    const empty = div('empty');
    empty.textContent = 'No routines found. Create one in the Hevy app, then refresh.';
    wrap.appendChild(empty);
    appendConnectedBanner(wrap, bridgeConnected);
    return wrap;
  }

  const byFolder = new Map<number | null, HevyRoutine[]>();
  for (const r of view.routines) {
    const key = r.folder_id ?? null;
    if (!byFolder.has(key)) byFolder.set(key, []);
    byFolder.get(key)!.push(r);
  }

  const folderOrder: (number | null)[] = [
    ...view.folders.sort((a, b) => a.index - b.index).map((f) => f.id as number | null),
    null,
  ];

  for (const folderId of folderOrder) {
    const routines = byFolder.get(folderId);
    if (!routines || routines.length === 0) continue;

    const section = div('section');
    const label = div('section-label');
    label.textContent =
      folderId === null
        ? 'Unfiled'
        : view.folders.find((f) => f.id === folderId)?.title ?? 'Folder';
    section.appendChild(label);

    for (const r of routines) {
      const btn = document.createElement('button');
      btn.className = 'card-button';
      const t = div('card-title');
      t.textContent = r.title;
      const m = div('card-meta');
      m.textContent = describeRoutine(r);
      btn.append(t, m);
      btn.addEventListener('click', () => cb.onPickRoutine(r));
      section.appendChild(btn);
    }
    wrap.appendChild(section);
  }

  appendConnectedBanner(wrap, bridgeConnected);
  return wrap;
}

function describeRoutine(r: HevyRoutine): string {
  const exCount = r.exercises.length;
  const setCount = r.exercises.reduce((a, e) => a + e.sets.length, 0);
  const supersetGroups = new Set<number>();
  for (const e of r.exercises) if (e.superset_id != null) supersetGroups.add(e.superset_id);
  const parts = [
    `${exCount} exercise${exCount === 1 ? '' : 's'}`,
    `${setCount} set${setCount === 1 ? '' : 's'}`,
  ];
  if (supersetGroups.size > 0) parts.push(`${supersetGroups.size} superset${supersetGroups.size === 1 ? '' : 's'}`);
  return parts.join(' · ');
}

function renderSession(view: Extract<PhoneView, { kind: 'session' }>, cb: PhoneCallbacks): HTMLElement {
  const wrap = div();
  const s = view.session;
  const r = view.routine;

  const header = div('workout-header');
  const ht = div('workout-title');
  ht.textContent = r.title;
  header.appendChild(ht);
  const overall = div('workout-overall');
  overall.textContent = `Progress: ${s.trackIndex + 1} / ${s.tracks.length}`;
  header.appendChild(overall);
  wrap.appendChild(header);

  const ex = currentExercise(s);
  const set = currentSet(s);
  const track = currentTrack(s);
  if (ex && set && track) {
    const card = div('active-exercise');
    const label = div('label');
    label.textContent = track.supersetId !== null ? `SUPERSET ${supersetLetter(track.supersetId)}` : 'CURRENT';
    card.appendChild(label);

    if (track.supersetId !== null) {
      const badge = div('superset-badge');
      const round = (track.supersetRound ?? 0) + 1;
      const totalRounds = track.supersetTotalRounds ?? 1;
      const nextTitle = nextExerciseTitle(s);
      badge.textContent = nextTitle
        ? `Round ${round}/${totalRounds} · Next: ${nextTitle}`
        : `Round ${round}/${totalRounds}`;
      card.appendChild(badge);
    }

    const exTitle = div('title');
    exTitle.textContent = ex.title;
    card.appendChild(exTitle);

    const { setNo, total } = totalExerciseSetsLabel(s);
    const target = div('target');
    target.textContent = `Set ${setNo}/${total}  ·  ${formatTarget(set)}`;
    card.appendChild(target);

    if (isTimerBased(set)) {
      const clock = div('rep-count');
      clock.style.fontSize = '34px';
      clock.style.fontWeight = '700';
      clock.style.color = 'var(--accent)';
      clock.style.letterSpacing = '0.03em';
      clock.style.margin = '8px 0 4px';
      clock.textContent = formatClock(view.elapsedSec);
      card.appendChild(clock);
    }

    if (view.last) {
      const lastStr = formatLast(view.last);
      if (lastStr) {
        const lastLine = div('card-meta');
        lastLine.style.marginTop = '10px';
        lastLine.innerHTML = `<strong style="color:var(--muted)">Last:</strong> ${lastStr}`;
        card.appendChild(lastLine);
      }
    }

    if (ex.notes) {
      const notes = div('card-meta');
      notes.style.marginTop = '10px';
      notes.textContent = ex.notes;
      card.appendChild(notes);
    }

    wrap.appendChild(card);

    const controls = div();
    const advBtn = document.createElement('button');
    advBtn.className = 'primary';
    advBtn.textContent = isTimerBased(set) ? 'Stop · next' : 'Done · next';
    advBtn.addEventListener('click', cb.onAdvance);
    controls.appendChild(advBtn);

    const backBtn = document.createElement('button');
    backBtn.className = 'secondary';
    backBtn.textContent = '← Back';
    backBtn.addEventListener('click', cb.onBack);
    controls.appendChild(backBtn);

    wrap.appendChild(controls);
  }

  const list = div('card');
  const listLabel = div('section-label');
  listLabel.textContent = 'Routine';
  listLabel.style.marginBottom = '10px';
  list.appendChild(listLabel);

  const seenExercises = new Map<number, { doneSets: number; totalSets: number; isActive: boolean }>();
  for (let i = 0; i < s.tracks.length; i++) {
    const t = s.tracks[i];
    const isPast = i < s.trackIndex;
    const isActive = i === s.trackIndex && !s.done;
    const prev = seenExercises.get(t.exerciseIndex) ?? { doneSets: 0, totalSets: s.exercises[t.exerciseIndex].sets.length, isActive: false };
    if (isPast) prev.doneSets++;
    if (isActive) prev.isActive = true;
    seenExercises.set(t.exerciseIndex, prev);
  }

  for (let i = 0; i < s.exercises.length; i++) {
    const stats = seenExercises.get(i) ?? { doneSets: 0, totalSets: s.exercises[i].sets.length, isActive: false };
    const isDone = stats.doneSets >= stats.totalSets;
    const row = div('exercise-row' + (isDone ? ' done' : '') + (stats.isActive ? ' active' : ''));
    const dot = div('ex-dot');
    row.appendChild(dot);
    const t = div('ex-title');
    t.textContent = s.exercises[i].title;
    row.appendChild(t);
    const setsEl = div('ex-sets');
    setsEl.textContent = `${stats.doneSets}/${stats.totalSets}`;
    row.appendChild(setsEl);
    list.appendChild(row);
  }
  wrap.appendChild(list);

  const finishBtn = document.createElement('button');
  finishBtn.className = 'danger';
  finishBtn.textContent = 'Finish workout';
  finishBtn.addEventListener('click', cb.onFinishWorkout);
  wrap.appendChild(finishBtn);

  return wrap;
}

function renderDone(view: Extract<PhoneView, { kind: 'done' }>, cb: PhoneCallbacks): HTMLElement {
  const wrap = div();
  const title = h1('★ Workout done');
  const sub = div('subtitle');
  sub.textContent = view.routine.title;
  wrap.append(title, sub);

  const card = div('card');
  card.innerHTML = '<div class="card-title">Nice work!</div><div class="card-meta">Every set logged on your glasses.</div>';
  wrap.appendChild(card);

  const btn = document.createElement('button');
  btn.className = 'primary';
  btn.textContent = 'Pick another routine';
  btn.addEventListener('click', cb.onReturnToPicker);
  wrap.appendChild(btn);

  return wrap;
}

function appendConnectedBanner(wrap: HTMLElement, connected: boolean): void {
  const banner = div('connected-banner' + (connected ? ' connected' : ''));
  const pill = document.createElement('span');
  pill.className = 'pill';
  pill.innerHTML = '<span class="dot"></span>' + (connected ? 'Glasses connected' : 'Glasses not connected');
  banner.appendChild(pill);
  wrap.appendChild(banner);
}

function div(className?: string): HTMLDivElement {
  const el = document.createElement('div');
  if (className) el.className = className;
  return el;
}

function h1(text: string): HTMLHeadingElement {
  const el = document.createElement('h1');
  el.textContent = text;
  return el;
}

function supersetLetter(id: number): string {
  return String.fromCharCode(65 + (id % 26));
}

function formatTarget(set: {
  weight_kg: number | null;
  reps: number | null;
  duration_seconds: number | null;
  distance_meters: number | null;
  type: string;
}): string {
  if (set.weight_kg != null && set.reps != null) {
    return `${formatNum(set.weight_kg)} kg × ${set.reps} reps`;
  }
  if (set.reps != null) return `${set.reps} reps`;
  if (set.duration_seconds != null && set.distance_meters != null) {
    return `${formatDuration(set.duration_seconds)} · ${formatDistance(set.distance_meters)}`;
  }
  if (set.duration_seconds != null) return formatDuration(set.duration_seconds);
  if (set.distance_meters != null) return formatDistance(set.distance_meters);
  return set.type === 'warmup' ? 'Warm-up' : 'One set';
}

function formatLast(last: PreviousSessionSet): string | null {
  if (last.weight_kg != null && last.reps != null) return `${formatNum(last.weight_kg)} kg × ${last.reps}`;
  if (last.reps != null) return `${last.reps} reps`;
  if (last.duration_seconds != null && last.distance_meters != null) {
    return `${formatDuration(last.duration_seconds)} · ${formatDistance(last.distance_meters)}`;
  }
  if (last.duration_seconds != null) return formatDuration(last.duration_seconds);
  if (last.distance_meters != null) return formatDistance(last.distance_meters);
  return null;
}

function formatNum(n: number): string {
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(1);
}

function formatDuration(seconds: number): string {
  if (seconds >= 60) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return s === 0 ? `${m} min` : `${m}m ${s}s`;
  }
  return `${seconds}s`;
}

function formatDistance(m: number): string {
  if (m >= 1000) return `${(m / 1000).toFixed(m % 1000 === 0 ? 0 : 1)} km`;
  return `${m} m`;
}

function formatClock(totalSec: number): string {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
