import {
  waitForEvenAppBridge,
  TextContainerProperty,
  CreateStartUpPageContainer,
  RebuildPageContainer,
  TextContainerUpgrade,
  OsEventTypeList,
  type EvenAppBridge,
  type EvenHubEvent,
} from '@evenrealities/even_hub_sdk';

// ─── Display constants ────────────────────────────────────────────────────────
const DISPLAY_W = 576;
const DISPLAY_H = 288;
const HEADER_H = 40;

// ─── Container IDs & names ────────────────────────────────────────────────────
// IDs and names must match exactly on every textContainerUpgrade call.
const C_HEADER = { id: 1, name: 'header' } as const;
const C_CONTENT = { id: 2, name: 'content' } as const;

// ─── State ────────────────────────────────────────────────────────────────────
let bridge: EvenAppBridge;

// Persist the "startup page created" fact across HMR reloads. The firmware
// remembers the page across JS page reloads, but `window` resets — without this
// flag, createStartUpPageContainer would return result=1 on every HMR reload.
const STARTUP_KEY = '__g2StartupRendered';
declare global {
  interface Window { [STARTUP_KEY]?: boolean }
}

// ─── Scroll throttle ─────────────────────────────────────────────────────────
// A single physical swipe fires multiple events; debounce them.
const SCROLL_COOLDOWN_MS = 300;
let lastScrollTime = 0;
function scrollThrottled(): boolean {
  const now = Date.now();
  if (now - lastScrollTime < SCROLL_COOLDOWN_MS) return true;
  lastScrollTime = now;
  return false;
}

// ─── Render flight guard ──────────────────────────────────────────────────────
// Guards textContainerUpgrade against concurrent calls. Queues one pending
// render so the last state always lands.
let renderInFlight = false;
let pendingRender: (() => Promise<void>) | null = null;

async function safeUpgrade(containerID: number, containerName: string, content: string): Promise<void> {
  const doUpgrade = async () => {
    renderInFlight = true;
    try {
      await bridge.textContainerUpgrade(
        new TextContainerUpgrade({
          containerID,
          containerName,
          content,
          contentOffset: 0,
          contentLength: 2000, // "replace all" idiom — real apps always pass 2000
        }),
      );
    } finally {
      renderInFlight = false;
      if (pendingRender) {
        const next = pendingRender;
        pendingRender = null;
        await next();
      }
    }
  };

  if (renderInFlight) {
    pendingRender = doUpgrade; // queue only the latest; earlier pending is discarded
    return;
  }
  await doUpgrade();
}

// ─── Layout builders ──────────────────────────────────────────────────────────
function headerContainer(text: string) {
  return new TextContainerProperty({
    containerID: C_HEADER.id,
    containerName: C_HEADER.name,
    xPosition: 0,
    yPosition: 0,
    width: DISPLAY_W,
    height: HEADER_H,
    isEventCapture: 0,      // header never captures events
    content: text,          // ← field is `content`, NOT `text`
    borderWidth: 0,
    paddingLength: 4,
  });
}

function contentContainer(text: string) {
  return new TextContainerProperty({
    containerID: C_CONTENT.id,
    containerName: C_CONTENT.name,
    xPosition: 0,
    yPosition: HEADER_H,
    width: DISPLAY_W,
    height: DISPLAY_H - HEADER_H,
    isEventCapture: 1,      // exactly ONE container must have isEventCapture = 1
    content: text,
    borderWidth: 0,
    paddingLength: 8,
  });
}

// ─── Page rendering ───────────────────────────────────────────────────────────
// Handles both initial startup (exactly once ever) and subsequent layout changes.
// Use safeUpgrade() for content-only updates (flicker-free).
async function rebuildPage(headerText: string, contentText: string): Promise<void> {
  const cfg = {
    containerTotalNum: 2,
    textObject: [headerContainer(headerText), contentContainer(contentText)],
  };

  if (!window[STARTUP_KEY]) {
    const result = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(cfg));
    window[STARTUP_KEY] = true;
    // Non-zero usually means the firmware already has a page (HMR reload).
    // Fall through to rebuild in that case.
    if (result === 0) return;
  }
  await bridge.rebuildPageContainer(new RebuildPageContainer(cfg));
}

