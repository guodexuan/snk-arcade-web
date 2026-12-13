import './style.css';
import {
  clearLocalConfig,
  loadRuntimeConfig,
  normalizeConfig,
  resolveBiosUrl,
  resolveCoverUrl,
  resolveRomUrl,
  saveLocalConfig,
} from './config';
import {
  KEYMAP_GROUPS,
  MOBILE_CONTROL_SUMMARY,
  formatKeyCodeLabel,
  formatKeySummary,
  loadControlMode,
  loadKeyMap,
  resetKeyMap,
  saveControlMode,
  saveKeyMap,
} from './keymap';
import { buildMarqueeSvg } from './marquee';
import type {
  ArcadeGame,
  ArcadeKeyAction,
  ArcadeKeyMap,
  ControlMode,
  IceServerConfig,
  PlayMode,
  PlayerLaunchPayload,
  RuntimeConfig,
} from './types';

const initialControlMode = loadControlMode();

let games: ArcadeGame[] = [];
let config: RuntimeConfig;
let keymap: ArcadeKeyMap = loadKeyMap();
let controlMode: ControlMode = initialControlMode.mode;
let controlModeRemembered: boolean = initialControlMode.remembered;
let listeningAction: ArcadeKeyAction | null = null;
let activePlatform: 'all' | 'neogeo' | 'cps' | 'pgm' = 'all';
let activeGenre = 'all';
let searchTerm = '';
let playMode: PlayMode = 'local';

let localRomFile: File | null = null;
let localBiosFile: File | null = null;

let quickTargetGame: ArcadeGame | null = null;
let quickRomFile: File | null = null;
let quickBiosFile: File | null = null;

let activeIframe: HTMLIFrameElement | null = null;
let pendingLaunch: PlayerLaunchPayload | null = null;
let toastTimer: number | undefined;

const siteTitleEl = document.getElementById('site-title') as HTMLElement;
const cabinetGridEl = document.getElementById('cabinet-grid') as HTMLElement;
const romNoticeEl = document.getElementById('rom-notice') as HTMLElement;
const platformTabsEl = document.getElementById('platform-tabs') as HTMLElement;
const modeSegmentedEl = document.getElementById('mode-segmented') as HTMLElement;
const genreSelectEl = document.getElementById('genre-select') as HTMLSelectElement;
const searchInputEl = document.getElementById('search-input') as HTMLInputElement;

const statusCloudRetroEl = document.getElementById('status-cloudretro') as HTMLElement;
const statusNetplayEl = document.getElementById('status-netplay') as HTMLElement;

const dropPanelEl = document.getElementById('drop-panel') as HTMLElement;
const localRomInputEl = document.getElementById('local-rom-input') as HTMLInputElement;
const localBiosInputEl = document.getElementById('local-bios-input') as HTMLInputElement;
const localRomNameEl = document.getElementById('local-rom-name') as HTMLElement;
const localBiosNameEl = document.getElementById('local-bios-name') as HTMLElement;
const localCoreSelectEl = document.getElementById('local-core-select') as HTMLSelectElement;
const launchLocalBtn = document.getElementById('launch-local-btn') as HTMLButtonElement;

const playerOverlayEl = document.getElementById('player-overlay') as HTMLElement;
const playerGameTitleEl = document.getElementById('player-game-title') as HTMLElement;
const playerGameControlsEl = document.getElementById('player-game-controls') as HTMLElement;
const playerFrameWrapEl = document.getElementById('player-frame-wrap') as HTMLElement;
const playerKeymapBtn = document.getElementById('player-keymap-btn') as HTMLButtonElement;
const crtCheckboxEl = document.getElementById('crt-checkbox') as HTMLInputElement;
const playerFullscreenBtn = document.getElementById('player-fullscreen-btn') as HTMLButtonElement;
const playerCloseBtn = document.getElementById('player-close-btn') as HTMLButtonElement;

const keymapModalEl = document.getElementById('keymap-modal') as HTMLElement;
const controlModeSegmentedEl = document.getElementById('control-mode-segmented') as HTMLElement;
const controlModeNoteEl = document.getElementById('control-mode-note') as HTMLElement;
const pcKeymapPanelEl = document.getElementById('pc-keymap-panel') as HTMLElement;
const mobileKeymapPanelEl = document.getElementById('mobile-keymap-panel') as HTMLElement;
const keymapGroupsEl = document.getElementById('keymap-groups') as HTMLElement;
const closeKeymapBtn = document.getElementById('close-keymap-btn') as HTMLButtonElement;
const doneKeymapBtn = document.getElementById('done-keymap-btn') as HTMLButtonElement;
const resetKeymapBtn = document.getElementById('reset-keymap-btn') as HTMLButtonElement;

