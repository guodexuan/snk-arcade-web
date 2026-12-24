import './style.css';
import {
  loadRuntimeConfig,
  resolveBiosUrl,
  resolveCoverUrl,
  resolveRomUrl,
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
  CloudLaunchPayload,
  ControlMode,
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

let activeIframe: HTMLIFrameElement | null = null;
let pendingLaunch: PlayerLaunchPayload | CloudLaunchPayload | null = null;
let activeCloudRoomId = '';
let activeCloudGameSlug = '';
let activeCloudSeat = 0;
let activeCloudIsHost = false;
let toastTimer: number | undefined;
let actionOpenSlug: string | null = null;
let activeBackdropSlot: 'a' | 'b' = 'a';
let activeBackdropValue = '';
let backdropRequestSeq = 0;

// Full-Viewport Dynamic Backdrop
const pageBackdropA = document.getElementById('page-backdrop-a') as HTMLElement;
const pageBackdropB = document.getElementById('page-backdrop-b') as HTMLElement;

// Header
const siteTitleEl = document.getElementById('site-title') as HTMLElement;
const searchInputEl = document.getElementById('search-input') as HTMLInputElement;
const openKeymapTopBtn = document.getElementById('open-keymap-top-btn') as HTMLButtonElement;

// Left Sidebar
const recentSectionEl = document.getElementById('recent-section') as HTMLElement;
const recentListEl = document.getElementById('recent-list') as HTMLElement;
const allGamesHeadingEl = document.getElementById('all-games-heading') as HTMLElement;
const sidebarListEl = document.getElementById('sidebar-list') as HTMLElement;

// Hero Spotlight
const heroTitleEl = document.getElementById('hero-title') as HTMLElement;
const heroMetaEl = document.getElementById('hero-meta') as HTMLElement;
const heroPlayBtn = document.getElementById('hero-play-btn') as HTMLButtonElement;
const heroCoopBtn = document.getElementById('hero-coop-btn') as HTMLButtonElement;

// Shelf
const shelfTitleEl = document.getElementById('shelf-title') as HTMLElement;
const platformTabsEl = document.getElementById('platform-tabs') as HTMLElement;
const cabinetGridEl = document.getElementById('cabinet-grid') as HTMLElement;

// Player Overlay
const playerOverlayEl = document.getElementById('player-overlay') as HTMLElement;
const playerGameTitleEl = document.getElementById('player-game-title') as HTMLElement;
const playerGameControlsEl = document.getElementById('player-game-controls') as HTMLElement;
const playerFrameWrapEl = document.getElementById('player-frame-wrap') as HTMLElement;
const cloudRoomControlsEl = document.getElementById('cloud-room-controls') as HTMLElement;
const cloudSeatBtn = document.getElementById('cloud-seat-btn') as HTMLButtonElement;
const cloudInviteBtn = document.getElementById('cloud-invite-btn') as HTMLButtonElement;
const playerKeymapBtn = document.getElementById('player-keymap-btn') as HTMLButtonElement;
const crtCheckboxEl = document.getElementById('crt-checkbox') as HTMLInputElement;
const playerFullscreenBtn = document.getElementById('player-fullscreen-btn') as HTMLButtonElement;
const playerCloseBtn = document.getElementById('player-close-btn') as HTMLButtonElement;

// Keymap Modal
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
  }, 2800);
}

function syncControlsHint(): void {
  playerGameControlsEl.textContent =
    controlMode === 'mobile' ? MOBILE_CONTROL_SUMMARY : formatKeySummary(keymap);
}

function applyPageBackdrop(bgValue: string): void {
  if (bgValue === activeBackdropValue) return;
  activeBackdropValue = bgValue;

  const currentEl = activeBackdropSlot === 'a' ? pageBackdropA : pageBackdropB;
  const nextEl = activeBackdropSlot === 'a' ? pageBackdropB : pageBackdropA;

  if (!currentEl.style.backgroundImage) {
    currentEl.style.backgroundImage = bgValue;
    currentEl.classList.add('is-visible');
    nextEl.classList.remove('is-visible');
    return;
  }

  nextEl.style.backgroundImage = bgValue;
  nextEl.classList.add('is-visible');
  currentEl.classList.remove('is-visible');
  activeBackdropSlot = activeBackdropSlot === 'a' ? 'b' : 'a';
}

