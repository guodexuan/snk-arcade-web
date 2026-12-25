import {
  ACTION_TO_GAMEPAD_BUTTON,
  ACTION_TO_RETROPAD_ID,
  normalizeKeyMap,
  toEjsDefaultControls,
} from './keymap';
import type {
  ArcadeKeyAction,
  ArcadeKeyMap,
  ControlMode,
  PlayerLaunchPayload,
  TouchPadStyle,
} from './types';

declare global {
  interface Window {
    EJS_player?: string;
    EJS_core?: string;
    EJS_gameName?: string;
    EJS_gameID?: number;
    EJS_gameUrl?: string | File;
    EJS_biosUrl?: string | File;
    EJS_dontExtractBIOS?: boolean;
    EJS_pathtodata?: string;
    EJS_startOnLoaded?: boolean;
    EJS_startButtonName?: string;
    EJS_alignStartButton?: string;
    EJS_language?: string;
    EJS_color?: string;
    EJS_backgroundColor?: string;
    EJS_threads?: boolean;
    EJS_browserMode?: number | string;
    EJS_defaultControls?: Record<number, Record<number, { value: number; value2?: string }>>;
    EJS_defaultOptions?: Record<string, string>;
    EJS_Buttons?: Record<string, boolean>;
    EJS_netplayServer?: string;
    EJS_netplayICEServers?: unknown[];
    EJS_ready?: () => void;
    EJS_onGameStart?: () => void;
    EJS_onLoadState?: () => void;
    EJS_emulator?: {
      controls?: Record<number, Record<number, { value?: number; value2?: string }>>;
      enableShader?: (name: string) => void;
      gameManager?: {
        simulateInput?: (player: number, index: number, value: number) => void;
      };
      frontend?: {
        toggleVirtualGamepad?: (show: boolean) => void;
        setLoadingText?: (text: string | null, suffix?: string) => void;
        showError?: (text: string, suffix?: string) => void;
      };
      Module?: {
        AL?: {
          currentCtx?: {
            audioCtx?: AudioContext;
          };
        };
      };
    };
    webkitAudioContext?: typeof AudioContext;
  }
}

// Safari / WebKit compatibility: EmulatorJS latest calls MediaRecorder.isTypeSupported during setup.
if (typeof window.MediaRecorder === 'undefined') {
  (window as unknown as Record<string, unknown>).MediaRecorder = {
    isTypeSupported: () => false,
  };
}

// Track created AudioContexts so user gestures can immediately resume suspended audio in strict browsers.
const trackedAudioContexts: AudioContext[] = [];
const NativeAudioContext = window.AudioContext || window.webkitAudioContext;
if (NativeAudioContext) {
  const TrackedAudioContext = function (
    this: AudioContext,
    ...args: ConstructorParameters<typeof AudioContext>
  ) {
    const ctx = new NativeAudioContext(...args);
    trackedAudioContexts.push(ctx);
    return ctx;
  } as unknown as typeof AudioContext;
  TrackedAudioContext.prototype = NativeAudioContext.prototype;
  window.AudioContext = TrackedAudioContext;
  if (window.webkitAudioContext) {
    window.webkitAudioContext = TrackedAudioContext;
  }
}

const statusEl = document.getElementById('status') as HTMLElement;
const statusBgEl = document.getElementById('status-bg') as HTMLElement;
const statusTitleEl = document.getElementById('status-title') as HTMLElement;
const statusProgressWrapEl = document.getElementById('status-progress-wrap') as HTMLElement;
const statusStageEl = document.getElementById('status-stage') as HTMLElement;
const statusPercentEl = document.getElementById('status-percent') as HTMLElement;
const statusBarFillEl = document.getElementById('status-bar-fill') as HTMLElement;
const statusDetailEl = document.getElementById('status-detail') as HTMLElement;
const statusActionBtn = document.getElementById('status-action') as HTMLButtonElement;
const audioResumePill = document.getElementById('audio-resume-pill') as HTMLButtonElement;

