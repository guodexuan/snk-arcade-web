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
import {
  createRoom,
  fetchRoomState,
  getSessionClientId,
  joinRoom,
  leaveRoom,
  leaveRoomBeacon,
  listRooms,
  pickFastestNode,
  updateRoom,
} from './rooms';
import type {
  ArcadeGame,
  ArcadeKeyAction,
  ArcadeKeyMap,
  ArcadeRoom,
  CloudLaunchPayload,
  ControlMode,
  PlayerLaunchPayload,
  RuntimeConfig,
  TouchPadStyle,
} from './types';

const RECENT_STORAGE_KEY = 'snk-arcade-web:recent:v1';

const initialControlMode = loadControlMode();
const sessionClientId = getSessionClientId();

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

// Inline Room Lobby State
let gameRooms: ArcadeRoom[] = [];
let activeLobbyRoom: ArcadeRoom | null = null;
let activeLobbyHostToken = '';
let activeLobbySeat = 0;
let activeLobbyIsHost = false;
let pendingPinJoinRoomId: string | null = null;
let roomPinEditing = false;
let roomPollTimer: number | undefined;
let roomAutoLaunchedCloudId = '';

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

// Hero Spotlight & Inline Room Panel
const heroTitleEl = document.getElementById('hero-title') as HTMLElement;
const heroMetaEl = document.getElementById('hero-meta') as HTMLElement;
const heroPlayBtn = document.getElementById('hero-play-btn') as HTMLButtonElement;
const heroCreateRoomBtn = document.getElementById('hero-create-room-btn') as HTMLButtonElement;

const roomListViewEl = document.getElementById('room-list-view') as HTMLElement;
const roomListHeadingEl = document.getElementById('room-list-heading') as HTMLElement;
const roomRefreshBtn = document.getElementById('room-refresh-btn') as HTMLButtonElement;
const roomListEl = document.getElementById('room-list') as HTMLElement;

const roomActiveViewEl = document.getElementById('room-active-view') as HTMLElement;
const activeRoomCodeEl = document.getElementById('active-room-code') as HTMLElement;
const activeRoomLockBadgeEl = document.getElementById('active-room-lock-badge') as HTMLElement;
const activeRoomCopyBtn = document.getElementById('active-room-copy-btn') as HTMLButtonElement;
const activeRoomLeaveBtn = document.getElementById('active-room-leave-btn') as HTMLButtonElement;
const roomPinBarEl = document.getElementById('room-pin-bar') as HTMLElement;
const pinModeOpenBtn = document.getElementById('pin-mode-open-btn') as HTMLButtonElement;
const pinModeLockBtn = document.getElementById('pin-mode-lock-btn') as HTMLButtonElement;
const roomPinEditorEl = document.getElementById('room-pin-editor') as HTMLElement;
const roomPinInputEl = document.getElementById('room-pin-input') as HTMLInputElement;
const roomPinSaveBtn = document.getElementById('room-pin-save-btn') as HTMLButtonElement;
const activeRoomSeatsEl = document.getElementById('active-room-seats') as HTMLElement;
const activeRoomStartBtn = document.getElementById('active-room-start-btn') as HTMLButtonElement;
const activeRoomStartLabelEl = document.getElementById('active-room-start-label') as HTMLElement;
const activeRoomHintEl = document.getElementById('active-room-hint') as HTMLElement;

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

function selectHeroGame(game: ArcadeGame, options: { revealCardAction?: boolean; keepRoom?: boolean } = {}): void {
  const switchedGame = selectedGame?.slug !== game.slug;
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

  if (switchedGame && !options.keepRoom) {
    if (activeLobbyRoom && activeLobbyRoom.gameSlug !== game.slug) {
      void leaveActiveLobbyRoom(true);
    }
    pendingPinJoinRoomId = null;
    void refreshSelectedGameRooms();
  }
}

