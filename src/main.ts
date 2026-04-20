import {
  waitForEvenAppBridge,
  OsEventTypeList,
  type EvenAppBridge,
  type EvenHubEvent,
} from '@evenrealities/even_hub_sdk';

import {
  fetchAllFolders,
  fetchAllRoutines,
  fetchExerciseHistory,
  verifyApiKey,
  buildPreviousSessionBySet,
  type HevyFolder,
  type HevyRoutine,
  type PreviousSessionSet,
} from './hevy';
import {
  advance,
  createSession,
  currentExercise,
  currentTrack,
  goBack,
  isTimerBased,
  currentSet,
  type SessionState,
} from './session';
import { getItem, initStorage, setItem, clearItem } from './storage';
import { ensureStartupPage, renderGlasses, type GlassesView } from './glasses';
import { render as renderPhone, type PhoneView } from './phone';

type AppRoute =
  | { kind: 'setup'; error?: string; loading?: boolean }
  | { kind: 'picker'; loading?: boolean; error?: string }
  | { kind: 'tutorial'; routine: HevyRoutine }
  | { kind: 'session'; routine: HevyRoutine; session: SessionState }
  | { kind: 'done'; routine: HevyRoutine };

type HistoryByTemplate = Map<string, Map<number, PreviousSessionSet>>;

const state = {
  bridge: null as EvenAppBridge | null,
  bridgeReady: false,
  route: { kind: 'setup' } as AppRoute,
  routines: [] as HevyRoutine[],
  folders: [] as HevyFolder[],
  history: new Map() as HistoryByTemplate,
  timerHandle: null as ReturnType<typeof setInterval> | null,
};

function resolveEventType(event: EvenHubEvent): OsEventTypeList | undefined {
  const jd = ((event as { jsonData?: Record<string, unknown> }).jsonData ?? {}) as Record<string, unknown>;
  const raw =
    event.listEvent?.eventType ??
    event.textEvent?.eventType ??
    event.sysEvent?.eventType ??
    jd.eventType ??
    jd.event_type ??
    jd.type;
  if (typeof raw === 'number') {
    switch (raw) {
      case 0: return OsEventTypeList.CLICK_EVENT;
      case 1: return OsEventTypeList.SCROLL_TOP_EVENT;
      case 2: return OsEventTypeList.SCROLL_BOTTOM_EVENT;
      case 3: return OsEventTypeList.DOUBLE_CLICK_EVENT;
    }
  }
  if (typeof raw === 'string') {
    const v = raw.toUpperCase();
    if (v.includes('DOUBLE')) return OsEventTypeList.DOUBLE_CLICK_EVENT;
    if (v.includes('CLICK')) return OsEventTypeList.CLICK_EVENT;
    if (v.includes('SCROLL_TOP') || v.includes('UP')) return OsEventTypeList.SCROLL_TOP_EVENT;
    if (v.includes('SCROLL_BOTTOM') || v.includes('DOWN')) return OsEventTypeList.SCROLL_BOTTOM_EVENT;
  }
  if (event.listEvent || event.textEvent || event.sysEvent) return OsEventTypeList.CLICK_EVENT;
  return undefined;
}

function getLastSet(session: SessionState): PreviousSessionSet | null {
  const track = currentTrack(session);
  const ex = currentExercise(session);
  if (!track || !ex) return null;
  const byExercise = state.history.get(ex.exercise_template_id);
  if (!byExercise) return null;
  return byExercise.get(track.setIndex) ?? null;
}

function getElapsedSec(session: SessionState): number {
  return Math.max(0, Math.floor((Date.now() - session.trackStartedAt) / 1000));
}

function toPhoneView(route: AppRoute): PhoneView {
  switch (route.kind) {
    case 'setup':
      return { kind: 'setup', error: route.error, loading: route.loading };
    case 'picker':
      return {
        kind: 'picker',
        routines: state.routines,
        folders: state.folders,
        loading: route.loading,
        error: route.error,
      };
    case 'tutorial':
      return { kind: 'tutorial', routine: route.routine };
    case 'session':
      return {
        kind: 'session',
        session: route.session,
        routine: route.routine,
        last: getLastSet(route.session),
        elapsedSec: getElapsedSec(route.session),
      };
    case 'done':
      return { kind: 'done', routine: route.routine };
  }
}