// Pro Mobile Touch HUD elements
const touchCoinBarEl = document.getElementById('touch-coin-bar') as HTMLElement;
const hudCoinBtn = document.getElementById('hud-coin-btn') as HTMLButtonElement;
const hudStartBtn = document.getElementById('hud-start-btn') as HTMLButtonElement;
const touchMenuWrapEl = document.getElementById('touch-menu-wrap') as HTMLElement;
const touchMenuToggleBtn = document.getElementById('touch-menu-toggle') as HTMLButtonElement;
const touchMenuDrawerEl = document.getElementById('touch-menu-drawer') as HTMLElement;
const drawerPadToggleBtn = document.getElementById('drawer-pad-toggle') as HTMLButtonElement;
const touchLeftZoneEl = document.getElementById('touch-left-zone') as HTMLElement;
const touchStickEl = document.getElementById('touch-stick') as HTMLElement;
const stickKnobEl = document.getElementById('stick-knob') as HTMLElement;
const touchRightZoneEl = document.getElementById('touch-right-zone') as HTMLElement;

const dpadKeyEls = {
  up: document.querySelector<HTMLElement>('.dpad-key[data-dir="up"]')!,
  down: document.querySelector<HTMLElement>('.dpad-key[data-dir="down"]')!,
  left: document.querySelector<HTMLElement>('.dpad-key[data-dir="left"]')!,
  right: document.querySelector<HTMLElement>('.dpad-key[data-dir="right"]')!,
};
const atkBtnEls = Array.from(document.querySelectorAll<HTMLElement>('.touch-atk-btn'));

let launched = false;
let gameStarted = false;
let activeKeyMap: ArcadeKeyMap = normalizeKeyMap();
let activeControlMode: ControlMode = 'pc';
let activeTouchPadStyle: TouchPadStyle = 'dpad';
let readyPingTimer: number | undefined;
let audioWatchTimer: number | undefined;
let progressHookTimer: number | undefined;
let progressCreepTimer: number | undefined;
let progressObserver: MutationObserver | null = null;
let currentTotalPercent = 0;
let lastProgressUpdateAt = 0;
let activeProgressCeiling = 12;

function simulateButton(buttonId: number, pressed: boolean): void {
  window.EJS_emulator?.gameManager?.simulateInput?.(0, buttonId, pressed ? 1 : 0);
}

function pulseButton(buttonId: number, durationMs = 110): void {
  simulateButton(buttonId, true);
  window.setTimeout(() => {
    simulateButton(buttonId, false);
  }, durationMs);
}

function setStatusBackground(coverUrl?: string): void {
  if (coverUrl) {
    statusBgEl.style.backgroundImage = `url("${coverUrl}")`;
  }
}

function setTotalProgress(percent: number, stageText?: string, ceiling?: number): void {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  if (clamped > currentTotalPercent) {
    currentTotalPercent = clamped;
    lastProgressUpdateAt = Date.now();
  }
  if (typeof ceiling === 'number' && ceiling > activeProgressCeiling) {
    activeProgressCeiling = Math.min(98, ceiling);
  }
  statusEl.classList.remove('hidden', 'is-fading');
  statusProgressWrapEl.hidden = false;
  statusDetailEl.hidden = true;
  statusActionBtn.hidden = true;
  statusBarFillEl.style.width = `${currentTotalPercent}%`;
  statusPercentEl.textContent = `${currentTotalPercent}%`;
  if (stageText) {
    statusStageEl.textContent = stageText;
  }
}

function stopProgressWatchers(): void {
  window.clearInterval(progressHookTimer);
  window.clearInterval(progressCreepTimer);
  progressObserver?.disconnect();
  progressObserver = null;
}

function setStatus(title: string, detail: string, showReturnButton = false): void {
  stopProgressWatchers();
  statusEl.classList.remove('hidden', 'is-fading');
  statusTitleEl.textContent = title;
  statusProgressWrapEl.hidden = true;
  statusDetailEl.hidden = false;
  statusDetailEl.textContent = detail;
  statusActionBtn.hidden = !showReturnButton;
}

function finishProgressAndReveal(): void {
  stopProgressWatchers();
  setTotalProgress(100, '准备就绪', 100);
  window.setTimeout(() => {
    statusEl.classList.add('is-fading');
    window.setTimeout(() => {
      statusEl.classList.add('hidden');
    }, 240);
  }, 160);
}

const ARCADE_SMOOTH_SHADER = '2xScaleHQ.glslp';

function applyArcadeShaderLive(): void {
  try {
    window.EJS_emulator?.enableShader?.(ARCADE_SMOOTH_SHADER);
  } catch {
    // Ignore if shader filesystem is not ready yet
  }
}

function applyControlModeLive(mode: ControlMode): void {
  activeControlMode = mode === 'mobile' ? 'mobile' : 'pc';
  document.body.dataset.controlMode = activeControlMode;
  // Always keep EmulatorJS built-in virtual gamepad hidden; our custom HUD handles mobile mode cleanly.
  window.EJS_emulator?.frontend?.toggleVirtualGamepad?.(false);
}