const settingsModalEl = document.getElementById('settings-modal') as HTMLElement;
const openSettingsBtn = document.getElementById('open-settings-btn') as HTMLButtonElement;
const noticeOpenSettingsBtn = document.getElementById('notice-open-settings') as HTMLButtonElement;
const closeSettingsBtn = document.getElementById('close-settings-btn') as HTMLButtonElement;
const resetSettingsBtn = document.getElementById('reset-settings-btn') as HTMLButtonElement;
const exportConfigBtn = document.getElementById('export-config-btn') as HTMLButtonElement;
const settingsFormEl = document.getElementById('settings-form') as HTMLFormElement;

const cfgRomBaseEl = document.getElementById('cfg-rom-base') as HTMLInputElement;
const cfgBiosBaseEl = document.getElementById('cfg-bios-base') as HTMLInputElement;
const cfgCoverBaseEl = document.getElementById('cfg-cover-base') as HTMLInputElement;
const cfgCloudRetroEl = document.getElementById('cfg-cloudretro') as HTMLInputElement;
const cfgNetplayEl = document.getElementById('cfg-netplay') as HTMLInputElement;
const cfgIceEl = document.getElementById('cfg-ice') as HTMLTextAreaElement;

const quickRomModalEl = document.getElementById('quick-rom-modal') as HTMLElement;
const quickRomTitleEl = document.getElementById('quick-rom-title') as HTMLElement;
const quickRomDescEl = document.getElementById('quick-rom-desc') as HTMLElement;
const quickRomFileEl = document.getElementById('quick-rom-file') as HTMLInputElement;
const quickRomFileLabelEl = document.getElementById('quick-rom-file-label') as HTMLElement;
const quickRomFileNameEl = document.getElementById('quick-rom-file-name') as HTMLElement;
const quickBiosWrapEl = document.getElementById('quick-bios-wrap') as HTMLElement;
const quickBiosFileEl = document.getElementById('quick-bios-file') as HTMLInputElement;
const quickBiosFileLabelEl = document.getElementById('quick-bios-file-label') as HTMLElement;
const quickBiosFileNameEl = document.getElementById('quick-bios-file-name') as HTMLElement;
const closeQuickRomBtn = document.getElementById('close-quick-rom-btn') as HTMLButtonElement;
const quickGoSettingsBtn = document.getElementById('quick-go-settings') as HTMLButtonElement;
const quickLaunchBtn = document.getElementById('quick-launch-btn') as HTMLButtonElement;

const toastEl = document.getElementById('toast') as HTMLElement;

function showToast(message: string): void {
  toastEl.textContent = message;
  toastEl.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.hidden = true;
  }, 3200);
}

function updateStatusIndicators(): void {
  siteTitleEl.textContent = config.siteName;
  romNoticeEl.hidden = Boolean(config.romBaseUrl) || playMode === 'cloudretro';

  statusCloudRetroEl.textContent = config.cloudRetroUrl
    ? `已配置：${config.cloudRetroUrl}`
    : '未配置地址（请在源与联机配置中填入 VPS 地址）';

  statusNetplayEl.textContent = config.netplayServerUrl
    ? `已配置：${config.netplayServerUrl}`
    : '未配置地址（本地 60 帧可直接玩，远程联机需配置信令服）';
}

function syncModeUI(): void {
  const buttons = modeSegmentedEl.querySelectorAll<HTMLButtonElement>('[data-mode]');
  buttons.forEach((btn) => {
    const isActive = btn.dataset.mode === playMode;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-checked', String(isActive));
  });
  updateStatusIndicators();
}

function matchesPlatform(game: ArcadeGame): boolean {
  if (activePlatform === 'all') return true;
  if (activePlatform === 'cps') {
    return game.platform === 'cps1' || game.platform === 'cps2';
  }
  return game.platform === activePlatform;
}

