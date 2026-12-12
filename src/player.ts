import type { PlayerLaunchPayload } from './types';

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
    EJS_language?: string;
    EJS_color?: string;
    EJS_backgroundColor?: string;
    EJS_threads?: boolean;
    EJS_netplayServer?: string;
    EJS_netplayICEServers?: unknown[];
    EJS_onGameStart?: () => void;
    EJS_onLoadState?: () => void;
  }
}

const statusEl = document.getElementById('status') as HTMLElement;
const statusTitleEl = document.getElementById('status-title') as HTMLElement;
const statusDetailEl = document.getElementById('status-detail') as HTMLElement;
const crtOverlayEl = document.getElementById('crt-overlay') as HTMLElement;

let launched = false;

function setStatus(title: string, detail: string): void {
  statusEl.classList.remove('hidden');
  statusTitleEl.textContent = title;
  statusDetailEl.textContent = detail;
}

function hideStatus(): void {
  statusEl.classList.add('hidden');
}

function setCrt(enabled: boolean): void {
  crtOverlayEl.classList.toggle('active', enabled);
}

function bootEmulator(payload: PlayerLaunchPayload): void {
  if (launched) return;
  launched = true;

  setCrt(Boolean(payload.crt));

  const gameSource: string | File | undefined = payload.romFile ?? payload.romUrl;
  if (!gameSource) {
    setStatus('未检测到 ROM 文件', '请在游戏大厅配置 R2 地址，或拖入本地 ROM 压缩包启动。');
    return;
  }

  const biosSource: string | File | undefined = payload.biosFile ?? payload.biosUrl;

  setStatus(`正在加载 ${payload.gameName}`, '首次启动需要下载 FBNeo WebAssembly 核心，加载完成后自动缓存。');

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
  window.EJS_language = 'zh';
  window.EJS_color = '#E62E2D';
  window.EJS_backgroundColor = '#090C12';
  // FBNeo is single-threaded; threaded WASM build stalls Neo Geo MVS boot in browsers.
  window.EJS_threads = false;

  if (biosSource) {
    window.EJS_biosUrl = biosSource;
    window.EJS_dontExtractBIOS = true;
  }

  if (payload.mode === 'netplay' && payload.netplayServerUrl) {
    window.EJS_netplayServer = payload.netplayServerUrl;
    window.EJS_netplayICEServers = payload.iceServers;
  }

  window.EJS_onGameStart = () => {
    hideStatus();
    window.parent.postMessage({ type: 'SNK_STARTED', gameId: payload.gameId }, window.location.origin);
  };

  const script = document.createElement('script');
  script.src = `${normalizedDataPath}loader.js`;
  script.async = true;
  script.onload = () => {
    // EmulatorJS takes over rendering inside #game once loader runs.
    window.setTimeout(() => {
      hideStatus();
    }, 600);
  };
  script.onerror = () => {
    setStatus(
      '核心脚本加载失败',
      `无法加载 ${script.src}，请检查网络连通性或在设置中切换 EmulatorJS 静态资源地址。`
    );
  };
  document.body.appendChild(script);
}

window.addEventListener('message', (event: MessageEvent) => {
  if (event.origin !== window.location.origin) return;
  const data = event.data as PlayerLaunchPayload | { type: 'SNK_CRT'; enabled: boolean } | null;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SNK_LAUNCH') {
    bootEmulator(data);
  } else if (data.type === 'SNK_CRT') {
    setCrt(Boolean(data.enabled));
  }
});

// Notify parent frame that player.html is ready to accept SNK_LAUNCH payload.
window.parent.postMessage({ type: 'SNK_PLAYER_READY' }, window.location.origin);