// ---------- Inline Room Lobby (same Hero frame, zero secondary menus) ----------
function scheduleRoomPolling(): void {
  window.clearInterval(roomPollTimer);
  const intervalMs = activeLobbyRoom ? 2000 : 4000;
  roomPollTimer = window.setInterval(() => {
    if (activeLobbyRoom) {
      void pollActiveLobbyRoom();
    } else if (playerOverlayEl.hidden && selectedGame) {
      void refreshSelectedGameRooms();
    }
  }, intervalMs);
}

async function refreshSelectedGameRooms(): Promise<void> {
  if (!selectedGame || activeLobbyRoom) return;
  const slug = selectedGame.slug;
  const rooms = await listRooms(slug);
  if (selectedGame?.slug !== slug || activeLobbyRoom) return;
  gameRooms = rooms;
  renderHeroRoomPanel();
}

async function pollActiveLobbyRoom(): Promise<void> {
  if (!activeLobbyRoom) return;
  const targetId = activeLobbyRoom.id;
  const res = await fetchRoomState(
    targetId,
    sessionClientId,
    activeLobbyIsHost ? activeLobbyHostToken : undefined
  );
  if (!activeLobbyRoom || activeLobbyRoom.id !== targetId) return;

  if (!res.ok || !res.room) {
    const wasHost = activeLobbyIsHost;
    clearActiveLobbyRoomState();
    showToast(wasHost ? '房间已过期关闭' : '房主已解散该房间');
    void refreshSelectedGameRooms();
    return;
  }

  activeLobbyRoom = res.room;
  if (typeof res.mySeat === 'number' && res.mySeat >= 0) {
    activeLobbySeat = res.mySeat;
  }
  renderHeroRoomPanel();

  // If guest is waiting and host launched the CloudRetro match, auto-drop into the match!
  if (
    !activeLobbyIsHost &&
    playerOverlayEl.hidden &&
    res.room.status === 'playing' &&
    res.room.cloudRoomId &&
    roomAutoLaunchedCloudId !== res.room.cloudRoomId
  ) {
    roomAutoLaunchedCloudId = res.room.cloudRoomId;
    const game = games.find((g) => g.slug === res.room!.gameSlug) || selectedGame;
    if (game) {
      showToast('房主已开局，正在自动进入联机游戏...');
      void handleCloudLaunch(
        game,
        res.room.cloudRoomId,
        activeLobbySeat >= 0 ? activeLobbySeat : 1,
        res.room.nodeId || ''
      );
    }
  }
}

function clearActiveLobbyRoomState(): void {
  activeLobbyRoom = null;
  activeLobbyHostToken = '';
  activeLobbySeat = 0;
  activeLobbyIsHost = false;
  roomPinEditing = false;
  roomAutoLaunchedCloudId = '';
  renderHeroRoomPanel();
  scheduleRoomPolling();
}

async function leaveActiveLobbyRoom(silent = false): Promise<void> {
  const room = activeLobbyRoom;
  const token = activeLobbyHostToken;
  const wasHost = activeLobbyIsHost;
  clearActiveLobbyRoomState();

  if (room) {
    await leaveRoom(room.id, sessionClientId, wasHost ? token : undefined);
    if (!silent) {
      showToast(wasHost ? '已解散房间' : '已离开房间');
    }
  }
  void refreshSelectedGameRooms();
}

async function handleCreateLobbyRoom(game: ArcadeGame, scrollToHero = false): Promise<void> {
  if (activeLobbyRoom) {
    await leaveActiveLobbyRoom(true);
  }
  selectHeroGame(game, { revealCardAction: true, keepRoom: true });
  if (scrollToHero) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  heroCreateRoomBtn.disabled = true;
  const res = await createRoom({
    gameSlug: game.slug,
    gameTitle: game.title,
    maxPlayers: Math.max(2, game.players || 2),
    clientId: sessionClientId,
    password: '', // Default to Open (公开开放)
  });
  heroCreateRoomBtn.disabled = false;

  if (!res.ok || !res.room || !res.hostToken) {
    showToast(res.error || '创建房间失败，请稍后重试');
    return;
  }

  activeLobbyRoom = res.room;
  activeLobbyHostToken = res.hostToken;
  activeLobbySeat = 0;
  activeLobbyIsHost = true;
  roomPinEditing = false;
  pendingPinJoinRoomId = null;
  renderHeroRoomPanel();
  scheduleRoomPolling();
  showToast(`房间 #${res.room.code} 已创建（默认公开），可设置4位密码或直接单人开始`);
}