function applyTouchPadStyleLive(style: TouchPadStyle): void {
  activeTouchPadStyle = style === 'stick' ? 'stick' : 'dpad';
  document.body.dataset.touchPad = activeTouchPadStyle;
  drawerPadToggleBtn.textContent = activeTouchPadStyle === 'dpad' ? '切摇杆' : '切方向键';
}

function applyKeyMapLive(map: ArcadeKeyMap): void {
  activeKeyMap = normalizeKeyMap(map);
  const emu = window.EJS_emulator;
  if (!emu?.controls) return;
  if (!emu.controls[0]) {
    emu.controls[0] = {};
  }
  const p1 = emu.controls[0];

  for (const action of Object.keys(ACTION_TO_RETROPAD_ID) as ArcadeKeyAction[]) {
    const id = ACTION_TO_RETROPAD_ID[action];
    const existing = p1[id] || {};
    p1[id] = {
      ...existing,
      value: activeKeyMap[action],
      value2: existing.value2 || ACTION_TO_GAMEPAD_BUTTON[action],
    };
  }

  for (const unusedId of [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29]) {
    if (p1[unusedId]) {
      p1[unusedId].value = 0;
    } else {
      p1[unusedId] = { value: 0 };
    }
  }
}

// ---------- Pro Zero-Latency Multi-Touch Directional & Attack Controller ----------
const dirState = { up: false, down: false, left: false, right: false };
let activeDirPointerId: number | null = null;

function setDirections(next: { up: boolean; down: boolean; left: boolean; right: boolean }): void {
  if (next.up !== dirState.up) {
    dirState.up = next.up;
    simulateButton(4, next.up);
    dpadKeyEls.up.classList.toggle('is-active', next.up);
  }
  if (next.down !== dirState.down) {
    dirState.down = next.down;
    simulateButton(5, next.down);
    dpadKeyEls.down.classList.toggle('is-active', next.down);
  }
  if (next.left !== dirState.left) {
    dirState.left = next.left;
    simulateButton(6, next.left);
    dpadKeyEls.left.classList.toggle('is-active', next.left);
  }
  if (next.right !== dirState.right) {
    dirState.right = next.right;
    simulateButton(7, next.right);
    dpadKeyEls.right.classList.toggle('is-active', next.right);
  }
}

function resetStickVisual(): void {
  touchStickEl.classList.remove('is-active');
  stickKnobEl.style.transform = 'translate3d(0px, 0px, 0px)';
}

/**
 * Computes crisp 8-way fighting directions from pointer coordinates relative to the left pad center.
 * - Deadzone: 10px center deadzone avoids jitter.
 * - Pure cardinal sectors: +/-27 deg (54 deg wide each!) prevent diagonal misfires on character select,
 *   while 36 deg diagonal sectors keep quarter-circle fighting motions effortless.
 */
function updateDirectionFromPointer(clientX: number, clientY: number): void {
  const rect = touchLeftZoneEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const dx = clientX - cx;
  const dy = clientY - cy;
  const dist = Math.hypot(dx, dy);

  if (activeTouchPadStyle === 'stick') {
    const maxRadius = 32;
    const clamped = Math.min(dist, maxRadius);
    const scale = dist > 0 ? clamped / dist : 0;
    touchStickEl.classList.add('is-active');
    stickKnobEl.style.transform = `translate3d(${(dx * scale).toFixed(1)}px, ${(dy * scale).toFixed(1)}px, 0px)`;
  }

  // In split D-Pad mode, direct taps inside one of the 4 keycaps fire that exact pure cardinal direction.
  if (activeTouchPadStyle === 'dpad') {
    const keys: Array<{ dir: 'up' | 'down' | 'left' | 'right'; el: HTMLElement }> = [
      { dir: 'up', el: dpadKeyEls.up },
      { dir: 'down', el: dpadKeyEls.down },
      { dir: 'left', el: dpadKeyEls.left },
      { dir: 'right', el: dpadKeyEls.right },
    ];
    for (const k of keys) {
      const r = k.el.getBoundingClientRect();
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
        setDirections({
          up: k.dir === 'up',
          down: k.dir === 'down',
          left: k.dir === 'left',
          right: k.dir === 'right',
        });
        return;
      }
    }
  }

  // Center deadzone (10px)
  if (dist < 10) {
    setDirections({ up: false, down: false, left: false, right: false });
    return;
  }

  // Angle in degrees: 0 = Right, 90 = Down, -90 = Up, +/-180 = Left
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const absDeg = Math.abs(deg);

  // Cardinal +/-27 deg => 54 deg pure cardinal, 36 deg diagonal
  const right = absDeg < 63;
  const left = absDeg > 117;
  const down = deg > 27 && deg < 153;
  const up = deg < -27 && deg > -153;

  setDirections({ up, down, left, right });
}

