import {
  ACTION_TO_GAMEPAD_BUTTON,
  ACTION_TO_RETROPAD_ID,
  MOBILE_VIRTUAL_GAMEPAD,
  normalizeKeyMap,
  toEjsDefaultControls,
} from './keymap';
import type { ArcadeKeyAction, ArcadeKeyMap, ControlMode, PlayerLaunchPayload } from './types';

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
    EJS_VirtualGamepadSettings?: unknown[];
    EJS_defaultControls?: Record<number, Record<number, { value: number; value2?: string }>>;
    EJS_Buttons?: Record<string, boolean>;
    EJS_netplayServer?: string;
    EJS_netplayICEServers?: unknown[];
    EJS_ready?: () => void;
    EJS_onGameStart?: () => void;
    EJS_onLoadState?: () => void;
    EJS_emulator?: {
      controls?: Record<number, Record<number, { value?: number; value2?: string }>>;
      frontend?: {
        toggleVirtualGamepad?: (show: boolean) => void;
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
const statusTitleEl = document.getElementById('status-title') as HTMLElement;
const statusDetailEl = document.getElementById('status-detail') as HTMLElement;
const statusActionBtn = document.getElementById('status-action') as HTMLButtonElement;
const audioResumePill = document.getElementById('audio-resume-pill') as HTMLButtonElement;
const crtOverlayEl = document.getElementById('crt-overlay') as HTMLElement;

let launched = false;
let gameStarted = false;
let activeKeyMap: ArcadeKeyMap = normalizeKeyMap();
let activeControlMode: ControlMode = 'pc';
let readyPingTimer: number | undefined;
let audioWatchTimer: number | undefined;

function setStatus(title: string, detail: string, showReturnButton = false): void {
  statusEl.classList.remove('hidden');
  statusTitleEl.textContent = title;
  statusDetailEl.textContent = detail;
  statusActionBtn.hidden = !showReturnButton;
}

function hideStatus(): void {
  statusEl.classList.add('hidden');
}

function setCrt(enabled: boolean): void {
  crtOverlayEl.classList.toggle('active', enabled);
}

function applyControlModeLive(mode: ControlMode): void {
  activeControlMode = mode === 'mobile' ? 'mobile' : 'pc';
  document.body.dataset.controlMode = activeControlMode;
  window.EJS_emulator?.frontend?.toggleVirtualGamepad?.(activeControlMode === 'mobile');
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

async function checkRemoteAssetExists(url: string): Promise<'ok' | 'missing' | 'unknown'> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, { method: 'HEAD', signal: controller.signal });
    if (res.status === 404 || res.status === 410) {
      return 'missing';
    }
    if (res.ok) {
      return 'ok';
    }
    return 'unknown';
  } catch {
    return 'unknown';
  } finally {
    window.clearTimeout(timer);
  }
}

function extractFileName(url: string): string {
  try {
    const pathname = new URL(url, window.location.href).pathname;
    return decodeURIComponent(pathname.split('/').pop() || url);
  } catch {
    return url;
  }
}