async function handleJoinLobbyRoom(room: ArcadeRoom, password = ''): Promise<void> {
  if (room.hasPassword && !password) {
    pendingPinJoinRoomId = room.id;
    renderHeroRoomPanel();
    return;
  }

  const res = await joinRoom(room.id, sessionClientId, password);
  if (!res.ok || !res.room) {
    if (res.code === 'WRONG_PASSWORD') {
      pendingPinJoinRoomId = room.id;
      renderHeroRoomPanel();
    }
    showToast(res.error || '加入房间失败');
    return;
  }

  activeLobbyRoom = res.room;
  activeLobbyHostToken = '';
  activeLobbySeat = typeof res.mySeat === 'number' && res.mySeat >= 0 ? res.mySeat : 1;
  activeLobbyIsHost = false;
  pendingPinJoinRoomId = null;
  roomPinEditing = false;
  renderHeroRoomPanel();
  scheduleRoomPolling();

  // If the room is already live in CloudRetro, jump straight into the match!
  if (res.room.status === 'playing' && res.room.cloudRoomId) {
    const game = games.find((g) => g.slug === res.room!.gameSlug) || selectedGame;
    if (game) {
      roomAutoLaunchedCloudId = res.room.cloudRoomId;
      void handleCloudLaunch(game, res.room.cloudRoomId, activeLobbySeat, res.room.nodeId || '');
      return;
    }
  }

  showToast(`已加入房间 #${res.room.code}（${activeLobbySeat + 1}P），等待房主开始`);
}

async function handleSaveRoomPin(pin: string): Promise<void> {
  if (!activeLobbyRoom || !activeLobbyIsHost || !activeLobbyHostToken) return;
  const clean = pin.replace(/\D/g, '').slice(0, 4);
  if (clean !== '' && clean.length !== 4) {
    showToast('请输入完整的 4 位数字密码');
    roomPinInputEl.focus();
    return;
  }

  const res = await updateRoom(activeLobbyRoom.id, activeLobbyHostToken, { password: clean });
  if (!res.ok || !res.room) {
    showToast(res.error || '修改密码失败');
    return;
  }

  activeLobbyRoom = res.room;
  roomPinEditing = false;
  renderHeroRoomPanel();
  showToast(clean ? `已设置 4 位密码：${clean}` : '已恢复为公开开放房间');
}

async function handleStartActiveRoom(): Promise<void> {
  if (!activeLobbyRoom) return;
  const game = games.find((g) => g.slug === activeLobbyRoom!.gameSlug) || selectedGame;
  if (!game) return;

  if (activeLobbyRoom.playerCount <= 1) {
    // Solo start directly from the created room
    await leaveActiveLobbyRoom(true);
    handleGameLaunch(game);
    return;
  }

  // 2P+ multiplayer launch via CloudRetro (auto-picks lowest-latency accelerator node)
  await handleCloudLaunch(game, '', 0);
}

function copyLobbyInviteLink(): void {
  if (!activeLobbyRoom) {
    copyCloudInviteLink();
    return;
  }
  const inviteUrl = new URL(window.location.origin);
  inviteUrl.searchParams.set('join', activeLobbyRoom.id);
  inviteUrl.searchParams.set('game', activeLobbyRoom.gameSlug);
  const text = inviteUrl.toString();
  const suffix = activeLobbyRoom.password ? `（密码 ${activeLobbyRoom.password}）` : '（公开房直接进）';
  copyTextToClipboard(text, `房间 #${activeLobbyRoom.code} 邀请链接已复制${suffix}`);
}