// ─── Event type normalization ─────────────────────────────────────────────────
// The SDK event type field is inconsistent across versions and event sources.
// CLICK_EVENT=0 normalizes to undefined via fromJson; handle all shapes.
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

  // Any known-source event without a resolved type is a click (CLICK_EVENT=0 → undefined)
  if (event.listEvent || event.textEvent || event.sysEvent) return OsEventTypeList.CLICK_EVENT;
  return undefined;
}

// ─── App state ────────────────────────────────────────────────────────────────
// The app is a tiny state machine: track current screen + any mutable state.
// Replace with your real logic.
type Screen = 'home';
let screen: Screen = 'home';

async function renderCurrent(): Promise<void> {
  // TODO: replace with your app's render logic
  switch (screen) {
    case 'home':
      await safeUpgrade(C_CONTENT.id, C_CONTENT.name, 'Your app starts here.\n\nTap to act.\nDouble-tap to exit.');
      return;
  }
}

// ─── Input handlers ───────────────────────────────────────────────────────────
async function onTap(): Promise<void> {
  // TODO: handle single-tap per screen
  await renderCurrent();
}

async function onDoubleTap(): Promise<void> {
  // ⚠️ Even Hub REVIEW GATE: on the root/home screen, double-tap MUST invoke
  // the host's exit dialog via shutDownPageContainer(1). On any non-root screen,
  // double-tap should "go back" instead.
  if (screen === 'home') {
    await bridge.shutDownPageContainer(1);
    return;
  }
  // TODO: pop to previous screen
  screen = 'home';
  await renderCurrent();
}

async function onSwipeUp(): Promise<void> {
  if (scrollThrottled()) return;
  // TODO: previous screen / page
}

async function onSwipeDown(): Promise<void> {
  if (scrollThrottled()) return;
  // TODO: next screen / page
}

// ─── Lifecycle ────────────────────────────────────────────────────────────────
// NOTE: lifecycle events (FOREGROUND_ENTER/EXIT, ABNORMAL_EXIT) do NOT fire
// in the simulator — only on real hardware.
async function onForeground(): Promise<void> { await renderCurrent(); }
function onBackground(): void { /* pause intervals, release audio */ }
function onDisconnect(): void { /* cleanup */ }

// ─── Boot ─────────────────────────────────────────────────────────────────────
async function main(): Promise<void> {
  bridge = await waitForEvenAppBridge();

  await rebuildPage('My G2 App', 'Loading…');
  await renderCurrent();

  bridge.onEvenHubEvent(async (event) => {
    const et = resolveEventType(event);
    switch (et) {
      case OsEventTypeList.CLICK_EVENT: await onTap(); break;
      case OsEventTypeList.DOUBLE_CLICK_EVENT: await onDoubleTap(); break;
      case OsEventTypeList.SCROLL_TOP_EVENT: await onSwipeUp(); break;
      case OsEventTypeList.SCROLL_BOTTOM_EVENT: await onSwipeDown(); break;
      case OsEventTypeList.FOREGROUND_ENTER_EVENT: await onForeground(); break;
      case OsEventTypeList.FOREGROUND_EXIT_EVENT: onBackground(); break;
      case OsEventTypeList.ABNORMAL_EXIT_EVENT: onDisconnect(); break;
    }
  });
}

main().catch((err) => {
  console.error('[g2-starter] boot failed', err);
});

// Force full page reload on HMR — Vite's partial HMR doesn't work inside the
// Even Realities WebView, and the firmware already holds the page state.
if (import.meta.hot) {
  import.meta.hot.accept(() => window.location.reload());
}