function setFullPageBackdrop(game: ArcadeGame): void {
  const coverUrl = resolveCoverUrl(config, game.cover);
  const fallbackGradient = `linear-gradient(135deg, ${game.palette[0]}, ${game.palette[1]})`;

  if (!coverUrl) {
    applyPageBackdrop(fallbackGradient);
    return;
  }

  const bgValue = `url("${coverUrl}")`;
  if (bgValue === activeBackdropValue) return;

  const reqId = ++backdropRequestSeq;
  const preloader = new Image();
  preloader.onload = () => {
    if (reqId !== backdropRequestSeq) return;
    applyPageBackdrop(bgValue);
  };
  preloader.onerror = () => {
    if (reqId !== backdropRequestSeq) return;
    applyPageBackdrop(fallbackGradient);
  };
  preloader.src = coverUrl;
  if (preloader.complete && preloader.naturalWidth > 0) {
    applyPageBackdrop(bgValue);
  }
}

function selectHeroGame(game: ArcadeGame, options: { revealCardAction?: boolean } = {}): void {
  selectedGame = game;
  if (options.revealCardAction) {
    actionOpenSlug = game.slug;
  }

  heroTitleEl.textContent = game.title;
  heroMetaEl.textContent = `${game.year} · ${game.genre}`;
  setFullPageBackdrop(game);

  sidebarListEl.querySelectorAll<HTMLButtonElement>('.sidebar-item').forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.slug === game.slug);
  });
  recentListEl.querySelectorAll<HTMLButtonElement>('.sidebar-item').forEach((btn) => {
    btn.classList.toggle('is-selected', btn.dataset.slug === game.slug);
  });
  cabinetGridEl.querySelectorAll<HTMLElement>('.cabinet-tile').forEach((tile) => {
    const isSel = tile.dataset.slug === game.slug;
    const isOpen = actionOpenSlug !== null && tile.dataset.slug === actionOpenSlug;
    tile.classList.toggle('is-selected', isSel);
    tile.classList.toggle('is-action-open', isOpen);
    tile.setAttribute('aria-pressed', String(isSel));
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
    selectHeroGame(game, { revealCardAction: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  btn.addEventListener('dblclick', () => {
    handleGameLaunch(game);
  });

  li.appendChild(btn);
  return li;
}

function renderSidebar(): void {
  const kw = searchTerm.trim().toLowerCase();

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

  const filteredSidebar = games.filter((game) => {
    if (!kw) return true;
    const hay = `${game.title} ${game.subtitle} ${game.publisher} ${game.genre}`.toLowerCase();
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
  if (activeFilter === '格斗') return game.genre === '格斗';
  if (activeFilter === '动作') return game.genre === '动作射击' || game.genre === '清版闯关';
  return true;
}

function renderCatalog(): void {
  const keyword = searchTerm.trim().toLowerCase();
  const filtered = games.filter((game) => {
    if (!matchesShelfFilter(game)) return false;
    if (!keyword) return true;
    const haystack = `${game.title} ${game.subtitle} ${game.publisher} ${game.genre}`.toLowerCase();
    return haystack.includes(keyword);
  });

  shelfTitleEl.textContent = keyword ? `搜索结果 (${filtered.length})` : `全部游戏 (${filtered.length})`;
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
    const tile = document.createElement('article');
    tile.className = 'cabinet-tile';
    tile.tabIndex = 0;
    tile.setAttribute('role', 'button');
    tile.setAttribute('aria-label', `预览 ${game.title}`);
    tile.dataset.slug = game.slug;

    const isSel = selectedGame?.slug === game.slug;
    const isOpen = actionOpenSlug !== null && actionOpenSlug === game.slug;
    if (isSel) {
      tile.classList.add('is-selected');
    }
    if (isOpen) {
      tile.classList.add('is-action-open');
    }
    tile.setAttribute('aria-pressed', String(isSel));

    tile.addEventListener('click', () => {
      selectHeroGame(game, { revealCardAction: true });
    });

    tile.addEventListener('keydown', (event: KeyboardEvent) => {
      if (event.target !== tile) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        selectHeroGame(game, { revealCardAction: true });
      }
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

    const actionOverlay = document.createElement('div');
    actionOverlay.className = 'card-action-overlay';

    const enterBtn = document.createElement('button');
    enterBtn.type = 'button';
    enterBtn.className = 'card-enter-btn';
    enterBtn.innerHTML = '<span class="play-triangle" aria-hidden="true">▶</span><span>进入游戏</span>';
    enterBtn.addEventListener('click', (event: MouseEvent) => {
      event.stopPropagation();
      selectHeroGame(game, { revealCardAction: true });
      handleGameLaunch(game);
    });

    const coopBtn = document.createElement('button');
    coopBtn.type = 'button';
    coopBtn.className = 'card-coop-btn';
    coopBtn.textContent = '好友联机';
    coopBtn.addEventListener('click', (event: MouseEvent) => {
      event.stopPropagation();
      selectHeroGame(game, { revealCardAction: true });
      handleCloudLaunch(game);
    });

    actionOverlay.append(enterBtn, coopBtn);
    media.appendChild(actionOverlay);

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
    info.appendChild(head);
    tile.append(media, info);
    fragment.appendChild(tile);
  }

  cabinetGridEl.appendChild(fragment);
}

function handleGameLaunch(game: ArcadeGame): void {
  const romUrl = resolveRomUrl(config, game.rom);
  const biosUrl = resolveBiosUrl(config, game.bios);
  const coverUrl = resolveCoverUrl(config, game.cover);

  if (!romUrl) {
    showToast('该游戏即将上线，敬请期待');
    return;
  }

  recordRecentGame(game.slug);

  openPlayerOverlay({
    type: 'SNK_LAUNCH',
    gameId: game.id,
    gameName: game.title,
    coverUrl: coverUrl || undefined,
    core: game.core,
    romUrl,
    biosUrl: biosUrl || undefined,
    dataPath: config.emulatorJsDataUrl,
    mode: 'local',
    netplayServerUrl: config.netplayServerUrl,
    iceServers: config.iceServers,
    crt: crtCheckboxEl.checked,
    keymap: { ...keymap },
    controlMode,
    touchPadStyle,
  });
}

function handleCloudLaunch(game: ArcadeGame, roomId = '', playerIndex = 0): void {
  if (!config.cloudRetroUrl) {
    showToast('好友联机即将开放，敬请期待');
    return;
  }

  recordRecentGame(game.slug);
  activeCloudIsHost = !roomId;
  activeCloudGameSlug = game.slug;
  activeCloudRoomId = roomId;
  activeCloudSeat = Math.max(0, Math.min(3, playerIndex));

  const coverUrl = resolveCoverUrl(config, game.cover);

  openCloudOverlay({
    type: 'SNK_CLOUD_LAUNCH',
    gameSlug: game.slug,
    gameName: game.title,
    cloudretroId: game.cloudretroId || game.slug,
    coverUrl: coverUrl || undefined,
    roomId: roomId || undefined,
    playerIndex: activeCloudSeat,
    cloudRetroUrl: config.cloudRetroUrl,
    iceServers: config.iceServers,
    crt: crtCheckboxEl.checked,
    keymap: { ...keymap },
    controlMode,
    touchPadStyle,
  });
}

function copyCloudInviteLink(): void {
  if (!activeCloudRoomId) {
    showToast('联机房间仍在创建中，请稍候...');
    return;
  }
  const inviteUrl = new URL(window.location.origin);
  inviteUrl.searchParams.set('room', activeCloudRoomId);
  if (activeCloudGameSlug) {
    inviteUrl.searchParams.set('game', activeCloudGameSlug);
  }
  const text = inviteUrl.toString();

  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    void navigator.clipboard
      .writeText(text)
      .then(() => {
        showToast('邀请链接已复制，发给好友点开即可直接进房 2P 开打');
      })
      .catch(() => {
        fallbackCopyText(text);
      });
  } else {
    fallbackCopyText(text);
  }
}

function fallbackCopyText(text: string): void {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    showToast('邀请链接已复制，发给好友点开即可直接进房 2P 开打');
  } catch {
    showToast('复制失败，请手动分享当前网址');
  } finally {
    document.body.removeChild(ta);
  }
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
    ? `当前为${modeLabel}（已记住偏好，随时可切）`
    : `已自动识别为${modeLabel}并记住`;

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
  cloudRoomControlsEl.hidden = true;
  playerOverlayEl.classList.toggle('is-mobile-mode', payload.controlMode === 'mobile');
  playerGameTitleEl.textContent = payload.gameName;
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

function openCloudOverlay(payload: CloudLaunchPayload): void {
  closePlayerOverlay();

  pendingLaunch = payload;
  cloudRoomControlsEl.hidden = true;
  cloudSeatBtn.textContent = `${payload.playerIndex + 1}P 席位`;
  playerOverlayEl.classList.toggle('is-mobile-mode', payload.controlMode === 'mobile');
  playerGameTitleEl.textContent = `${payload.gameName} · 好友联机`;
  syncControlsHint();
  crtCheckboxEl.checked = payload.crt;

  const iframe = document.createElement('iframe');
  iframe.className = 'player-iframe';
  iframe.src = '/cloud.html';
  iframe.title = `${payload.gameName} 好友联机`;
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
  activeCloudRoomId = '';
  activeCloudGameSlug = '';
  cloudRoomControlsEl.hidden = true;
  playerOverlayEl.hidden = true;
  document.body.style.overflow = '';

  const currentUrl = new URL(window.location.href);
  if (currentUrl.searchParams.has('room')) {
    currentUrl.searchParams.delete('room');
    currentUrl.searchParams.delete('game');
    window.history.replaceState({}, '', currentUrl.pathname + currentUrl.search);
  }
}

function bindEvents(): void {
  window.addEventListener('message', (event: MessageEvent) => {
    if (event.origin !== window.location.origin) return;
    const msg = event.data as {
      type?: string;
      touchPadStyle?: TouchPadStyle;
      roomId?: string;
      gameSlug?: string;
      playerIndex?: number;
    } | null;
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
    } else if (msg.type === 'SNK_CLOUD_ROOM' && msg.roomId) {
      activeCloudRoomId = msg.roomId;
      if (msg.gameSlug) activeCloudGameSlug = msg.gameSlug;
      if (typeof msg.playerIndex === 'number') {
        activeCloudSeat = msg.playerIndex;
        cloudSeatBtn.textContent = `${activeCloudSeat + 1}P 席位`;
      }
      cloudRoomControlsEl.hidden = false;
      if (activeCloudIsHost) {
        showToast('联机房已建好，点上方「复制邀请链接」发给好友即可进房 2P 开打');
      }
    } else if (msg.type === 'SNK_CLOUD_SEAT' && typeof msg.playerIndex === 'number') {
      activeCloudSeat = msg.playerIndex;
      cloudSeatBtn.textContent = `${activeCloudSeat + 1}P 席位`;
    } else if (msg.type === 'SNK_CLOUD_COPY_INVITE') {
      copyCloudInviteLink();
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

    if (event.key === 'Escape' && !keymapModalEl.hidden) {
      closeKeymapModal();
    }
  });

  // Hero Play & Co-op CTAs
  heroPlayBtn.addEventListener('click', () => {
    const target = selectedGame || games[0];
    if (target) {
      handleGameLaunch(target);
    }
  });

  heroCoopBtn.addEventListener('click', () => {
    const target = selectedGame || games[0];
    if (target) {
      handleCloudLaunch(target);
    }
  });

  cloudSeatBtn.addEventListener('click', () => {
    const nextSeat = (activeCloudSeat + 1) % 4;
    activeCloudSeat = nextSeat;
    cloudSeatBtn.textContent = `${nextSeat + 1}P 席位`;
    activeIframe?.contentWindow?.postMessage(
      { type: 'SNK_SET_PLAYER_INDEX', playerIndex: nextSeat },
      window.location.origin
    );
    showToast(`已切换到 ${nextSeat + 1}P 席位`);
  });

  cloudInviteBtn.addEventListener('click', () => {
    copyCloudInviteLink();
  });

  // Shelf filter tabs (全部 / 格斗 / 闯关)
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

  // Single unified search filters both sidebar & grid
  searchInputEl.addEventListener('input', () => {
    searchTerm = searchInputEl.value;
    renderSidebar();
    renderCatalog();
  });

  // Keymap Modal triggers
  openKeymapTopBtn.addEventListener('click', openKeymapModal);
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
    showToast('已恢复默认键位（WSAD + UIJK）');
  });

  crtCheckboxEl.addEventListener('change', () => {
    activeIframe?.contentWindow?.postMessage(
      { type: 'SNK_CRT', enabled: crtCheckboxEl.checked },
      window.location.origin
    );
  });

  playerFullscreenBtn.addEventListener('click', togglePlayerFullscreen);
  playerCloseBtn.addEventListener('click', closePlayerOverlay);
}

async function init(): Promise<void> {
  config = await loadRuntimeConfig();
  siteTitleEl.textContent = config.siteName.replace(/\s*街机厅$/, '') || 'NEO·HALL';
  crtCheckboxEl.checked = config.defaultCrt;

  try {
    const res = await fetch('/games.json');
    if (res.ok) {
      games = (await res.json()) as ArcadeGame[];
    }
  } catch {
    showToast('无法加载游戏列表');
  }

  bindEvents();
  syncControlsHint();

  const params = new URLSearchParams(window.location.search);
  const inviteRoomId = params.get('room')?.trim() || '';
  const inviteGameSlug = params.get('game')?.trim() || '';

  const invitedGame = inviteGameSlug ? games.find((g) => g.slug === inviteGameSlug) : null;
  const initialHero =
    invitedGame ||
    (recentSlugs[0] && games.find((g) => g.slug === recentSlugs[0])) ||
    games[0] ||
    null;

  if (initialHero) {
    selectHeroGame(initialHero);
  }

  renderSidebar();
  renderCatalog();

  if (inviteRoomId && initialHero) {
    handleCloudLaunch(initialHero, inviteRoomId, 1);
  }
}

void init();