touchLeftZoneEl.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (activeDirPointerId !== null) return;
  activeDirPointerId = e.pointerId;
  try {
    touchLeftZoneEl.setPointerCapture(e.pointerId);
  } catch {
    // Ignore if capture unsupported
  }
  updateDirectionFromPointer(e.clientX, e.clientY);
});

touchLeftZoneEl.addEventListener('pointermove', (e) => {
  if (e.pointerId !== activeDirPointerId) return;
  e.preventDefault();
  updateDirectionFromPointer(e.clientX, e.clientY);
});

const releaseDirection = (e: PointerEvent): void => {
  if (e.pointerId !== activeDirPointerId) return;
  activeDirPointerId = null;
  setDirections({ up: false, down: false, left: false, right: false });
  resetStickVisual();
};
touchLeftZoneEl.addEventListener('pointerup', releaseDirection);
touchLeftZoneEl.addEventListener('pointercancel', releaseDirection);
touchLeftZoneEl.addEventListener('lostpointercapture', releaseDirection);

// Multi-touch + slide attack pad (supports pressing 2 buttons at once for AB / CD combos!)
const pointerAtkMap = new Map<number, Set<number>>();
const activeAtkIds = new Set<number>();

function recomputeAttackButtons(): void {
  const nextActive = new Set<number>();
  for (const ids of pointerAtkMap.values()) {
    for (const id of ids) nextActive.add(id);
  }
  for (const el of atkBtnEls) {
    const id = Number(el.dataset.btnId);
    const isNow = nextActive.has(id);
    const wasBefore = activeAtkIds.has(id);
    if (isNow !== wasBefore) {
      simulateButton(id, isNow);
      el.classList.toggle('is-active', isNow);
      if (isNow) activeAtkIds.add(id);
      else activeAtkIds.delete(id);
    }
  }
}

function hitAttackButtons(clientX: number, clientY: number): Set<number> {
  const hits = new Set<number>();
  const pad = 7; // Slight overlap margin allows effortless 1-thumb AB / CD dual-press
  for (const el of atkBtnEls) {
    const r = el.getBoundingClientRect();
    if (
      clientX >= r.left - pad &&
      clientX <= r.right + pad &&
      clientY >= r.top - pad &&
      clientY <= r.bottom + pad
    ) {
      hits.add(Number(el.dataset.btnId));
    }
  }
  return hits;
}

touchRightZoneEl.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  try {
    touchRightZoneEl.setPointerCapture(e.pointerId);
  } catch {
    // Ignore
  }
  pointerAtkMap.set(e.pointerId, hitAttackButtons(e.clientX, e.clientY));
  recomputeAttackButtons();
});

touchRightZoneEl.addEventListener('pointermove', (e) => {
  if (!pointerAtkMap.has(e.pointerId)) return;
  e.preventDefault();
  pointerAtkMap.set(e.pointerId, hitAttackButtons(e.clientX, e.clientY));
  recomputeAttackButtons();
});

const releaseAttack = (e: PointerEvent): void => {
  if (!pointerAtkMap.has(e.pointerId)) return;
  pointerAtkMap.delete(e.pointerId);
  recomputeAttackButtons();
};
touchRightZoneEl.addEventListener('pointerup', releaseAttack);
touchRightZoneEl.addEventListener('pointercancel', releaseAttack);
touchRightZoneEl.addEventListener('lostpointercapture', releaseAttack);

// Smart Coin & Start pills (auto-hide Coin/Start as soon as player taps Start!)
hudCoinBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  hudCoinBtn.classList.add('is-pressed');
  pulseButton(2);
  window.setTimeout(() => hudCoinBtn.classList.remove('is-pressed'), 120);
});

hudStartBtn.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  hudStartBtn.classList.add('is-pressed');
  pulseButton(3);
  window.setTimeout(() => {
    hudStartBtn.classList.remove('is-pressed');
    // Auto-hide Coin & Start once entering gameplay so screen stays 100% uncluttered.
    touchCoinBarEl.classList.add('is-hidden');
  }, 160);
});