function renderCatalog(): void {
  const keyword = searchTerm.trim().toLowerCase();
  const filtered = games.filter((game) => {
    if (!matchesPlatform(game)) return false;
    if (activeGenre !== 'all' && game.genre !== activeGenre) return false;
    if (!keyword) return true;
    const haystack = `${game.title} ${game.subtitle} ${game.publisher} ${game.rom} ${game.genre}`.toLowerCase();
    return haystack.includes(keyword);
  });

  cabinetGridEl.innerHTML = '';

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = '没有匹配当前筛选条件的街机机台，换个关键词试试。';
    cabinetGridEl.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const game of filtered) {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'cabinet-tile';
    tile.addEventListener('click', () => handleGameSelect(game));

    const media = document.createElement('div');
    media.className = 'cabinet-media';

    const coverUrl = resolveCoverUrl(config, game.cover);
    if (coverUrl) {
      const img = document.createElement('img');
      img.src = coverUrl;
      img.alt = game.title;
      img.loading = 'lazy';
      img.onerror = () => {
        media.innerHTML = buildMarqueeSvg(game);
      };
      media.appendChild(img);
    } else {
      media.innerHTML = buildMarqueeSvg(game);
    }

    const info = document.createElement('div');
    info.className = 'cabinet-info';

    const head = document.createElement('div');
    head.className = 'cabinet-head';

    const name = document.createElement('h3');
    name.className = 'cabinet-name';
    name.textContent = game.title;

    const year = document.createElement('span');
    year.className = 'cabinet-year';
    year.textContent = `${game.year}`;

    head.append(name, year);

    const sub = document.createElement('p');
    sub.className = 'cabinet-sub';
    sub.textContent = `${game.publisher} · ${game.genre} · 最多 ${game.players} 人`;

    info.append(head, sub);
    tile.append(media, info);
    fragment.appendChild(tile);
  }

  cabinetGridEl.appendChild(fragment);
}

function openCloudRetroRoom(game: ArcadeGame): void {
  if (!config.cloudRetroUrl) {
    showToast('请先在“源与联机配置”中填写 CloudRetro 服务器地址');
    openSettingsModal();
    return;
  }
  const targetUrl = `${config.cloudRetroUrl}/?game=${encodeURIComponent(game.cloudretroId || game.slug)}`;
  window.open(targetUrl, '_blank', 'noopener,noreferrer');
}

function handleGameSelect(game: ArcadeGame): void {
  if (playMode === 'cloudretro') {
    openCloudRetroRoom(game);
    return;
  }

  if (playMode === 'netplay' && !config.netplayServerUrl) {
    showToast('当前未配置 WebRTC Netplay 信令服地址，请先填写或切换本地 60 帧模式');
    openSettingsModal();
    return;
  }

  const romUrl = resolveRomUrl(config, game.rom);
  const biosUrl = resolveBiosUrl(config, game.bios);

  if (!romUrl) {
    openQuickRomModal(game);
    return;
  }

  openPlayerOverlay({
    type: 'SNK_LAUNCH',
    gameId: game.id,
    gameName: game.title,
    core: game.core,
    romUrl,
    biosUrl: biosUrl || undefined,
    dataPath: playMode === 'netplay' ? config.emulatorJsNetplayDataUrl : config.emulatorJsDataUrl,
    mode: playMode,
    netplayServerUrl: config.netplayServerUrl,
    iceServers: config.iceServers,
    crt: crtCheckboxEl.checked,
    keymap: { ...keymap },
    controlMode,
  });
}

function openQuickRomModal(game: ArcadeGame): void {
  quickTargetGame = game;
  quickRomFile = null;
  quickBiosFile = null;
  quickRomFileEl.value = '';
  quickBiosFileEl.value = '';

  quickRomTitleEl.textContent = `启动 ${game.title}`;
  quickRomDescEl.textContent = game.bios
    ? `未配置远程 R2 地址。选择本地的 ${game.rom} 与 ${game.bios} 即可直接运行，不会上传文件。`
    : `未配置远程 R2 地址。选择本地的 ${game.rom} 即可直接运行，不会上传文件。`;

  quickRomFileLabelEl.textContent = `选择游戏 ROM（${game.rom}）`;
  quickRomFileNameEl.textContent = '未选择文件';

  if (game.bios) {
    quickBiosWrapEl.hidden = false;
    quickBiosFileLabelEl.textContent = `选择基板 BIOS（${game.bios}）`;
    quickBiosFileNameEl.textContent = '未选择文件';
  } else {
    quickBiosWrapEl.hidden = true;
  }

  quickRomModalEl.hidden = false;
}