function toGlassesView(route: AppRoute): GlassesView {
  switch (route.kind) {
    case 'setup':
      return { kind: 'idle' };
    case 'picker':
      if (route.loading) return { kind: 'loading' };
      if (route.error) return { kind: 'error', message: route.error };
      return { kind: 'idle' };
    case 'tutorial':
      return { kind: 'tutorial' };
    case 'session':
      return {
        kind: 'session',
        session: route.session,
        last: getLastSet(route.session),
        elapsedSec: getElapsedSec(route.session),
      };
    case 'done':
      return { kind: 'done', routineTitle: route.routine.title };
  }
}

const callbacks = {
  onSaveApiKey: async (key: string) => {
    await setRoute({ kind: 'setup', loading: true });
    const ok = await verifyApiKey(key);
    if (!ok) {
      await setRoute({ kind: 'setup', error: 'That key was rejected. Check your Hevy Pro settings.' });
      return;
    }
    await setItem('hevy_api_key', key);
    await loadRoutinesAndGoToPicker();
  },
  onPickRoutine: async (routine: HevyRoutine) => {
    const session = createSession(routine);
    if (session.tracks.length === 0) {
      await setRoute({ kind: 'picker', error: 'That routine has no sets yet.' });
      return;
    }
    prefetchHistoryForRoutine(routine).catch((err) => console.warn('history prefetch', err));
    if (getItem('tutorial_seen') !== 'yes') {
      await setRoute({ kind: 'tutorial', routine });
      return;
    }
    await setRoute({ kind: 'session', routine, session });
  },
  onDismissTutorial: async () => {
    if (state.route.kind !== 'tutorial') return;
    await setItem('tutorial_seen', 'yes');
    const routine = state.route.routine;
    const session = createSession(routine);
    await setRoute({ kind: 'session', routine, session });
  },
  onRefresh: loadRoutinesAndGoToPicker,
  onResetApiKey: async () => {
    await clearItem('hevy_api_key');
    state.routines = [];
    state.folders = [];
    state.history.clear();
    await setRoute({ kind: 'setup' });
  },
  onFinishWorkout: async () => {
    if (state.route.kind !== 'session') return;
    await setRoute({ kind: 'done', routine: state.route.routine });
  },
  onAdvance: async () => {
    if (state.route.kind !== 'session') return;
    const next = advance(state.route.session);
    if (next.done) {
      await setRoute({ kind: 'done', routine: state.route.routine });
    } else {
      await setRoute({ kind: 'session', routine: state.route.routine, session: next });
    }
  },
  onBack: async () => {
    if (state.route.kind !== 'session') return;
    const next = goBack(state.route.session);
    await setRoute({ kind: 'session', routine: state.route.routine, session: next });
  },
  onReturnToPicker: async () => {
    await setRoute({ kind: 'picker' });
  },
};

async function setRoute(route: AppRoute): Promise<void> {
  state.route = route;
  stopTimerLoop();
  renderPhone(toPhoneView(route), state.bridgeReady, callbacks);
  if (state.bridge) {
    await renderGlasses(state.bridge, toGlassesView(route));
  }
  maybeStartTimerLoop();
}

function maybeStartTimerLoop(): void {
  if (state.route.kind !== 'session') return;
  const set = currentSet(state.route.session);
  if (!isTimerBased(set)) return;
  state.timerHandle = setInterval(() => {
    if (state.route.kind !== 'session') {
      stopTimerLoop();
      return;
    }
    // Re-render the phone + glasses with updated elapsed.
    renderPhone(toPhoneView(state.route), state.bridgeReady, callbacks);
    if (state.bridge) {
      void renderGlasses(state.bridge, toGlassesView(state.route));
    }
  }, 1000);
}

function stopTimerLoop(): void {
  if (state.timerHandle) {
    clearInterval(state.timerHandle);
    state.timerHandle = null;
  }
}