// Corner floating quick menu drawer
function setDrawerOpen(open: boolean): void {
  touchMenuDrawerEl.hidden = !open;
  touchMenuWrapEl.classList.toggle('is-open', open);
  touchMenuToggleBtn.setAttribute('aria-expanded', String(open));
}

touchMenuToggleBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  setDrawerOpen(touchMenuDrawerEl.hidden);
});

touchMenuDrawerEl.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-drawer-action]');
  if (!btn) return;
  const action = btn.dataset.drawerAction;
  if (action === 'coin') {
    pulseButton(2);
  } else if (action === 'start') {
    pulseButton(3);
    touchCoinBarEl.classList.add('is-hidden');
    setDrawerOpen(false);
  } else if (action === 'toggle-pad') {
    const nextStyle: TouchPadStyle = activeTouchPadStyle === 'dpad' ? 'stick' : 'dpad';
    applyTouchPadStyleLive(nextStyle);
    window.parent.postMessage({ type: 'SNK_TOUCH_PAD_CHANGED', touchPadStyle: nextStyle }, window.location.origin);
    setDrawerOpen(false);
  } else if (action === 'keymap') {
    setDrawerOpen(false);
    window.parent.postMessage({ type: 'SNK_OPEN_KEYMAP' }, window.location.origin);
  } else if (action === 'fullscreen') {
    setDrawerOpen(false);
    window.parent.postMessage({ type: 'SNK_TOGGLE_FULLSCREEN' }, window.location.origin);
  } else if (action === 'exit') {
    setDrawerOpen(false);
    window.parent.postMessage({ type: 'SNK_CLOSE_REQUEST' }, window.location.origin);
  }
});

document.addEventListener('pointerdown', (e) => {
  if (!touchMenuDrawerEl.hidden && !touchMenuWrapEl.contains(e.target as Node)) {
    setDrawerOpen(false);
  }
});

function getAllAudioContexts(): AudioContext[] {
  const contexts = new Set<AudioContext>(trackedAudioContexts);
  const alCtx = window.EJS_emulator?.Module?.AL?.currentCtx?.audioCtx;
  if (alCtx) {
    contexts.add(alCtx);
  }
  return Array.from(contexts);
}

function hasSuspendedAudio(): boolean {
  return getAllAudioContexts().some((ctx) => ctx.state === 'suspended');
}

async function resumeSuspendedAudio(): Promise<void> {
  const pending = getAllAudioContexts()
    .filter((ctx) => ctx.state === 'suspended')
    .map((ctx) => ctx.resume().catch(() => {}));
  await Promise.all(pending);
  if (!hasSuspendedAudio()) {
    audioResumePill.hidden = true;
  }
}

function startAudioHealthCheck(): void {
  window.clearInterval(audioWatchTimer);
  let checks = 0;
  audioWatchTimer = window.setInterval(() => {
    checks += 1;
    audioResumePill.hidden = !hasSuspendedAudio();
    if (checks >= 12) {
      window.clearInterval(audioWatchTimer);
    }
  }, 1000);
}

async function checkRemoteAsset(
  url: string
): Promise<{ state: 'ok' | 'missing' | 'unknown'; bytes: number }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, { method: 'HEAD', signal: controller.signal });
    const rawLen = Number(res.headers.get('content-length') || 0);
    const bytes = Number.isFinite(rawLen) && rawLen > 0 ? rawLen : 0;
    if (res.status === 404 || res.status === 410) {
      return { state: 'missing', bytes: 0 };
    }
    if (res.ok) {
      return { state: 'ok', bytes };
    }
    return { state: 'unknown', bytes };
  } catch {
    return { state: 'unknown', bytes: 0 };
  } finally {
    window.clearTimeout(timer);
  }
}

function parseSubProgressFraction(raw: string, fallbackMB: number): number | null {
  const pctMatch = raw.match(/(\d+(?:\.\d+)?)\s*%/);
  if (pctMatch) {
    return Math.max(0, Math.min(1, parseFloat(pctMatch[1]) / 100));
  }
  const mbMatch = raw.match(/(\d+(?:\.\d+)?)\s*MB/i);
  if (mbMatch && fallbackMB > 0) {
    return Math.max(0, Math.min(0.98, parseFloat(mbMatch[1]) / fallbackMB));
  }
  return null;
}