function closeQuickRomModal(): void {
  quickRomModalEl.hidden = true;
  quickTargetGame = null;
}

function syncPlayerKeyHint(): void {
  playerGameControlsEl.textContent =
    controlMode === 'mobile' ? MOBILE_CONTROL_SUMMARY : formatKeySummary(keymap);
}

function pushKeyMapToPlayer(): void {
  if (pendingLaunch) {
    pendingLaunch = { ...pendingLaunch, keymap: { ...keymap } };
  }
  activeIframe?.contentWindow?.postMessage(
    { type: 'SNK_KEYMAP', keymap: { ...keymap } },
    window.location.origin
  );
  syncPlayerKeyHint();
}

function pushControlModeToPlayer(): void {
  if (pendingLaunch) {
    pendingLaunch = { ...pendingLaunch, controlMode };
  }
  activeIframe?.contentWindow?.postMessage(
    { type: 'SNK_CONTROL_MODE', controlMode },
    window.location.origin
  );
  syncPlayerKeyHint();
}

function renderKeymapModal(): void {
  const buttons = controlModeSegmentedEl.querySelectorAll<HTMLButtonElement>('[data-control-mode]');
  buttons.forEach((btn) => {
    const isActive = btn.dataset.controlMode === controlMode;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-checked', String(isActive));
  });

  const modeLabel = controlMode === 'mobile' ? '手机触屏模式' : '电脑键盘模式';
  controlModeNoteEl.textContent = controlModeRemembered
    ? `当前为${modeLabel}（已记忆偏好，可随时切换并立即生效）`
    : `已自动检测为${modeLabel}并记忆（如连接键盘或手柄可随时切换）`;

  const isMobile = controlMode === 'mobile';
  pcKeymapPanelEl.hidden = isMobile;
  mobileKeymapPanelEl.hidden = !isMobile;
  resetKeymapBtn.hidden = isMobile;

  if (isMobile) {
    return;
  }

  keymapGroupsEl.innerHTML = '';
  const fragment = document.createDocumentFragment();

  for (const group of KEYMAP_GROUPS) {
    const section = document.createElement('div');
    section.className = 'keymap-group';

    const title = document.createElement('h3');
    title.className = 'keymap-group-title';
    title.textContent = group.title;

    const grid = document.createElement('div');
    grid.className = 'keymap-grid';

    for (const item of group.items) {
      const row = document.createElement('div');
      row.className = 'keymap-item';

      const labelWrap = document.createElement('div');
      labelWrap.className = 'keymap-label-wrap';

      const label = document.createElement('span');
      label.className = 'keymap-label';
      label.textContent = item.label;

      const hint = document.createElement('span');
      hint.className = 'keymap-hint';
      hint.textContent = item.hint;

      labelWrap.append(label, hint);

      const keyBtn = document.createElement('button');
      keyBtn.type = 'button';
      keyBtn.className = 'keymap-key-btn';
      const isListening = listeningAction === item.action;
      keyBtn.classList.toggle('is-listening', isListening);
      keyBtn.textContent = isListening ? '请按键...' : formatKeyCodeLabel(keymap[item.action]);
      keyBtn.addEventListener('click', () => {
        listeningAction = isListening ? null : item.action;
        renderKeymapModal();
      });

      row.append(labelWrap, keyBtn);
      grid.appendChild(row);
    }

    section.append(title, grid);
    fragment.appendChild(section);
  }

  keymapGroupsEl.appendChild(fragment);
}

function openKeymapModal(): void {
  listeningAction = null;
  renderKeymapModal();
  keymapModalEl.hidden = false;
}

function closeKeymapModal(): void {
  listeningAction = null;
  keymapModalEl.hidden = true;
  if (activeIframe?.contentWindow && !playerOverlayEl.hidden) {
    activeIframe.contentWindow.postMessage({ type: 'SNK_FOCUS' }, window.location.origin);
  }
}

