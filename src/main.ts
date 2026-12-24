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
  loadTouchPadStyle,
  resetKeyMap,
  saveControlMode,
  saveKeyMap,
  saveTouchPadStyle,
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
  TouchPadStyle,
} from './types';

const RECENT_STORAGE_KEY = 'snk-arcade-web:recent:v1';

const initialControlMode = loadControlMode();

let games: ArcadeGame[] = [];
let config: RuntimeConfig;
let keymap: ArcadeKeyMap = loadKeyMap();
let controlMode: ControlMode = initialControlMode.mode;
let controlModeRemembered: boolean = initialControlMode.remembered;
let touchPadStyle: TouchPadStyle = loadTouchPadStyle();
let listeningAction: ArcadeKeyAction | null = null;

let selectedGame: ArcadeGame | null = null;
let recentSlugs: string[] = loadRecentSlugs();
let activeFilter = 'all';
let searchTerm = '';
let sidebarSearchTerm = '';
let playMode: PlayMode = 'local';

let localRomFile: File | null = null;
let localBiosFile: File | null = null;

let quickTargetGame: ArcadeGame | null = null;
let quickRomFile: File | null = null;
let quickBiosFile: File | null = null;

let activeIframe: HTMLIFrameElement | null = null;
let pendingLaunch: PlayerLaunchPayload | null = null;
let toastTimer: number | undefined;

// Header & Steam Layout Elements
const siteTitleEl = document.getElementById('site-title') as HTMLElement;
const searchInputEl = document.getElementById('search-input') as HTMLInputElement;
const openLocalModalBtn = document.getElementById('open-local-modal-btn') as HTMLButtonElement;
const openKeymapTopBtn = document.getElementById('open-keymap-top-btn') as HTMLButtonElement;
const openSettingsBtn = document.getElementById('open-settings-btn') as HTMLButtonElement;

// Left Steam Sidebar
const sidebarSearchEl = document.getElementById('sidebar-search') as HTMLInputElement;
const recentSectionEl = document.getElementById('recent-section') as HTMLElement;
const recentListEl = document.getElementById('recent-list') as HTMLElement;
const allGamesHeadingEl = document.getElementById('all-games-heading') as HTMLElement;
const sidebarListEl = document.getElementById('sidebar-list') as HTMLElement;

// Hero Spotlight
const heroBackdropEl = document.getElementById('hero-backdrop') as HTMLElement;
const heroTitleEl = document.getElementById('hero-title') as HTMLElement;
const heroMetaEl = document.getElementById('hero-meta') as HTMLElement;
const heroPlayBtn = document.getElementById('hero-play-btn') as HTMLButtonElement;
const modeSegmentedEl = document.getElementById('mode-segmented') as HTMLElement;
const heroControlsTipEl = document.getElementById('hero-controls-tip') as HTMLElement;

// Shelf
const romNoticeEl = document.getElementById('rom-notice') as HTMLElement;
const noticeOpenSettingsBtn = document.getElementById('notice-open-settings') as HTMLButtonElement;
const shelfTitleEl = document.getElementById('shelf-title') as HTMLElement;
const platformTabsEl = document.getElementById('platform-tabs') as HTMLElement;
const cabinetGridEl = document.getElementById('cabinet-grid') as HTMLElement;

// Player Overlay
const playerOverlayEl = document.getElementById('player-overlay') as HTMLElement;
const playerGameTitleEl = document.getElementById('player-game-title') as HTMLElement;
const playerGameControlsEl = document.getElementById('player-game-controls') as HTMLElement;
const playerFrameWrapEl = document.getElementById('player-frame-wrap') as HTMLElement;
const playerKeymapBtn = document.getElementById('player-keymap-btn') as HTMLButtonElement;
const crtCheckboxEl = document.getElementById('crt-checkbox') as HTMLInputElement;
const playerFullscreenBtn = document.getElementById('player-fullscreen-btn') as HTMLButtonElement;
const playerCloseBtn = document.getElementById('player-close-btn') as HTMLButtonElement;