function startUnifiedProgressTracker(hasBios: boolean, romMB: number, biosMB: number): void {
  let hooked = false;
  let dataDownloadPhase = 0; // 0 = ROM, 1 = BIOS
  let lastDataFrac = 0;
  let autoClickedStart = false;

  const handleStageText = (keyText: string, suffixText: string): void => {
    if (gameStarted) return;
    const key = keyText.toLowerCase();
    const combined = `${keyText} ${suffixText}`;

    if (key.includes('download game core') || key.includes('下载核心') || key.includes('core')) {
      if (key.includes('decompress') || key.includes('解压')) {
        const frac = parseSubProgressFraction(combined, 15) ?? 0.4;
        setTotalProgress(38 + frac * 6, '正在初始化街机引擎...', 44);
      } else {
        const frac = parseSubProgressFraction(combined, 15) ?? 0.1;
        setTotalProgress(16 + frac * 22, '正在加载街机引擎...', 38);
      }
      return;
    }

    if (key.includes('decompress game core') || key.includes('解压核心')) {
      const frac = parseSubProgressFraction(combined, 15) ?? 0.5;
      setTotalProgress(38 + frac * 6, '正在初始化街机引擎...', 44);
      return;
    }

    if (key.includes('download game data') || key.includes('下载游戏') || key.includes('data')) {
      if (key.includes('decompress') || key.includes('解压')) {
        const frac = parseSubProgressFraction(combined, romMB) ?? 0.5;
        setTotalProgress(90 + frac * 5, '正在解压游戏数据...', 95);
        return;
      }

      const expectedMB = dataDownloadPhase === 0 ? romMB : biosMB;
      const frac = parseSubProgressFraction(combined, expectedMB);
      if (hasBios && dataDownloadPhase === 0 && lastDataFrac >= 0.8 && frac !== null && frac < 0.35) {
        dataDownloadPhase = 1;
      }
      if (frac !== null) {
        lastDataFrac = frac;
      }

      if (dataDownloadPhase === 0) {
        const spanEnd = hasBios ? 82 : 90;
        const pct = 44 + (frac ?? 0.05) * (spanEnd - 44);
        setTotalProgress(pct, '正在加载游戏资源...', spanEnd);
      } else {
        const pct = 82 + (frac ?? 0.15) * 8;
        setTotalProgress(pct, '正在加载运行组件...', 90);
      }
      return;
    }

    if (key.includes('decompress game data') || key.includes('解压')) {
      const frac = parseSubProgressFraction(combined, romMB) ?? 0.5;
      setTotalProgress(90 + frac * 5, '正在解压游戏数据...', 95);
      return;
    }

    if (key.includes('start') || key.includes('load') || key.includes('启动') || key.includes('加载')) {
      if (currentTotalPercent >= 44) {
        setTotalProgress(Math.max(currentTotalPercent, 95), '正在启动游戏...', 98);
      }
    }
  };

  const tryHookFrontend = (): void => {
    if (hooked || gameStarted) return;
    const fe = window.EJS_emulator?.frontend;
    if (!fe || typeof fe.setLoadingText !== 'function') return;
    hooked = true;
    window.clearInterval(progressHookTimer);

    const origSetLoadingText = fe.setLoadingText.bind(fe);
    fe.setLoadingText = (text: string | null, suffix?: string) => {
      origSetLoadingText(text, suffix);
      handleStageText(text || '', suffix || '');
    };

    if (typeof fe.showError === 'function') {
      const origShowError = fe.showError.bind(fe);
      fe.showError = (text: string, suffix?: string) => {
        origShowError(text, suffix);
        if (!gameStarted) {
          setStatus('游戏加载失败', '网络连接波动或资源异常，请返回游戏库重试。', true);
        }
      };
    }
  };

  progressHookTimer = window.setInterval(tryHookFrontend, 40);

  const gameContainer = document.getElementById('game');
  if (gameContainer) {
    progressObserver = new MutationObserver(() => {
      if (gameStarted) return;
      tryHookFrontend();

      const startBtn = gameContainer.querySelector<HTMLElement>('.ejs_start_button');
      if (startBtn && !autoClickedStart) {
        autoClickedStart = true;
        setTotalProgress(16, '正在加载街机引擎...', 38);
        startBtn.click();
      }

      if (!hooked) {
        const txt = gameContainer.querySelector<HTMLElement>('.ejs_loading_text')?.textContent?.trim();
        if (txt) {
          handleStageText(txt, txt);
        }
      }
    });
    progressObserver.observe(gameContainer, { childList: true, subtree: true, characterData: true });
  }

  // Smooth gentle heartbeat while synchronous WASM compilation / cold start runs
  progressCreepTimer = window.setInterval(() => {
    if (gameStarted) {
      window.clearInterval(progressCreepTimer);
      return;
    }
    if (Date.now() - lastProgressUpdateAt >= 900 && currentTotalPercent < activeProgressCeiling) {
      setTotalProgress(currentTotalPercent + 1);
    }
  }, 550);
}