function openPlayerOverlay(payload: PlayerLaunchPayload): void {
  closePlayerOverlay();

  pendingLaunch = payload;
  playerGameTitleEl.textContent =
    payload.mode === 'netplay' ? `${payload.gameName} · WebRTC 联机` : payload.gameName;
  syncPlayerKeyHint();
  crtCheckboxEl.checked = payload.crt;

  const iframe = document.createElement('iframe');
  iframe.className = 'player-iframe';
  iframe.src = '/player.html';
  iframe.title = `${payload.gameName} 街机模拟器`;
  iframe.allow = 'autoplay; fullscreen; gamepad';
  iframe.addEventListener('load', () => {
    if (activeIframe === iframe && iframe.contentWindow && pendingLaunch) {
      iframe.contentWindow.postMessage(pendingLaunch, window.location.origin);
    }
  });

  activeIframe = iframe;
  playerFrameWrapEl.appendChild(iframe);
  playerOverlayEl.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closePlayerOverlay(): void {
  closeKeymapModal();
  if (document.fullscreenElement) {
    void document.exitFullscreen().catch(() => {});
  }
  if (activeIframe) {
    activeIframe.remove();
    activeIframe = null;
  }
  pendingLaunch = null;
  playerOverlayEl.hidden = true;
  document.body.style.overflow = '';
}

function openSettingsModal(): void {
  cfgRomBaseEl.value = config.romBaseUrl;
  cfgBiosBaseEl.value = config.biosBaseUrl;
  cfgCoverBaseEl.value = config.coverBaseUrl;
  cfgCloudRetroEl.value = config.cloudRetroUrl;
  cfgNetplayEl.value = config.netplayServerUrl;
  cfgIceEl.value = JSON.stringify(config.iceServers, null, 2);
  settingsModalEl.hidden = false;
}

function closeSettingsModal(): void {
  settingsModalEl.hidden = true;
}

function bindEvents(): void {
  window.addEventListener('message', (event: MessageEvent) => {
    if (event.origin !== window.location.origin) return;
    const msg = event.data as { type?: string } | null;
    if (!msg || typeof msg !== 'object') return;
    if (
      msg.type === 'SNK_PLAYER_READY' &&
      activeIframe?.contentWindow &&
      event.source === activeIframe.contentWindow &&
      pendingLaunch
    ) {
      activeIframe.contentWindow.postMessage(pendingLaunch, window.location.origin);
    } else if (msg.type === 'SNK_CLOSE_REQUEST') {
      closePlayerOverlay();
    }
  });

  window.addEventListener('keydown', (event: KeyboardEvent) => {
    if (!keymapModalEl.hidden && listeningAction) {
      event.preventDefault();
      event.stopPropagation();

      if (event.key === 'Escape') {
        listeningAction = null;
        renderKeymapModal();
        return;
      }

      if (event.key === 'Meta' || event.key === 'OS') {
        return;
      }

      const code = event.keyCode || event.which;
      if (!code) return;

      const targetAction = listeningAction;
      const previousCode = keymap[targetAction];
      const conflictAction = (Object.keys(keymap) as ArcadeKeyAction[]).find(
        (action) => action !== targetAction && keymap[action] === code
      );

      keymap[targetAction] = code;
      if (conflictAction) {
        keymap[conflictAction] = previousCode;
      }

      saveKeyMap(keymap);
      listeningAction = null;
      renderKeymapModal();
      pushKeyMapToPlayer();
      showToast(
        conflictAction
          ? `已绑定为 ${formatKeyCodeLabel(code)}（并与冲突键位自动互换）`
          : `已绑定为 ${formatKeyCodeLabel(code)}`
      );
      return;
    }

    if (event.key === 'Escape') {
      if (!keymapModalEl.hidden) {
        closeKeymapModal();
      } else if (!settingsModalEl.hidden) {
        closeSettingsModal();
      } else if (!quickRomModalEl.hidden) {
        closeQuickRomModal();
      }
    }
  });

  platformTabsEl.addEventListener('click', (event: MouseEvent) => {
    const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-platform]');
    if (!btn) return;
    activePlatform = (btn.dataset.platform as typeof activePlatform) || 'all';
    platformTabsEl.querySelectorAll<HTMLButtonElement>('[data-platform]').forEach((item) => {
      const selected = item === btn;
      item.classList.toggle('is-active', selected);
      item.setAttribute('aria-selected', String(selected));
    });
    renderCatalog();
  });

  modeSegmentedEl.addEventListener('click', (event: MouseEvent) => {
    const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-mode]');
    if (!btn) return;
    playMode = (btn.dataset.mode as PlayMode) || 'local';
    syncModeUI();
  });

  genreSelectEl.addEventListener('change', () => {
    activeGenre = genreSelectEl.value;
    renderCatalog();
  });

  searchInputEl.addEventListener('input', () => {
    searchTerm = searchInputEl.value;
    renderCatalog();
  });

  // Local drag-and-drop ROM runner
  localRomInputEl.addEventListener('change', () => {
    localRomFile = localRomInputEl.files?.[0] || null;
    localRomNameEl.textContent = localRomFile ? localRomFile.name : '点击选择或拖拽 .zip 文件到这里';
  });

  localBiosInputEl.addEventListener('change', () => {
    localBiosFile = localBiosInputEl.files?.[0] || null;
    localBiosNameEl.textContent = localBiosFile ? localBiosFile.name : '可选 neogeo.zip 或 pgm.zip';
  });

  dropPanelEl.addEventListener('dragover', (event: DragEvent) => {
    event.preventDefault();
    dropPanelEl.classList.add('is-dragover');
  });

  dropPanelEl.addEventListener('dragleave', () => {
    dropPanelEl.classList.remove('is-dragover');
  });

  dropPanelEl.addEventListener('drop', (event: DragEvent) => {
    event.preventDefault();
    dropPanelEl.classList.remove('is-dragover');
    const files = Array.from(event.dataTransfer?.files || []);
    for (const file of files) {
      const lower = file.name.toLowerCase();
      if (lower === 'neogeo.zip' || lower === 'pgm.zip') {
        localBiosFile = file;
        localBiosNameEl.textContent = file.name;
      } else if (lower.endsWith('.zip') || lower.endsWith('.7z') || lower.endsWith('.rom')) {
        localRomFile = file;
        localRomNameEl.textContent = file.name;
      }
    }
    if (files.length > 0) {
      showToast('已识别拖入的文件，点击“启动本地机台”开始游戏');
    }
  });

  launchLocalBtn.addEventListener('click', () => {
    if (!localRomFile) {
      showToast('请先选择一个游戏 ROM 压缩包（例如 kof97.zip 或 dino.zip）');
      return;
    }
    const cleanName = localRomFile.name.replace(/\.[^.]+$/, '');
    openPlayerOverlay({
      type: 'SNK_LAUNCH',
      gameId: 9001,
      gameName: cleanName,
      core: localCoreSelectEl.value || 'arcade',
      romFile: localRomFile,
      biosFile: localBiosFile || undefined,
      dataPath: config.emulatorJsDataUrl,
      mode: 'local',
      netplayServerUrl: '',
      iceServers: config.iceServers,
      crt: config.defaultCrt,
      keymap: { ...keymap },
      controlMode,
    });
  });

  // Quick local ROM modal
  quickRomFileEl.addEventListener('change', () => {
    quickRomFile = quickRomFileEl.files?.[0] || null;
    quickRomFileNameEl.textContent = quickRomFile ? quickRomFile.name : '未选择文件';
  });

  quickBiosFileEl.addEventListener('change', () => {
    quickBiosFile = quickBiosFileEl.files?.[0] || null;
    quickBiosFileNameEl.textContent = quickBiosFile ? quickBiosFile.name : '未选择文件';
  });

  closeQuickRomBtn.addEventListener('click', closeQuickRomModal);

  quickGoSettingsBtn.addEventListener('click', () => {
    closeQuickRomModal();
    openSettingsModal();
  });

  quickLaunchBtn.addEventListener('click', () => {
    if (!quickTargetGame) return;
    if (!quickRomFile) {
      showToast(`请先选择 ${quickTargetGame.rom}`);
      return;
    }
    if (quickTargetGame.bios && !quickBiosFile) {
      showToast(`该机台需要同时选择 ${quickTargetGame.bios}`);
      return;
    }
    const target = quickTargetGame;
    const rom = quickRomFile;
    const bios = quickBiosFile || undefined;
    closeQuickRomModal();

    openPlayerOverlay({
      type: 'SNK_LAUNCH',
      gameId: target.id,
      gameName: target.title,
      core: target.core,
      romFile: rom,
      biosFile: bios,
      dataPath: playMode === 'netplay' ? config.emulatorJsNetplayDataUrl : config.emulatorJsDataUrl,
      mode: playMode === 'netplay' ? 'netplay' : 'local',
      netplayServerUrl: config.netplayServerUrl,
      iceServers: config.iceServers,
      crt: config.defaultCrt,
      keymap: { ...keymap },
      controlMode,
    });
  });

  // Player bar actions
  playerKeymapBtn.addEventListener('click', openKeymapModal);
  closeKeymapBtn.addEventListener('click', closeKeymapModal);
  doneKeymapBtn.addEventListener('click', closeKeymapModal);
  controlModeSegmentedEl.addEventListener('click', (event: MouseEvent) => {
    const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-control-mode]');
    if (!btn) return;
    const nextMode = btn.dataset.controlMode === 'mobile' ? 'mobile' : 'pc';
    if (nextMode === controlMode) return;
    controlMode = nextMode;
    controlModeRemembered = true;
    listeningAction = null;
    saveControlMode(controlMode);
    renderKeymapModal();
    pushControlModeToPlayer();
    showToast(controlMode === 'mobile' ? '已切换并记忆为手机触屏模式' : '已切换并记忆为电脑键盘模式');
  });
  keymapModalEl.addEventListener('click', (event: MouseEvent) => {
    if (event.target === keymapModalEl) {
      closeKeymapModal();
    }
  });
  resetKeymapBtn.addEventListener('click', () => {
    keymap = resetKeyMap();
    listeningAction = null;
    renderKeymapModal();
    pushKeyMapToPlayer();
    showToast('已恢复默认键位（WASD + HJKL）');
  });

  crtCheckboxEl.addEventListener('change', () => {
    activeIframe?.contentWindow?.postMessage(
      { type: 'SNK_CRT', enabled: crtCheckboxEl.checked },
      window.location.origin
    );
  });

  playerFullscreenBtn.addEventListener('click', () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void playerOverlayEl.requestFullscreen();
    }
  });

  playerCloseBtn.addEventListener('click', closePlayerOverlay);

  // Settings modal actions
  openSettingsBtn.addEventListener('click', openSettingsModal);
  noticeOpenSettingsBtn.addEventListener('click', openSettingsModal);
  closeSettingsBtn.addEventListener('click', closeSettingsModal);

  resetSettingsBtn.addEventListener('click', async () => {
    clearLocalConfig();
    config = await loadRuntimeConfig();
    updateStatusIndicators();
    renderCatalog();
    closeSettingsModal();
    showToast('已恢复为 config.json 默认配置');
  });

  exportConfigBtn.addEventListener('click', async () => {
    try {
      const parsedIce = JSON.parse(cfgIceEl.value || '[]') as IceServerConfig[];
      const exported = normalizeConfig({
        ...config,
        romBaseUrl: cfgRomBaseEl.value,
        biosBaseUrl: cfgBiosBaseEl.value,
        coverBaseUrl: cfgCoverBaseEl.value,
        cloudRetroUrl: cfgCloudRetroEl.value,
        netplayServerUrl: cfgNetplayEl.value,
        iceServers: parsedIce,
      });
      await navigator.clipboard.writeText(JSON.stringify(exported, null, 2));
      showToast('已复制 JSON，可直接粘贴到 public/config.json');
    } catch {
      showToast('ICE 服务器 JSON 格式有误，请检查后再复制');
    }
  });

  settingsFormEl.addEventListener('submit', (event: SubmitEvent) => {
    event.preventDefault();
    let parsedIce: IceServerConfig[];
    try {
      parsedIce = JSON.parse(cfgIceEl.value || '[]') as IceServerConfig[];
      if (!Array.isArray(parsedIce)) throw new Error('not array');
    } catch {
      showToast('ICE 服务器配置必须是合法 JSON 数组');
      return;
    }

    config = normalizeConfig({
      ...config,
      romBaseUrl: cfgRomBaseEl.value,
      biosBaseUrl: cfgBiosBaseEl.value,
      coverBaseUrl: cfgCoverBaseEl.value,
      cloudRetroUrl: cfgCloudRetroEl.value,
      netplayServerUrl: cfgNetplayEl.value,
      iceServers: parsedIce,
    });
    saveLocalConfig(config);
    updateStatusIndicators();
    renderCatalog();
    closeSettingsModal();
    showToast('配置已保存到当前浏览器');
  });
}

async function init(): Promise<void> {
  config = await loadRuntimeConfig();
  playMode = config.defaultMode || 'local';
  crtCheckboxEl.checked = config.defaultCrt;

  try {
    const res = await fetch('/games.json');
    if (res.ok) {
      games = (await res.json()) as ArcadeGame[];
    }
  } catch {
    showToast('无法加载机台列表 games.json');
  }

  bindEvents();
  syncModeUI();
  renderCatalog();
}

void init();