async function prefetchHistoryForRoutine(routine: HevyRoutine): Promise<void> {
  const key = getItem('hevy_api_key');
  if (!key) return;
  const uniqueIds = new Set<string>();
  for (const ex of routine.exercises) uniqueIds.add(ex.exercise_template_id);
  await Promise.all(
    Array.from(uniqueIds).map(async (id) => {
      if (state.history.has(id)) return;
      const entries = await fetchExerciseHistory(key, id);
      state.history.set(id, buildPreviousSessionBySet(entries));
      if (state.route.kind === 'session') {
        renderPhone(toPhoneView(state.route), state.bridgeReady, callbacks);
        if (state.bridge) void renderGlasses(state.bridge, toGlassesView(state.route));
      }
    }),
  );
}

async function loadRoutinesAndGoToPicker(): Promise<void> {
  const key = getItem('hevy_api_key');
  if (!key) {
    await setRoute({ kind: 'setup' });
    return;
  }
  await setRoute({ kind: 'picker', loading: true });
  try {
    const [routines, folders] = await Promise.all([fetchAllRoutines(key), fetchAllFolders(key)]);
    state.routines = routines;
    state.folders = folders;
    await setRoute({ kind: 'picker' });
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).slice(0, 120);
    await setRoute({ kind: 'picker', error: msg });
  }
}

async function handleClickEvent(): Promise<void> {
  if (state.route.kind === 'tutorial') {
    await callbacks.onDismissTutorial();
    return;
  }
  if (state.route.kind !== 'session') return;
  await callbacks.onAdvance();
}

async function handleDoubleClickEvent(): Promise<void> {
  if (
    state.route.kind === 'session' ||
    state.route.kind === 'tutorial' ||
    state.route.kind === 'done'
  ) {
    await setRoute({ kind: 'picker' });
    return;
  }
  if (state.bridge) {
    await state.bridge.shutDownPageContainer(1);
  }
}

async function boot(): Promise<void> {
  const bridge = await waitForBridgeOrTimeout(3000);
  state.bridge = bridge;
  state.bridgeReady = !!bridge;

  await initStorage(bridge);

  // Dev URL hooks — useful for screenshots/debugging:
  //   ?reset=tutorial  → forget onboarding was seen
  //   ?reset=all       → also forget API key
  //   ?autopick=<str>  → after boot, auto-pick the first routine whose title includes <str> (case-insensitive)
  const params = new URLSearchParams(window.location.search);
  const reset = params.get('reset');
  if (reset === 'tutorial' || reset === 'all') await clearItem('tutorial_seen');
  if (reset === 'all') await clearItem('hevy_api_key');

  if (bridge) {
    await ensureStartupPage(bridge, 'Hevy G2', 'Loading…');
    bridge.onEvenHubEvent(async (event) => {
      const et = resolveEventType(event);
      if (et === OsEventTypeList.CLICK_EVENT) await handleClickEvent();
      else if (et === OsEventTypeList.DOUBLE_CLICK_EVENT) await handleDoubleClickEvent();
    });
  }

  if (getItem('hevy_api_key')) {
    await loadRoutinesAndGoToPicker();
  } else {
    await setRoute({ kind: 'setup' });
  }

  const autoPick = params.get('autopick');
  if (autoPick && state.route.kind === 'picker') {
    const needle = autoPick.toLowerCase();
    const match = state.routines.find((r) => r.title.toLowerCase().includes(needle));
    if (match) await callbacks.onPickRoutine(match);
  }
}

async function waitForBridgeOrTimeout(ms: number): Promise<EvenAppBridge | null> {
  return Promise.race([
    waitForEvenAppBridge(),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

boot().catch((err) => {
  console.error('[hevy-g2] boot failed', err);
  const app = document.getElementById('app');
  if (app) {
    app.innerHTML = `<div class="error">Boot failed: ${String(err?.message ?? err)}</div>`;
  }
});

if (import.meta.hot) {
  import.meta.hot.accept(() => window.location.reload());
}