async function bootEmulator(payload: PlayerLaunchPayload): Promise<void> {
  if (launched) return;
  launched = true;
  window.clearInterval(readyPingTimer);

  setStatusBackground(payload.coverUrl);
  statusTitleEl.textContent = payload.gameName;
  activeKeyMap = normalizeKeyMap(payload.keymap);
  applyControlModeLive(payload.controlMode || 'pc');
  applyTouchPadStyleLive(payload.touchPadStyle || 'dpad');

  const gameSource: string | File | undefined = payload.romFile ?? payload.romUrl;
  if (!gameSource) {
    setStatus(`${payload.gameName} 即将上线`, '该游戏正在准备中，请先返回游戏库体验其他已上线游戏。', true);
    return;
  }

  const biosSource: string | File | undefined = payload.biosFile ?? payload.biosUrl;

  setTotalProgress(4, '正在连接游戏...', 10);

  let romBytes = 0;
  let biosBytes = 0;

  if (typeof gameSource === 'string') {
    const romCheck = await checkRemoteAsset(gameSource);
    romBytes = romCheck.bytes;
    if (romCheck.state === 'missing') {
      setStatus(
        `${payload.gameName} 即将上线`,
        '该游戏正在准备中，敬请期待，请先返回游戏库体验其他已上线游戏。',
        true
      );
      return;
    }
  } else if (gameSource instanceof File) {
    romBytes = gameSource.size;
  }

  setTotalProgress(8, '正在准备运行环境...', 14);

  if (typeof biosSource === 'string') {
    const biosCheck = await checkRemoteAsset(biosSource);
    biosBytes = biosCheck.bytes;
    if (biosCheck.state === 'missing') {
      setStatus(
        `${payload.gameName} 维护中`,
        '该游戏正在维护准备中，请稍后再试或返回游戏库体验其他游戏。',
        true
      );
      return;
    }
  } else if (biosSource instanceof File) {
    biosBytes = biosSource.size;
  }

  const romMB = romBytes > 0 ? romBytes / 1048576 : 22;
  const biosMB = biosBytes > 0 ? biosBytes / 1048576 : 1.5;

  setTotalProgress(11, '正在加载街机引擎...', 16);
  startUnifiedProgressTracker(Boolean(biosSource), romMB, biosMB);

  const normalizedDataPath = payload.dataPath.endsWith('/')
    ? payload.dataPath
    : `${payload.dataPath}/`;

  window.EJS_player = '#game';
  window.EJS_core = payload.core || 'arcade';
  window.EJS_gameName = payload.gameName;
  window.EJS_gameID = payload.gameId;
  window.EJS_gameUrl = gameSource;
  window.EJS_pathtodata = normalizedDataPath;
  window.EJS_startOnLoaded = true;
  window.EJS_startButtonName = `▶ 进入 ${payload.gameName}`;
  window.EJS_alignStartButton = 'center';
  window.EJS_language = 'zh';
  window.EJS_color = '#66C0F4';
  window.EJS_backgroundColor = '#090C12';
  window.EJS_threads = false;
  // Always use desktop layout inside EmulatorJS so its own virtual pad never interferes;
  // our custom low-latency HUD owns mobile touch controls cleanly.
  window.EJS_browserMode = 2;
  window.EJS_defaultControls = toEjsDefaultControls(activeKeyMap);
  window.EJS_defaultOptions = {
    shader: ARCADE_SMOOTH_SHADER,
  };

  window.EJS_Buttons = {
    playPause: true,
    restart: true,
    saveState: true,
    loadState: true,
    mute: true,
    volume: true,
    netplay: payload.mode === 'netplay',
    gamepad: false,
    settings: false,
    cheat: false,
    cacheManager: false,
    saveSavFiles: false,
    loadSavFiles: false,
    quickSave: false,
    quickLoad: false,
    screenshot: false,
    screenRecord: false,
    contextMenu: false,
    diskButton: false,
    fullscreen: false,
    exitEmulation: false,
  };

  if (biosSource) {
    window.EJS_biosUrl = biosSource;
    window.EJS_dontExtractBIOS = true;
  }

  if (Array.isArray(payload.iceServers) && payload.iceServers.length > 0) {
    window.EJS_netplayICEServers = payload.iceServers;
  }

  if (payload.mode === 'netplay' && payload.netplayServerUrl) {
    window.EJS_netplayServer = payload.netplayServerUrl;
  }

  window.EJS_ready = () => {
    setTotalProgress(16, '正在加载街机引擎...', 38);
    applyKeyMapLive(activeKeyMap);
    applyControlModeLive(activeControlMode);
    applyTouchPadStyleLive(activeTouchPadStyle);
  };

  window.EJS_onGameStart = () => {
    gameStarted = true;
    document.body.dataset.gameStarted = 'true';
    touchCoinBarEl.classList.remove('is-hidden');
    applyArcadeShaderLive();
    finishProgressAndReveal();
    applyKeyMapLive(activeKeyMap);
    applyControlModeLive(activeControlMode);
    window.setTimeout(() => {
      applyKeyMapLive(activeKeyMap);
      applyControlModeLive(activeControlMode);
    }, 200);
    window.setTimeout(() => {
      applyKeyMapLive(activeKeyMap);
      applyControlModeLive(activeControlMode);
    }, 800);
    startAudioHealthCheck();
    window.parent.postMessage({ type: 'SNK_STARTED', gameId: payload.gameId }, window.location.origin);
  };

  const script = document.createElement('script');
  script.src = `${normalizedDataPath}loader.js`;
  script.async = true;
  script.onload = () => {
    setTotalProgress(14, '正在加载街机引擎...', 36);
  };
  script.onerror = () => {
    setStatus(
      '游戏加载失败',
      '网络连接异常，请检查网络后刷新页面重试。',
      true
    );
  };
  document.body.appendChild(script);
}