// Keymap & Mode Modal
const keymapModalEl = document.getElementById('keymap-modal') as HTMLElement;
const controlModeSegmentedEl = document.getElementById('control-mode-segmented') as HTMLElement;
const controlModeNoteEl = document.getElementById('control-mode-note') as HTMLElement;
const touchPadSegmentedEl = document.getElementById('touch-pad-segmented') as HTMLElement;
const pcKeymapPanelEl = document.getElementById('pc-keymap-panel') as HTMLElement;
const mobileKeymapPanelEl = document.getElementById('mobile-keymap-panel') as HTMLElement;
const keymapGroupsEl = document.getElementById('keymap-groups') as HTMLElement;
const closeKeymapBtn = document.getElementById('close-keymap-btn') as HTMLButtonElement;
const doneKeymapBtn = document.getElementById('done-keymap-btn') as HTMLButtonElement;
const resetKeymapBtn = document.getElementById('reset-keymap-btn') as HTMLButtonElement;

// Local ROM Modal
const localRomModalEl = document.getElementById('local-rom-modal') as HTMLElement;
const closeLocalModalBtn = document.getElementById('close-local-modal-btn') as HTMLButtonElement;
const dropPanelEl = document.getElementById('drop-panel') as HTMLElement;
const localRomInputEl = document.getElementById('local-rom-input') as HTMLInputElement;
const localBiosInputEl = document.getElementById('local-bios-input') as HTMLInputElement;
const localRomNameEl = document.getElementById('local-rom-name') as HTMLElement;
const localBiosNameEl = document.getElementById('local-bios-name') as HTMLElement;
const localCoreSelectEl = document.getElementById('local-core-select') as HTMLSelectElement;
const launchLocalBtn = document.getElementById('launch-local-btn') as HTMLButtonElement;

// Settings Modal
const settingsModalEl = document.getElementById('settings-modal') as HTMLElement;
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

// Quick Missing ROM Modal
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

function loadRecentSlugs(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((s): s is string => typeof s === 'string').slice(0, 4);
      }
    }
  } catch {
    // Ignore
  }
  return [];
}

function recordRecentGame(slug: string): void {
  recentSlugs = [slug, ...recentSlugs.filter((item) => item !== slug)].slice(0, 4);
  try {
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(recentSlugs));
  } catch {
    // Ignore
  }
  renderSidebar();
}

function showToast(message: string): void {
  toastEl.textContent = message;
  toastEl.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.hidden = true;
  }, 3000);
}

function updateStatusIndicators(): void {
  siteTitleEl.textContent = config.siteName.replace(/\s*街机厅$/, '') || 'NEO·HALL';
  romNoticeEl.hidden = Boolean(config.romBaseUrl) || playMode === 'cloudretro';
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

function syncControlsHint(): void {
  const summary = controlMode === 'mobile' ? MOBILE_CONTROL_SUMMARY : formatKeySummary(keymap);
  playerGameControlsEl.textContent = summary;
  heroControlsTipEl.textContent =
    controlMode === 'mobile'
      ? `手机触屏（${touchPadStyle === 'dpad' ? '独立上下左右' : '精准摇杆'}）：满屏透明按键 · 顶部投币开始（开打自动隐藏）`
      : `电脑键盘：${summary}`;
}

function selectHeroGame(game: ArcadeGame): void {
  selectedGame = game;
  heroTitleEl.textContent = game.title;
  heroMetaEl.textContent = `${game.publisher} · ${game.year} · ${game.genre} · 支持 ${game.players} 人`;

  const coverUrl = resolveCoverUrl(config, game.cover);
  if (coverUrl) {
    heroBackdropEl.style.backgroundImage = `url("${coverUrl}")`;
  } else {
    heroBackdropEl.style.backgroundImage = `linear-gradient(135deg, ${game.palette[0]}, ${game.palette[1]})`;
  }

  // Highlight selected item across sidebar & grid
  sidebarListEl.querySelectorAll<HTMLButtonElement>('.sidebar-item').forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.slug === game.slug);
  });
  recentListEl.querySelectorAll<HTMLButtonElement>('.sidebar-item').forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.slug === game.slug);
  });
  cabinetGridEl.querySelectorAll<HTMLButtonElement>('.cabinet-tile').forEach((tile) => {
    tile.classList.toggle('is-selected', tile.dataset.slug === game.slug);
  });
}