async function bootEmulator(payload: PlayerLaunchPayload): Promise<void> {
  if (launched) return;
  launched = true;
  window.clearInterval(readyPingTimer);

  setCrt(Boolean(payload.crt));
  activeKeyMap = normalizeKeyMap(payload.keymap);
  applyControlModeLive(payload.controlMode || 'pc');

  const gameSource: string | File | undefined = payload.romFile ?? payload.romUrl;
  if (!gameSource) {
    setStatus('未检测到 ROM 文件', '请在游戏大厅配置 R2 地址，或拖入本地 ROM 压缩包启动。', true);
    return;
  }

  const biosSource: string | File | undefined = payload.biosFile ?? payload.biosUrl;

  setStatus(`正在检查 ${payload.gameName} 资源`, '核验 ROM 与基板 BIOS 连通性...');

  if (typeof gameSource === 'string') {
    const romState = await checkRemoteAssetExists(gameSource);
    if (romState === 'missing') {
      const romName = extractFileName(gameSource);
      setStatus(
        `未找到游戏 ROM（${romName}）`,
        `远程存储中尚未上传 ${romName}（${gameSource}）。请将该 ROM 上传至 R2 的 roms/ 目录，或返回大厅拖入本地 ROM 直接游玩。`,
        true
      );
      return;
    }
  }

  if (typeof biosSource === 'string') {
    const biosState = await checkRemoteAssetExists(biosSource);
    if (biosState === 'missing') {
      const biosName = extractFileName(biosSource);
      setStatus(
        `未找到基板 BIOS（${biosName}）`,
        `该机台需要 ${biosName} 才能启动（${biosSource}）。请上传至 R2 的 bios/ 目录，或返回大厅同时选择本地 ROM 与 BIOS。`,
        true
      );
      return;
    }
  }

  setStatus(`正在初始化 ${payload.gameName}`, '正在载入街机运行环境，稍后点击“投币启动”即可开始...');

  const normalizedDataPath = payload.dataPath.endsWith('/')
    ? payload.dataPath
    : `${payload.dataPath}/`;

  window.EJS_player = '#game';
  window.EJS_core = payload.core || 'arcade';
  window.EJS_gameName = payload.gameName;
  window.EJS_gameID = payload.gameId;
  window.EJS_gameUrl = gameSource;
  window.EJS_pathtodata = normalizedDataPath;
  // Require a direct click inside the player iframe so Chrome/Safari/iOS unlock WebAudio before FBNeo starts.
  window.EJS_startOnLoaded = false;
  window.EJS_startButtonName = `投币启动 ${payload.gameName}`;
  window.EJS_alignStartButton = 'center';
  window.EJS_language = 'zh';
  window.EJS_color = '#E62E2D';
  window.EJS_backgroundColor = '#090C12';
  // FBNeo is single-threaded; threaded WASM build stalls Neo Geo MVS boot in browsers.
  window.EJS_threads = false;
  // Deterministic mobile/PC control mode + custom arcade touch pad (Coin/Start + 4-button, no Fast/Slow).
  window.EJS_browserMode = activeControlMode === 'mobile' ? 1 : 2;
  window.EJS_VirtualGamepadSettings = MOBILE_VIRTUAL_GAMEPAD;
  window.EJS_defaultControls = toEjsDefaultControls(activeKeyMap);

  // Keep the in-game toolbar minimal: only pause, restart, save/load state, volume (and netplay when in netplay mode).
  // Key remapping is handled by the clean top-bar Chinese keymap modal.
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
    hideStatus();
    applyKeyMapLive(activeKeyMap);
    applyControlModeLive(activeControlMode);
  };

  window.EJS_onGameStart = () => {
    gameStarted = true;
    hideStatus();
    // Re-apply custom keymap & control mode immediately and after EmulatorJS loadSettings() finishes.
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
    // Fallback in case EmulatorJS renders its start button before EJS_ready triggers.
    const pollBtn = window.setInterval(() => {
      if (document.querySelector('#game .ejs_start_button, #game canvas')) {
        hideStatus();
        window.clearInterval(pollBtn);
      }
    }, 200);
    window.setTimeout(() => window.clearInterval(pollBtn), 10000);
  };
  script.onerror = () => {
    setStatus(
      '核心脚本加载失败',
      `无法加载 ${script.src}，请检查网络连通性后刷新重试。`,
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
    setStatus('街机核心初始化异常', `${event.message}（建议刷新页面或更换 Chrome / Edge 浏览器重试）`, true);
  }
});

type PlayerMessage =
  | PlayerLaunchPayload
  | { type: 'SNK_CRT'; enabled: boolean }
  | { type: 'SNK_KEYMAP'; keymap: ArcadeKeyMap }
  | { type: 'SNK_CONTROL_MODE'; controlMode: ControlMode }
  | { type: 'SNK_FOCUS' };

window.addEventListener('message', (event: MessageEvent) => {
  if (event.origin !== window.location.origin) return;
  const data = event.data as PlayerMessage | null;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SNK_LAUNCH') {
    void bootEmulator(data);
  } else if (data.type === 'SNK_CRT') {
    setCrt(Boolean(data.enabled));
  } else if (data.type === 'SNK_KEYMAP') {
    applyKeyMapLive(data.keymap);
  } else if (data.type === 'SNK_CONTROL_MODE') {
    applyControlModeLive(data.controlMode);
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