function renderHeroRoomPanel(): void {
  if (activeLobbyRoom) {
    roomListViewEl.hidden = true;
    roomActiveViewEl.hidden = false;

    const r = activeLobbyRoom;
    activeRoomCodeEl.textContent = `房间 #${r.code}`;

    if (r.hasPassword) {
      activeRoomLockBadgeEl.textContent =
        activeLobbyIsHost && r.password ? `🔒 密码 ${r.password}` : '🔒 密码房';
      activeRoomLockBadgeEl.className = 'room-badge is-locked';
    } else {
      activeRoomLockBadgeEl.textContent = '公开开放';
      activeRoomLockBadgeEl.className = 'room-badge';
    }

    activeRoomLeaveBtn.textContent = activeLobbyIsHost ? '解散' : '离开';

    // Host PIN controls
    roomPinBarEl.hidden = !activeLobbyIsHost;
    if (activeLobbyIsHost) {
      const lockedMode = r.hasPassword || roomPinEditing;
      pinModeOpenBtn.classList.toggle('is-active', !lockedMode);
      pinModeLockBtn.classList.toggle('is-active', lockedMode);
      roomPinEditorEl.hidden = !roomPinEditing;
      if (roomPinEditing && document.activeElement !== roomPinInputEl) {
        roomPinInputEl.value = r.password || '';
      }
    }

    // Player seat slots (1P .. maxPlayers)
    activeRoomSeatsEl.innerHTML = '';
    for (let s = 0; s < r.maxPlayers; s += 1) {
      const member = r.members.find((m) => m.seat === s);
      const slot = document.createElement('div');
      slot.className = 'room-seat-slot';
      if (member) {
        slot.classList.add('is-filled');
      }
      if (member && s === activeLobbySeat) {
        slot.classList.add('is-mine');
      }

      const tag = document.createElement('span');
      tag.className = 'room-seat-tag';
      tag.textContent = `${s + 1}P`;

      const name = document.createElement('span');
      name.className = 'room-seat-name';
      if (member) {
        name.textContent = member.isHost
          ? s === activeLobbySeat
            ? '房主（我）'
            : '房主'
          : s === activeLobbySeat
            ? '已就位（我）'
            : member.label;
      } else {
        name.textContent = '等待加入...';
      }

      slot.append(tag, name);
      activeRoomSeatsEl.appendChild(slot);
    }

    // Start CTA / Waiting status
    if (activeLobbyIsHost) {
      activeRoomStartBtn.hidden = false;
      if (r.playerCount >= 2) {
        activeRoomStartLabelEl.textContent = `开始联机 (${r.playerCount}人)`;
        activeRoomHintEl.textContent = '好友已就位，点击立即同步开打';
      } else {
        activeRoomStartLabelEl.textContent = '单人开始';
        activeRoomHintEl.textContent = r.hasPassword
          ? '密码房等待中，可直接单人开始或等好友进房'
          : '公开开放中，可直接单人开始或等待别人加入';
      }
    } else {
      activeRoomStartBtn.hidden = true;
      activeRoomHintEl.textContent = `已入座 ${activeLobbySeat + 1}P，等待房主开始游戏...`;
    }
    return;
  }

  // Room List View for Selected Game
  roomActiveViewEl.hidden = true;
  roomListViewEl.hidden = false;
  roomListHeadingEl.textContent = `在线房间 (${gameRooms.length})`;

  roomListEl.innerHTML = '';
  if (gameRooms.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'room-empty';
    empty.textContent = '暂无在线房间 · 点「+ 创建房间」开一桌或直接单人开始';
    roomListEl.appendChild(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  for (const room of gameRooms) {
    const row = document.createElement('div');
    row.className = 'room-row';

    const top = document.createElement('div');
    top.className = 'room-row-top';

    const meta = document.createElement('div');
    meta.className = 'room-row-meta';

    const code = document.createElement('span');
    code.className = 'room-row-code';
    code.textContent = `房间 #${room.code}`;

    const count = document.createElement('span');
    count.className = 'room-row-count';
    count.textContent = `${room.playerCount}/${room.maxPlayers} 人`;

    const badge = document.createElement('span');
    if (room.status === 'playing') {
      badge.className = 'room-badge is-playing';
      badge.textContent = room.hasPassword ? '🔒 游戏中' : '游戏中';
    } else if (room.hasPassword) {
      badge.className = 'room-badge is-locked';
      badge.textContent = '🔒 密码房';
    } else {
      badge.className = 'room-badge';
      badge.textContent = '公开';
    }

    meta.append(code, count, badge);

    const isFull = room.playerCount >= room.maxPlayers;
    const joinBtn = document.createElement('button');
    joinBtn.type = 'button';
    joinBtn.className = isFull ? 'room-mini-btn' : 'room-mini-btn is-accent';
    joinBtn.disabled = isFull;
    joinBtn.textContent = isFull ? '已满' : '加入';
    joinBtn.addEventListener('click', () => {
      void handleJoinLobbyRoom(room);
    });

    top.append(meta, joinBtn);
    row.appendChild(top);

    if (pendingPinJoinRoomId === room.id && room.hasPassword && !isFull) {
      const pinForm = document.createElement('form');
      pinForm.className = 'room-inline-pin-form';

      const pinInput = document.createElement('input');
      pinInput.type = 'text';
      pinInput.className = 'room-pin-input';
      pinInput.inputMode = 'numeric';
      pinInput.maxLength = 4;
      pinInput.placeholder = '4位密码';
      pinInput.autocomplete = 'off';
      pinInput.addEventListener('input', () => {
        pinInput.value = pinInput.value.replace(/\D/g, '').slice(0, 4);
      });

      const confirmBtn = document.createElement('button');
      confirmBtn.type = 'submit';
      confirmBtn.className = 'room-mini-btn is-accent';
      confirmBtn.textContent = '进入';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'room-mini-btn';
      cancelBtn.textContent = '取消';
      cancelBtn.addEventListener('click', () => {
        pendingPinJoinRoomId = null;
        renderHeroRoomPanel();
      });

      pinForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const val = pinInput.value.replace(/\D/g, '');
        if (val.length !== 4) {
          showToast('请输入 4 位数字密码');
          pinInput.focus();
          return;
        }
        void handleJoinLobbyRoom(room, val);
      });

      pinForm.append(pinInput, confirmBtn, cancelBtn);
      row.appendChild(pinForm);
      window.setTimeout(() => pinInput.focus(), 30);
    }

    frag.appendChild(row);
  }

  roomListEl.appendChild(frag);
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
    enterBtn.innerHTML = '<span class="play-triangle" aria-hidden="true">▶</span><span>单人开始</span>';
    enterBtn.addEventListener('click', (event: MouseEvent) => {
      event.stopPropagation();
      selectHeroGame(game, { revealCardAction: true });
      handleGameLaunch(game);
    });

    const createBtn = document.createElement('button');
    createBtn.type = 'button';
    createBtn.className = 'card-coop-btn';
    createBtn.textContent = '创建房间';
    createBtn.addEventListener('click', (event: MouseEvent) => {
      event.stopPropagation();
      void handleCreateLobbyRoom(game, true);
    });

    actionOverlay.append(enterBtn, createBtn);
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

async function handleCloudLaunch(
  game: ArcadeGame,
  roomId = '',
  playerIndex = 0,
  preferredNodeId = ''
): Promise<void> {
  if (!config.cloudRetroUrl) {
    showToast('好友联机即将开放，敬请期待');
    return;
  }

  recordRecentGame(game.slug);
  activeCloudIsHost = !roomId;
  activeCloudGameSlug = game.slug;
  activeCloudRoomId = roomId;
  activeCloudSeat = Math.max(0, Math.min(3, playerIndex));

  const pickedNode = await pickFastestNode(game.cloudretroId || game.slug, preferredNodeId);
  const nodeId = pickedNode?.id || preferredNodeId || 'default';
  const nodeName = pickedNode?.name || '';
  const mergedIce = [
    ...(pickedNode?.iceServers || []),
    ...config.iceServers,
  ];

  const coverUrl = resolveCoverUrl(config, game.cover);

  openCloudOverlay({
    type: 'SNK_CLOUD_LAUNCH',
    gameSlug: game.slug,
    gameName: game.title,
    cloudretroId: game.cloudretroId || game.slug,
    coverUrl: coverUrl || undefined,
    roomId: roomId || undefined,
    nodeId,
    nodeName: nodeName || undefined,
    playerIndex: activeCloudSeat,
    cloudRetroUrl: config.cloudRetroUrl,
    iceServers: mergedIce,
    crt: crtCheckboxEl.checked,
    keymap: { ...keymap },
    controlMode,
    touchPadStyle,
  });
}

function copyTextToClipboard(text: string, successMsg: string): void {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    void navigator.clipboard
      .writeText(text)
      .then(() => {
        showToast(successMsg);
      })
      .catch(() => {
        fallbackCopyText(text, successMsg);
      });
  } else {
    fallbackCopyText(text, successMsg);
  }
}