function buildSidebarItem(game: ArcadeGame): HTMLLIElement {
  const li = document.createElement('li');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'sidebar-item';
  btn.dataset.slug = game.slug;
  if (selectedGame?.slug === game.slug) {
    btn.classList.add('is-selected');
  }

  const coverUrl = resolveCoverUrl(config, game.cover);
  if (coverUrl) {
    const img = document.createElement('img');
    img.className = 'sidebar-thumb';
    img.src = coverUrl;
    img.alt = '';
    img.loading = 'lazy';
    btn.appendChild(img);
  }

  const name = document.createElement('span');
  name.className = 'sidebar-name';
  name.textContent = game.title;
  btn.appendChild(name);

  btn.addEventListener('click', () => {
    selectHeroGame(game);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  btn.addEventListener('dblclick', () => {
    handleGameLaunch(game);
  });

  li.appendChild(btn);
  return li;
}

function renderSidebar(): void {
  const kw = sidebarSearchTerm.trim().toLowerCase();

  // Recently played
  const recentGames = recentSlugs
    .map((slug) => games.find((g) => g.slug === slug))
    .filter((g): g is ArcadeGame => Boolean(g));

  recentListEl.innerHTML = '';
  if (recentGames.length > 0 && !kw) {
    recentSectionEl.hidden = false;
    const frag = document.createDocumentFragment();
    for (const game of recentGames) {
      frag.appendChild(buildSidebarItem(game));
    }
    recentListEl.appendChild(frag);
  } else {
    recentSectionEl.hidden = true;
  }

  // All games
  const filteredSidebar = games.filter((game) => {
    if (!kw) return true;
    const hay = `${game.title} ${game.subtitle} ${game.publisher} ${game.rom} ${game.genre}`.toLowerCase();
    return hay.includes(kw);
  });

  allGamesHeadingEl.textContent = `全部游戏 (${filteredSidebar.length})`;
  sidebarListEl.innerHTML = '';
  const allFrag = document.createDocumentFragment();
  for (const game of filteredSidebar) {
    allFrag.appendChild(buildSidebarItem(game));
  }
  sidebarListEl.appendChild(allFrag);
}

function matchesShelfFilter(game: ArcadeGame): boolean {
  if (activeFilter === 'all') return true;
  if (activeFilter === 'cps') return game.platform === 'cps1' || game.platform === 'cps2';
  if (activeFilter === 'neogeo' || activeFilter === 'pgm') return game.platform === activeFilter;
  if (activeFilter === '格斗') return game.genre === '格斗';
  if (activeFilter === '动作') return game.genre === '动作射击' || game.genre === '清版闯关';
  return true;
}

function renderCatalog(): void {
  const keyword = searchTerm.trim().toLowerCase();
  const filtered = games.filter((game) => {
    if (!matchesShelfFilter(game)) return false;
    if (!keyword) return true;
    const haystack = `${game.title} ${game.subtitle} ${game.publisher} ${game.rom} ${game.genre}`.toLowerCase();
    return haystack.includes(keyword);
  });

  shelfTitleEl.textContent = keyword ? `搜索结果 (${filtered.length})` : `精选游戏库 (${filtered.length})`;
  cabinetGridEl.innerHTML = '';

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = '没有找到匹配的游戏，换个关键词试试。';
    cabinetGridEl.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const game of filtered) {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'cabinet-tile';
    tile.dataset.slug = game.slug;
    if (selectedGame?.slug === game.slug) {
      tile.classList.add('is-selected');
    }
    // 1-click foolproof launch directly from any game capsule!
    tile.addEventListener('click', () => {
      selectHeroGame(game);
      handleGameLaunch(game);
    });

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
    showToast('当前尚未配置云端房间地址，请先在右上角「设置」中填写');
    openSettingsModal();
    return;
  }
  recordRecentGame(game.slug);
  const targetUrl = `${config.cloudRetroUrl}/?game=${encodeURIComponent(game.cloudretroId || game.slug)}`;
  window.open(targetUrl, '_blank', 'noopener,noreferrer');
}

function handleGameLaunch(game: ArcadeGame): void {
  if (playMode === 'cloudretro') {
    openCloudRetroRoom(game);
    return;
  }

  if (playMode === 'netplay' && !config.netplayServerUrl) {
    showToast('当前未配置好友联机地址，请先在「设置」中填写或切换「直接开玩」');
    openSettingsModal();
    return;
  }

  const romUrl = resolveRomUrl(config, game.rom);
  const biosUrl = resolveBiosUrl(config, game.bios);

  if (!romUrl) {
    openQuickRomModal(game);
    return;
  }

  recordRecentGame(game.slug);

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
    touchPadStyle,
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
    ? `未配置云端资源地址。直接选择本地的 ${game.rom} 与 ${game.bios} 即可开玩，文件仅在本地运行。`
    : `未配置云端资源地址。直接选择本地的 ${game.rom} 即可开玩，文件仅在本地运行。`;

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

function openLocalRomModal(): void {
  localRomModalEl.hidden = false;
}

function closeLocalRomModal(): void {
  localRomModalEl.hidden = true;
}

function pushKeyMapToPlayer(): void {
  if (pendingLaunch) {
    pendingLaunch = { ...pendingLaunch, keymap: { ...keymap } };
  }
  activeIframe?.contentWindow?.postMessage(
    { type: 'SNK_KEYMAP', keymap: { ...keymap } },
    window.location.origin
  );
  syncControlsHint();
}

function pushControlModeToPlayer(): void {
  playerOverlayEl.classList.toggle('is-mobile-mode', controlMode === 'mobile');
  if (pendingLaunch) {
    pendingLaunch = { ...pendingLaunch, controlMode };
  }
  activeIframe?.contentWindow?.postMessage(
    { type: 'SNK_CONTROL_MODE', controlMode },
    window.location.origin
  );
  syncControlsHint();
}

function pushTouchPadStyleToPlayer(): void {
  if (pendingLaunch) {
    pendingLaunch = { ...pendingLaunch, touchPadStyle };
  }
  activeIframe?.contentWindow?.postMessage(
    { type: 'SNK_TOUCH_PAD', touchPadStyle },
    window.location.origin
  );
  syncControlsHint();
}

function renderKeymapModal(): void {
  controlModeSegmentedEl.querySelectorAll<HTMLButtonElement>('[data-control-mode]').forEach((btn) => {
    const isActive = btn.dataset.controlMode === controlMode;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-checked', String(isActive));
  });

  touchPadSegmentedEl.querySelectorAll<HTMLButtonElement>('[data-touch-pad]').forEach((btn) => {
    const isActive = btn.dataset.touchPad === touchPadStyle;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-checked', String(isActive));
  });

  const modeLabel = controlMode === 'mobile' ? '手机触屏模式' : '电脑键盘模式';
  controlModeNoteEl.textContent = controlModeRemembered
    ? `当前为${modeLabel}（已记住偏好，随时可切并立即生效）`
    : `已自动识别为${modeLabel}并记住（可随时手动切换）`;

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
  if (document.fullscreenElement) {
    void document.exitFullscreen().catch(() => {});
  }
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

function togglePlayerFullscreen(): void {
  if (document.fullscreenElement) {
    void document.exitFullscreen().catch(() => {});
  } else {
    void playerOverlayEl.requestFullscreen().catch(() => {});
  }
}

function openPlayerOverlay(payload: PlayerLaunchPayload): void {
  closePlayerOverlay();

  pendingLaunch = payload;
  playerOverlayEl.classList.toggle('is-mobile-mode', payload.controlMode === 'mobile');
  playerGameTitleEl.textContent =
    payload.mode === 'netplay' ? `${payload.gameName} · 好友联机` : payload.gameName;
  syncControlsHint();
  crtCheckboxEl.checked = payload.crt;

  const iframe = document.createElement('iframe');
  iframe.className = 'player-iframe';
  iframe.src = '/player.html';
  iframe.title = `${payload.gameName} 街机播放器`;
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
    const msg = event.data as { type?: string; touchPadStyle?: TouchPadStyle } | null;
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
    } else if (msg.type === 'SNK_OPEN_KEYMAP') {
      openKeymapModal();
    } else if (msg.type === 'SNK_TOGGLE_FULLSCREEN') {
      togglePlayerFullscreen();
    } else if (msg.type === 'SNK_TOUCH_PAD_CHANGED' && msg.touchPadStyle) {
      touchPadStyle = msg.touchPadStyle === 'stick' ? 'stick' : 'dpad';
      saveTouchPadStyle(touchPadStyle);
      if (pendingLaunch) {
        pendingLaunch = { ...pendingLaunch, touchPadStyle };
      }
      syncControlsHint();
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
          ? `已绑定为 ${formatKeyCodeLabel(code)}（已与冲突键自动互换）`
          : `已绑定为 ${formatKeyCodeLabel(code)}`
      );
      return;
    }

    if (event.key === 'Escape') {
      if (!keymapModalEl.hidden) {
        closeKeymapModal();
      } else if (!localRomModalEl.hidden) {
        closeLocalRomModal();
      } else if (!settingsModalEl.hidden) {
        closeSettingsModal();
      } else if (!quickRomModalEl.hidden) {
        closeQuickRomModal();
      }
    }
  });

  // Hero Play CTA
  heroPlayBtn.addEventListener('click', () => {
    const target = selectedGame || games[0];
    if (target) {
      handleGameLaunch(target);
    }
  });

  // Play mode switcher
  modeSegmentedEl.addEventListener('click', (event: MouseEvent) => {
    const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-mode]');
    if (!btn) return;
    playMode = (btn.dataset.mode as PlayMode) || 'local';
    syncModeUI();
  });

  // Shelf filter tabs
  platformTabsEl.addEventListener('click', (event: MouseEvent) => {
    const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-filter]');
    if (!btn) return;
    activeFilter = btn.dataset.filter || 'all';
    platformTabsEl.querySelectorAll<HTMLButtonElement>('[data-filter]').forEach((item) => {
      const selected = item === btn;
      item.classList.toggle('is-active', selected);
      item.setAttribute('aria-selected', String(selected));
    });
    renderCatalog();
  });

  // Search inputs
  searchInputEl.addEventListener('input', () => {
    searchTerm = searchInputEl.value;
    renderCatalog();
  });

  sidebarSearchEl.addEventListener('input', () => {
    sidebarSearchTerm = sidebarSearchEl.value;
    renderSidebar();
  });

  // Top nav modal triggers
  openLocalModalBtn.addEventListener('click', openLocalRomModal);
  closeLocalModalBtn.addEventListener('click', closeLocalRomModal);
  localRomModalEl.addEventListener('click', (event: MouseEvent) => {
    if (event.target === localRomModalEl) closeLocalRomModal();
  });
  openKeymapTopBtn.addEventListener('click', openKeymapModal);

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
      showToast('已识别拖入的文件，点击「立即开玩」即可启动');
    }
  });

  launchLocalBtn.addEventListener('click', () => {
    if (!localRomFile) {
      showToast('请先选择一个游戏 ROM 压缩包（例如 kof97.zip 或 dino.zip）');
      return;
    }
    const cleanName = localRomFile.name.replace(/\.[^.]+$/, '');
    closeLocalRomModal();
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
      touchPadStyle,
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
      showToast(`该游戏需要同时选择 ${quickTargetGame.bios}`);
      return;
    }
    const target = quickTargetGame;
    const rom = quickRomFile;
    const bios = quickBiosFile || undefined;
    closeQuickRomModal();
    recordRecentGame(target.slug);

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
      touchPadStyle,
    });
  });

  // Player bar & Keymap Modal actions
  playerKeymapBtn.addEventListener('click', openKeymapModal);
  closeKeymapBtn.addEventListener('click', closeKeymapModal);
  doneKeymapBtn.addEventListener('click', closeKeymapModal);

  controlModeSegmentedEl.addEventListener('click', (event: MouseEvent) => {
    const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-control-mode]');
    if (!btn) return;
    const nextMode: ControlMode = btn.dataset.controlMode === 'mobile' ? 'mobile' : 'pc';
    if (nextMode === controlMode) return;
    controlMode = nextMode;
    controlModeRemembered = true;
    listeningAction = null;
    saveControlMode(controlMode);
    renderKeymapModal();
    pushControlModeToPlayer();
    showToast(controlMode === 'mobile' ? '已切换并记忆为手机触屏模式' : '已切换并记忆为电脑键盘模式');
  });

  touchPadSegmentedEl.addEventListener('click', (event: MouseEvent) => {
    const btn = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-touch-pad]');
    if (!btn) return;
    const nextStyle: TouchPadStyle = btn.dataset.touchPad === 'stick' ? 'stick' : 'dpad';
    if (nextStyle === touchPadStyle) return;
    touchPadStyle = nextStyle;
    saveTouchPadStyle(touchPadStyle);
    renderKeymapModal();
    pushTouchPadStyleToPlayer();
    showToast(touchPadStyle === 'dpad' ? '已切换为独立上下左右方向键' : '已切换为精准街机摇杆');
  });

  keymapModalEl.addEventListener('click', (event: MouseEvent) => {
    if (event.target === keymapModalEl) closeKeymapModal();
  });

  resetKeymapBtn.addEventListener('click', () => {
    keymap = resetKeyMap();
    listeningAction = null;
    renderKeymapModal();
    pushKeyMapToPlayer();
    showToast('已恢复默认键位（WSAD + HJKL）');
  });

  crtCheckboxEl.addEventListener('change', () => {
    activeIframe?.contentWindow?.postMessage(
      { type: 'SNK_CRT', enabled: crtCheckboxEl.checked },
      window.location.origin
    );
  });

  playerFullscreenBtn.addEventListener('click', togglePlayerFullscreen);
  playerCloseBtn.addEventListener('click', closePlayerOverlay);

  // Settings modal actions
  openSettingsBtn.addEventListener('click', openSettingsModal);
  noticeOpenSettingsBtn.addEventListener('click', openSettingsModal);
  closeSettingsBtn.addEventListener('click', closeSettingsModal);
  settingsModalEl.addEventListener('click', (event: MouseEvent) => {
    if (event.target === settingsModalEl) closeSettingsModal();
  });

  resetSettingsBtn.addEventListener('click', async () => {
    clearLocalConfig();
    config = await loadRuntimeConfig();
    updateStatusIndicators();
    renderCatalog();
    closeSettingsModal();
    showToast('已恢复默认资源与联机配置');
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
      showToast('已复制配置 JSON');
    } catch {
      showToast('ICE 配置 JSON 格式有误，请检查');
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
    showToast('无法加载游戏库列表 games.json');
  }

  bindEvents();
  syncModeUI();
  syncControlsHint();

  const initialHero =
    (recentSlugs[0] && games.find((g) => g.slug === recentSlugs[0])) || games[0] || null;
  if (initialHero) {
    selectHeroGame(initialHero);
  }

  renderSidebar();
  renderCatalog();
}

void init();