statusActionBtn.addEventListener('click', () => {
  window.parent.postMessage({ type: 'SNK_CLOSE_REQUEST' }, window.location.origin);
});

audioResumePill.addEventListener('click', () => {
  void resumeSuspendedAudio();
});

const unlockOnInteraction = (): void => {
  if (hasSuspendedAudio()) {
    void resumeSuspendedAudio();
  }
};
window.addEventListener('pointerdown', unlockOnInteraction, { passive: true });
window.addEventListener('keydown', unlockOnInteraction, { passive: true });

window.addEventListener('error', (event) => {
  if (!gameStarted && event.message) {
    setStatus('游戏加载遇到一点问题', '请刷新页面或更换 Chrome / Edge 浏览器后重试。', true);
  }
});

type PlayerMessage =
  | PlayerLaunchPayload
  | { type: 'SNK_KEYMAP'; keymap: ArcadeKeyMap }
  | { type: 'SNK_CONTROL_MODE'; controlMode: ControlMode }
  | { type: 'SNK_TOUCH_PAD'; touchPadStyle: TouchPadStyle }
  | { type: 'SNK_FOCUS' };

window.addEventListener('message', (event: MessageEvent) => {
  if (event.origin !== window.location.origin) return;
  const data = event.data as PlayerMessage | null;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SNK_LAUNCH') {
    void bootEmulator(data);
  } else if (data.type === 'SNK_KEYMAP') {
    applyKeyMapLive(data.keymap);
  } else if (data.type === 'SNK_CONTROL_MODE') {
    applyControlModeLive(data.controlMode);
  } else if (data.type === 'SNK_TOUCH_PAD') {
    applyTouchPadStyleLive(data.touchPadStyle);
  } else if (data.type === 'SNK_FOCUS') {
    window.focus();
    const gameEl = document.getElementById('game');
    gameEl?.focus();
  }
});

// Notify parent frame (with short retry) so SNK_LAUNCH is never missed across redirects.
const pingParentReady = (): void => {
  if (launched) {
    window.clearInterval(readyPingTimer);
    return;
  }
  window.parent.postMessage({ type: 'SNK_PLAYER_READY' }, window.location.origin);
};

pingParentReady();
let pingCount = 0;
readyPingTimer = window.setInterval(() => {
  pingCount += 1;
  if (launched || pingCount >= 20) {
    window.clearInterval(readyPingTimer);
    return;
  }
  pingParentReady();
}, 250);
