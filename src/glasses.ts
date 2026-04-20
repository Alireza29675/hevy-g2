import {
  TextContainerProperty,
  CreateStartUpPageContainer,
  RebuildPageContainer,
  TextContainerUpgrade,
  type EvenAppBridge,
} from '@evenrealities/even_hub_sdk';
import {
  currentExercise,
  currentSet,
  currentTrack,
  isTimerBased,
  nextExerciseTitle,
  totalExerciseSetsLabel,
  type SessionState,
} from './session';
import type { PreviousSessionSet } from './hevy';

const DISPLAY_W = 576;
const DISPLAY_H = 288;
const HEADER_H = 40;

const C_HEADER = { id: 1, name: 'header' } as const;
const C_CONTENT = { id: 2, name: 'content' } as const;

const STARTUP_KEY = '__hevyg2Startup';
declare global {
  interface Window {
    [STARTUP_KEY]?: boolean;
  }
}

let renderInFlight = false;
let pendingHeader: string | null = null;
let pendingContent: string | null = null;

async function safeUpgrade(
  bridge: EvenAppBridge,
  header: string,
  content: string,
): Promise<void> {
  if (renderInFlight) {
    pendingHeader = header;
    pendingContent = content;
    return;
  }
  renderInFlight = true;
  try {
    await bridge.textContainerUpgrade(
      new TextContainerUpgrade({
        containerID: C_HEADER.id,
        containerName: C_HEADER.name,
        content: header,
        contentOffset: 0,
        contentLength: 2000,
      }),
    );
    await bridge.textContainerUpgrade(
      new TextContainerUpgrade({
        containerID: C_CONTENT.id,
        containerName: C_CONTENT.name,
        content: content,
        contentOffset: 0,
        contentLength: 2000,
      }),
    );
  } finally {
    renderInFlight = false;
    if (pendingHeader !== null && pendingContent !== null) {
      const h = pendingHeader;
      const c = pendingContent;
      pendingHeader = null;
      pendingContent = null;
      await safeUpgrade(bridge, h, c);
    }
  }
}

function buildPageConfig(headerText: string, contentText: string) {
  return {
    containerTotalNum: 2,
    textObject: [
      new TextContainerProperty({
        containerID: C_HEADER.id,
        containerName: C_HEADER.name,
        xPosition: 0,
        yPosition: 0,
        width: DISPLAY_W,
        height: HEADER_H,
        isEventCapture: 0,
        content: headerText,
        borderWidth: 0,
        paddingLength: 4,
      }),
      new TextContainerProperty({
        containerID: C_CONTENT.id,
        containerName: C_CONTENT.name,
        xPosition: 0,
        yPosition: HEADER_H,
        width: DISPLAY_W,
        height: DISPLAY_H - HEADER_H,
        isEventCapture: 1,
        content: contentText,
        borderWidth: 0,
        paddingLength: 8,
      }),
    ],
  };
}

export async function ensureStartupPage(
  bridge: EvenAppBridge,
  headerText: string,
  contentText: string,
): Promise<void> {
  const cfg = buildPageConfig(headerText, contentText);
  if (!window[STARTUP_KEY]) {
    const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(cfg));
    window[STARTUP_KEY] = true;
    if (result === 0) return;
  }
  await bridge.rebuildPageContainer(new RebuildPageContainer(cfg));
}

export async function renderGlasses(bridge: EvenAppBridge, view: GlassesView): Promise<void> {
  const { header, content } = formatView(view);
  await safeUpgrade(bridge, header, content);
}

export type GlassesView =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'tutorial' }
  | { kind: 'session'; session: SessionState; last?: PreviousSessionSet | null; elapsedSec?: number }
  | { kind: 'done'; routineTitle: string };

function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  return s.slice(0, max - 1).trimEnd() + '…';
}

function formatView(v: GlassesView): { header: string; content: string } {
  switch (v.kind) {
    case 'idle':
      return {
        header: 'Hevy G2',
        content: '\n\n   Pick a routine on your phone\n   to begin.',
      };
    case 'loading':
      return {
        header: 'Hevy G2',
        content: '\n\n   Loading…',
      };
    case 'error':
      return {
        header: 'Hevy G2 · error',
        content: '\n\n   ' + truncate(v.message, 60),
      };
    case 'tutorial':
      return {
        header: 'How it works',
        content:
          '\n\n   Single tap  →  complete a set' +
          '\n   Double tap  →  go back' +
          '\n\n   Tap to start.',
      };
    case 'done':
      return {
        header: '★ Workout done',
        content:
          '\n\n   ' +
          truncate(v.routineTitle, 40) +
          '\n\n   Nice work.\n   Double-tap to return.',
      };
    case 'session':
      return formatSessionView(v.session, v.last ?? null, v.elapsedSec ?? 0);
  }
}

function formatSessionView(
  s: SessionState,
  last: PreviousSessionSet | null,
  elapsedSec: number,
): { header: string; content: string } {
  const ex = currentExercise(s);
  const set = currentSet(s);
  const track = currentTrack(s);
  if (!ex || !set || !track) {
    return { header: 'Hevy G2', content: '\n\n   No exercise.' };
  }

  const { setNo, total } = totalExerciseSetsLabel(s);
  const header = truncate(ex.title, 32);

  const lines: string[] = [];
  lines.push('');

  const setLabel = `Set ${setNo}/${total}`;
  const target = formatTarget(set);
  lines.push(`   ${setLabel}   ·   ${target}`);

  if (isTimerBased(set)) {
    lines.push('');
    lines.push(`   ${formatClock(elapsedSec)}`);
  }

  const lastStr = formatLast(last);
  if (lastStr) {
    lines.push('');
    lines.push(`   Last: ${lastStr}`);
  }

  if (track.supersetId !== null) {
    lines.push('');
    lines.push(formatSupersetLine(s, track));
  }

  return { header, content: lines.join('\n') };
}

function formatSupersetLine(s: SessionState, track: NonNullable<ReturnType<typeof currentTrack>>): string {
  const letter = supersetLetter(track.supersetId!);
  const round = (track.supersetRound ?? 0) + 1;
  const totalRounds = track.supersetTotalRounds ?? 1;
  const nextTitle = nextExerciseTitle(s);
  const nextPart = nextTitle ? `  ·  Next: ${truncate(nextTitle, 20)}` : '';
  return `   Superset ${letter}  ·  Round ${round}/${totalRounds}${nextPart}`;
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
    return `${formatNum(set.weight_kg)} kg × ${set.reps}`;
  }
  if (set.reps != null) return `${set.reps} reps`;
  if (set.duration_seconds != null && set.distance_meters != null) {
    return `${formatDuration(set.duration_seconds)}  ·  ${formatDistance(set.distance_meters)}`;
  }
  if (set.duration_seconds != null) return formatDuration(set.duration_seconds);
  if (set.distance_meters != null) return formatDistance(set.distance_meters);
  return set.type === 'warmup' ? 'Warm-up' : 'One set';
}

function formatLast(last: PreviousSessionSet | null): string | null {
  if (!last) return null;
  if (last.weight_kg != null && last.reps != null) return `${formatNum(last.weight_kg)} kg × ${last.reps}`;
  if (last.reps != null) return `${last.reps} reps`;
  if (last.duration_seconds != null && last.distance_meters != null) {
    return `${formatDuration(last.duration_seconds)}  ·  ${formatDistance(last.distance_meters)}`;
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