function copyCloudInviteLink(): void {
  if (activeLobbyRoom) {
    copyLobbyInviteLink();
    return;
  }
  if (!activeCloudRoomId) {
    showToast('联机房间仍在创建中，请稍候...');
    return;
  }
  const inviteUrl = new URL(window.location.origin);
  inviteUrl.searchParams.set('room', activeCloudRoomId);
  if (activeCloudGameSlug) {
    inviteUrl.searchParams.set('game', activeCloudGameSlug);
  }
  copyTextToClipboard(inviteUrl.toString(), '邀请链接已复制，发给好友点开即可直接进房 2P 开打');
}

function fallbackCopyText(text: string, successMsg: string): void {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    showToast(successMsg);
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
  const wasPlayingLobbyHost =
    Boolean(activeLobbyRoom) && activeLobbyIsHost && activeLobbyRoom?.status === 'playing';

  pendingLaunch = null;
  activeCloudRoomId = '';
  activeCloudGameSlug = '';
  cloudRoomControlsEl.hidden = true;
  playerOverlayEl.hidden = true;
  document.body.style.overflow = '';

  if (wasPlayingLobbyHost) {
    void leaveActiveLobbyRoom(true);
  } else if (activeLobbyRoom && !activeLobbyIsHost) {
    void leaveActiveLobbyRoom(true);
  }

  const currentUrl = new URL(window.location.href);
  if (currentUrl.searchParams.has('room') || currentUrl.searchParams.has('join')) {
    currentUrl.searchParams.delete('room');
    currentUrl.searchParams.delete('join');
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
      nodeId?: string;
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

      // Publish live CloudRetro roomId + nodeId to our D1 lobby room so waiting 2P-4P auto-join the same node!
      if (activeLobbyRoom && activeLobbyIsHost && activeLobbyHostToken) {
        void updateRoom(activeLobbyRoom.id, activeLobbyHostToken, {
          status: 'playing',
          cloudRoomId: msg.roomId,
          nodeId: msg.nodeId || 'default',
        }).then((res) => {
          if (res.ok && res.room) {
            activeLobbyRoom = res.room;
          }
        });
      }

      if (activeCloudIsHost) {
        showToast('联机房已开启，已通知同房好友自动加入，也可点「复制邀请链接」拉人');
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

  // Hero Solo Start & Create Room CTAs
  heroPlayBtn.addEventListener('click', () => {
    const target = selectedGame || games[0];
    if (target) {
      handleGameLaunch(target);
    }
  });

  heroCreateRoomBtn.addEventListener('click', () => {
    const target = selectedGame || games[0];
    if (target) {
      void handleCreateLobbyRoom(target);
    }
  });

  // Inline Room Panel Controls
  roomRefreshBtn.addEventListener('click', () => {
    void refreshSelectedGameRooms();
  });

  activeRoomCopyBtn.addEventListener('click', () => {
    copyLobbyInviteLink();
  });

  activeRoomLeaveBtn.addEventListener('click', () => {
    void leaveActiveLobbyRoom(false);
  });

  pinModeOpenBtn.addEventListener('click', () => {
    if (!activeLobbyRoom || !activeLobbyIsHost) return;
    roomPinEditing = false;
    if (activeLobbyRoom.hasPassword) {
      void handleSaveRoomPin('');
    } else {
      renderHeroRoomPanel();
    }
  });

  pinModeLockBtn.addEventListener('click', () => {
    if (!activeLobbyRoom || !activeLobbyIsHost) return;
    roomPinEditing = true;
    renderHeroRoomPanel();
    window.setTimeout(() => {
      roomPinInputEl.focus();
      roomPinInputEl.select();
    }, 20);
  });

  roomPinInputEl.addEventListener('input', () => {
    roomPinInputEl.value = roomPinInputEl.value.replace(/\D/g, '').slice(0, 4);
  });

  roomPinInputEl.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void handleSaveRoomPin(roomPinInputEl.value);
    }
  });

  roomPinSaveBtn.addEventListener('click', () => {
    void handleSaveRoomPin(roomPinInputEl.value);
  });

  activeRoomStartBtn.addEventListener('click', () => {
    void handleStartActiveRoom();
  });

  window.addEventListener('pagehide', () => {
    if (activeLobbyRoom) {
      leaveRoomBeacon(
        activeLobbyRoom.id,
        sessionClientId,
        activeLobbyIsHost ? activeLobbyHostToken : undefined
      );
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

async function handleInviteJoinLink(roomId: string): Promise<void> {
  const res = await fetchRoomState(roomId, sessionClientId);
  if (!res.ok || !res.room) {
    showToast('邀请的房间已关闭或不存在');
    return;
  }

  const targetGame = games.find((g) => g.slug === res.room!.gameSlug);
  if (targetGame) {
    selectHeroGame(targetGame, { revealCardAction: true, keepRoom: true });
  }

  if (res.room.hasPassword) {
    gameRooms = [res.room];
    pendingPinJoinRoomId = res.room.id;
    renderHeroRoomPanel();
    showToast(`房间 #${res.room.code} 需要 4 位数字密码，请在上方输入`);
    return;
  }

  await handleJoinLobbyRoom(res.room);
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
  const directCloudRoomId = params.get('room')?.trim() || '';
  const joinLobbyRoomId = params.get('join')?.trim() || '';
  const inviteGameSlug = params.get('game')?.trim() || '';

  const invitedGame = inviteGameSlug ? games.find((g) => g.slug === inviteGameSlug) : null;
  const initialHero =
    invitedGame ||
    (recentSlugs[0] && games.find((g) => g.slug === recentSlugs[0])) ||
    games[0] ||
    null;

  if (initialHero) {
    selectHeroGame(initialHero, { keepRoom: Boolean(joinLobbyRoomId) });
  }

  renderSidebar();
  renderCatalog();
  scheduleRoomPolling();

  if (joinLobbyRoomId) {
    void handleInviteJoinLink(joinLobbyRoomId);
  } else if (directCloudRoomId && initialHero) {
    handleCloudLaunch(initialHero, directCloudRoomId, 1);
  } else if (initialHero) {
    void refreshSelectedGameRooms();
  }
}

void init();
