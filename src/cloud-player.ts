import { ACTION_TO_RETROPAD_ID, normalizeKeyMap } from './keymap';
import type {
  ArcadeKeyAction,
  ArcadeKeyMap,
  CloudLaunchPayload,
  ControlMode,
  TouchPadStyle,
} from './types';

// CloudRetro WebSocket/DataChannel endpoint IDs (verified against live CloudRetro server)
const EP = {
  LATENCY_CHECK: 3,
  INIT: 4,
  INIT_WEBRTC_STREAM: 100,
  WEBRTC_SIGNAL: 101,
  GAME_START: 104,
  GAME_QUIT: 105,
  GAME_SET_PLAYER_INDEX: 108,
  GAME_ERROR_NO_FREE_SLOTS: 112,
} as const;

interface CloudGameEntry {
  title?: string;
  alias?: string;
  system?: string;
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
const crtOverlayEl = document.getElementById('crt-overlay') as HTMLElement;
const videoEl = document.getElementById('stream') as HTMLVideoElement;
const netStatsPillEl = document.getElementById('net-stats-pill') as HTMLElement;
const netStatsTextEl = document.getElementById('net-stats-text') as HTMLElement;

// Mobile Touch HUD elements
const touchCoinBarEl = document.getElementById('touch-coin-bar') as HTMLElement;
const hudCoinBtn = document.getElementById('hud-coin-btn') as HTMLButtonElement;
const hudStartBtn = document.getElementById('hud-start-btn') as HTMLButtonElement;
const touchMenuWrapEl = document.getElementById('touch-menu-wrap') as HTMLElement;
const touchMenuToggleBtn = document.getElementById('touch-menu-toggle') as HTMLButtonElement;
const touchMenuDrawerEl = document.getElementById('touch-menu-drawer') as HTMLElement;
const drawerSeatBtn = document.getElementById('drawer-seat-btn') as HTMLButtonElement;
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
let currentPayload: CloudLaunchPayload | null = null;
let activeKeyMap: ArcadeKeyMap = normalizeKeyMap();
let activeControlMode: ControlMode = 'pc';
let activeTouchPadStyle: TouchPadStyle = 'dpad';
let activePlayerIndex = 0;
let activeRoomId = '';
let activeNodeId = 'default';
let activeNodeName = '';
let matchedGameTitle = '';

let ws: WebSocket | null = null;
let pc: RTCPeerConnection | null = null;
let dataChannel: RTCDataChannel | null = null;
let mediaStream: MediaStream | null = null;
let bufferedRemoteIce: (RTCIceCandidateInit | string)[] = [];
let readyPingTimer: number | undefined;
let connectTimeoutTimer: number | undefined;
let revealFallbackTimer: number | undefined;
let statsTimer: number | undefined;
let currentTotalPercent = 0;

// RetroPad 16-bit bitmask split by source so keyboard, touch, and gamepad never clobber each other
let keyboardMask = 0;
let touchMask = 0;
let pulseMask = 0;
let lastSentMask = -1;
let padRafId = 0;
const padPacketBuffer = new Int16Array(5);

function startNetStatsMonitor(): void {
  window.clearInterval(statsTimer);
  netStatsPillEl.hidden = false;
  const prefix = activeNodeName ? `${activeNodeName} · ` : '';

  const poll = async (): Promise<void> => {
    if (!pc || pc.connectionState !== 'connected') return;
    try {
      const report = await pc.getStats();
      let rttMs: number | null = null;
      let fps: number | null = null;

      report.forEach((entry) => {
        const rec = entry as Record<string, unknown>;
        if (
          rec.type === 'candidate-pair' &&
          (rec.selected === true || rec.nominated === true || rec.state === 'succeeded') &&
          typeof rec.currentRoundTripTime === 'number'
        ) {
          rttMs = Math.max(1, Math.round(rec.currentRoundTripTime * 1000));
        }
        if (rec.type === 'inbound-rtp' && rec.kind === 'video') {
          if (typeof rec.framesPerSecond === 'number') {
            fps = Math.round(rec.framesPerSecond);
          }
        }
      });

      const rttLabel = rttMs !== null ? `${rttMs}ms` : '--ms';
      const fpsLabel = fps !== null ? `${fps}fps` : '60fps';
      netStatsTextEl.textContent = `${prefix}${rttLabel} · ${fpsLabel}`;
      netStatsPillEl.classList.toggle('is-warn', rttMs !== null && rttMs >= 65 && rttMs < 130);
      netStatsPillEl.classList.toggle('is-bad', rttMs !== null && rttMs >= 130);
    } catch {
      // Ignore stats query errors
    }
  };

  void poll();
  statsTimer = window.setInterval(() => {
    void poll();
  }, 1000);
}

function stopNetStatsMonitor(): void {
  window.clearInterval(statsTimer);
  netStatsPillEl.hidden = true;
}

function setTotalProgress(percent: number, stageText?: string): void {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  if (clamped > currentTotalPercent) {
    currentTotalPercent = clamped;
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

function setStatusError(title: string, detail: string): void {
  stopNetStatsMonitor();
  window.clearTimeout(connectTimeoutTimer);
  window.clearTimeout(revealFallbackTimer);
  statusEl.classList.remove('hidden', 'is-fading');
  statusTitleEl.textContent = title;
  statusProgressWrapEl.hidden = true;
  statusDetailEl.hidden = false;
  statusDetailEl.textContent = detail;
  statusActionBtn.hidden = false;
}

function revealLiveStream(): void {
  if (gameStarted) return;
  gameStarted = true;
  window.clearTimeout(connectTimeoutTimer);
  window.clearTimeout(revealFallbackTimer);
  document.body.dataset.gameStarted = 'true';
  touchCoinBarEl.classList.remove('is-hidden');
  startNetStatsMonitor();

  setTotalProgress(100, '连接成功');
  window.setTimeout(() => {
    statusEl.classList.add('is-fading');
    window.setTimeout(() => {
      statusEl.classList.add('hidden');
    }, 240);
  }, 150);

  if (videoEl.muted) {
    audioResumePill.hidden = false;
  }
}

function setCrt(enabled: boolean): void {
  crtOverlayEl.classList.toggle('active', enabled);
}

function applyControlModeLive(mode: ControlMode): void {
  activeControlMode = mode === 'mobile' ? 'mobile' : 'pc';
  document.body.dataset.controlMode = activeControlMode;
}

function applyTouchPadStyleLive(style: TouchPadStyle): void {
  activeTouchPadStyle = style === 'stick' ? 'stick' : 'dpad';
  document.body.dataset.touchPad = activeTouchPadStyle;
  drawerPadToggleBtn.textContent = activeTouchPadStyle === 'dpad' ? '切摇杆' : '切方向键';
}

function updateSeatDisplay(idx: number): void {
  activePlayerIndex = Math.max(0, Math.min(3, Math.trunc(idx)));
  drawerSeatBtn.textContent = `席位: ${activePlayerIndex + 1}P`;
}

function sendPacket(type: number, payload?: unknown, id?: string): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  const pkt: Record<string, unknown> = { t: type };
  if (id !== undefined) pkt.id = id;
  if (payload !== undefined) pkt.p = payload;
  ws.send(JSON.stringify(pkt));
}

function setPlayerIndexLive(idx: number): void {
  updateSeatDisplay(idx);
  if (gameStarted) {
    sendPacket(EP.GAME_SET_PLAYER_INDEX, activePlayerIndex);
  }
  window.parent.postMessage(
    { type: 'SNK_CLOUD_SEAT', playerIndex: activePlayerIndex },
    window.location.origin
  );
}

function unlockVideoAudio(): void {
  if (videoEl.muted) {
    videoEl.muted = false;
  }
  void videoEl.play().catch(() => {});
  audioResumePill.hidden = true;
}

// ---------- 60Hz RetroPad Bitmask Sender ----------
function readGamepadMask(): number {
  if (typeof navigator.getGamepads !== 'function') return 0;
  const pads = navigator.getGamepads();
  const gp = pads?.[0];
  if (!gp) return 0;

  let m = 0;
  const pressed = (idx: number) => Boolean(gp.buttons[idx]?.pressed);
  if (pressed(0)) m |= 1 << 0; // B -> lp
  if (pressed(2)) m |= 1 << 1; // Y -> hp
  if (pressed(8)) m |= 1 << 2; // Select -> coin
  if (pressed(9)) m |= 1 << 3; // Start -> start
  if (pressed(12) || (gp.axes[1] ?? 0) < -0.45) m |= 1 << 4; // Up
  if (pressed(13) || (gp.axes[1] ?? 0) > 0.45) m |= 1 << 5; // Down
  if (pressed(14) || (gp.axes[0] ?? 0) < -0.45) m |= 1 << 6; // Left
  if (pressed(15) || (gp.axes[0] ?? 0) > 0.45) m |= 1 << 7; // Right
  if (pressed(1)) m |= 1 << 8; // A -> lk
  if (pressed(3)) m |= 1 << 9; // X -> hk
  if (pressed(4)) m |= 1 << 10; // L -> extra1
  if (pressed(5)) m |= 1 << 11; // R -> extra2
  return m;
}

function pollRetroPad(): void {
  const combined = (keyboardMask | touchMask | pulseMask | readGamepadMask()) & 0xffff;
  if (combined !== lastSentMask && dataChannel && dataChannel.readyState === 'open') {
    padPacketBuffer[0] = combined;
    try {
      dataChannel.send(new Uint16Array(padPacketBuffer.buffer));
      lastSentMask = combined;
    } catch {
      // Ignore transient data channel errors
    }
  }
  padRafId = window.requestAnimationFrame(pollRetroPad);
}

function startRetroPadLoop(): void {
  if (padRafId) return;
  lastSentMask = -1;
  padRafId = window.requestAnimationFrame(pollRetroPad);
}

function stopRetroPadLoop(): void {
  if (padRafId) {
    window.cancelAnimationFrame(padRafId);
    padRafId = 0;
  }
}

function pulseRetroButton(buttonId: number, durationMs = 110): void {
  pulseMask |= 1 << buttonId;
  window.setTimeout(() => {
    pulseMask &= ~(1 << buttonId);
  }, durationMs);
}

// ---------- Keyboard Controls (exact WSAD + UIJK custom keymap) ----------
function findActionForKeyCode(keyCode: number): ArcadeKeyAction | null {
  for (const action of Object.keys(activeKeyMap) as ArcadeKeyAction[]) {
    if (activeKeyMap[action] === keyCode) {
      return action;
    }
  }
  return null;
}

window.addEventListener('keydown', (event: KeyboardEvent) => {
  unlockVideoAudio();
  if (!gameStarted) return;
  const action = findActionForKeyCode(event.keyCode);
  if (!action) return;
  event.preventDefault();
  keyboardMask |= 1 << ACTION_TO_RETROPAD_ID[action];
});

window.addEventListener('keyup', (event: KeyboardEvent) => {
  const action = findActionForKeyCode(event.keyCode);
  if (!action) return;
  event.preventDefault();
  keyboardMask &= ~(1 << ACTION_TO_RETROPAD_ID[action]);
});

window.addEventListener('blur', () => {
  keyboardMask = 0;
  touchMask = 0;
});

// ---------- Mobile Touch HUD Controls ----------
const dirState = { up: false, down: false, left: false, right: false };
let leftPointerId: number | null = null;
const rightTouchButtons = new Map<number, number>();
let coinAutoHideTimer: number | undefined;

function setDirBit(dir: keyof typeof dirState, id: number, next: boolean): void {
  if (dirState[dir] === next) return;
  dirState[dir] = next;
  if (next) {
    touchMask |= 1 << id;
  } else {
    touchMask &= ~(1 << id);
  }
  dpadKeyEls[dir].classList.toggle('is-active', next);
}

function clearAllDirections(): void {
  setDirBit('up', 4, false);
  setDirBit('down', 5, false);
  setDirBit('left', 6, false);
  setDirBit('right', 7, false);
  touchStickEl.classList.remove('is-active');
  stickKnobEl.style.transform = 'translate(0px, 0px)';
}

function updateDirectionFromPointer(clientX: number, clientY: number): void {
  const rect = touchLeftZoneEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const dx = clientX - cx;
  const dy = clientY - cy;
  const dist = Math.hypot(dx, dy);
  const deadzone = activeTouchPadStyle === 'dpad' ? 14 : 16;

  if (activeTouchPadStyle === 'stick') {
    const maxOffset = rect.width * 0.34;
    const clampedDist = Math.min(dist, maxOffset);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 0 ? Math.cos(angle) * clampedDist : 0;
    const ky = dist > 0 ? Math.sin(angle) * clampedDist : 0;
    touchStickEl.classList.add('is-active');
    stickKnobEl.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;
  }

  if (dist < deadzone) {
    setDirBit('up', 4, false);
    setDirBit('down', 5, false);
    setDirBit('left', 6, false);
    setDirBit('right', 7, false);
    return;
  }

  let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (deg < 0) deg += 360;

  let up = false;
  let down = false;
  let left = false;
  let right = false;

  if (activeTouchPadStyle === 'dpad') {
    if (deg >= 337.5 || deg < 22.5) right = true;
    else if (deg >= 22.5 && deg < 67.5) { right = true; down = true; }
    else if (deg >= 67.5 && deg < 112.5) down = true;
    else if (deg >= 112.5 && deg < 157.5) { down = true; left = true; }
    else if (deg >= 157.5 && deg < 202.5) left = true;
    else if (deg >= 202.5 && deg < 247.5) { left = true; up = true; }
    else if (deg >= 247.5 && deg < 292.5) up = true;
    else { up = true; right = true; }
  } else {
    if (deg >= 335 || deg < 25) right = true;
    else if (deg >= 25 && deg < 65) { right = true; down = true; }
    else if (deg >= 65 && deg < 115) down = true;
    else if (deg >= 115 && deg < 155) { down = true; left = true; }
    else if (deg >= 155 && deg < 205) left = true;
    else if (deg >= 205 && deg < 245) { left = true; up = true; }
    else if (deg >= 245 && deg < 295) up = true;
    else { up = true; right = true; }
  }

  setDirBit('up', 4, up);
  setDirBit('down', 5, down);
  setDirBit('left', 6, left);
  setDirBit('right', 7, right);
}

touchLeftZoneEl.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  unlockVideoAudio();
  if (leftPointerId !== null && leftPointerId !== e.pointerId) return;
  leftPointerId = e.pointerId;
  touchLeftZoneEl.setPointerCapture(e.pointerId);
  updateDirectionFromPointer(e.clientX, e.clientY);
});

touchLeftZoneEl.addEventListener('pointermove', (e) => {
  if (e.pointerId !== leftPointerId) return;
  e.preventDefault();
  updateDirectionFromPointer(e.clientX, e.clientY);
});

const releaseLeftPointer = (e: PointerEvent): void => {
  if (e.pointerId !== leftPointerId) return;
  leftPointerId = null;
  clearAllDirections();
};
touchLeftZoneEl.addEventListener('pointerup', releaseLeftPointer);
touchLeftZoneEl.addEventListener('pointercancel', releaseLeftPointer);

function findNearestAttackButton(clientX: number, clientY: number): number | null {
  let bestId: number | null = null;
  let bestDist = Infinity;
  for (const el of atkBtnEls) {
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const d = Math.hypot(clientX - cx, clientY - cy);
    if (d < bestDist && d <= 48) {
      bestDist = d;
      bestId = Number(el.dataset.btnId);
    }
  }
  return bestId;
}

function syncAttackTouchButtons(): void {
  const activeIds = new Set(rightTouchButtons.values());
  for (const el of atkBtnEls) {
    const id = Number(el.dataset.btnId);
    const isPressed = activeIds.has(id);
    if (isPressed) {
      touchMask |= 1 << id;
    } else {
      touchMask &= ~(1 << id);
    }
    el.classList.toggle('is-active', isPressed);
  }
}

touchRightZoneEl.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  unlockVideoAudio();
  const btnId = findNearestAttackButton(e.clientX, e.clientY);
  if (btnId === null) return;
  touchRightZoneEl.setPointerCapture(e.pointerId);
  rightTouchButtons.set(e.pointerId, btnId);
  syncAttackTouchButtons();
});

touchRightZoneEl.addEventListener('pointermove', (e) => {
  if (!rightTouchButtons.has(e.pointerId)) return;
  e.preventDefault();
  const btnId = findNearestAttackButton(e.clientX, e.clientY);
  if (btnId !== null && rightTouchButtons.get(e.pointerId) !== btnId) {
    rightTouchButtons.set(e.pointerId, btnId);
    syncAttackTouchButtons();
  }
});

const releaseRightPointer = (e: PointerEvent): void => {
  if (!rightTouchButtons.has(e.pointerId)) return;
  rightTouchButtons.delete(e.pointerId);
  syncAttackTouchButtons();
};
touchRightZoneEl.addEventListener('pointerup', releaseRightPointer);
touchRightZoneEl.addEventListener('pointercancel', releaseRightPointer);

function bindPillAction(btn: HTMLButtonElement, buttonId: number, autoHideAfter = false): void {
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    unlockVideoAudio();
    btn.classList.add('is-active');
    touchMask |= 1 << buttonId;
  });
  const release = (): void => {
    btn.classList.remove('is-active');
    touchMask &= ~(1 << buttonId);
    if (autoHideAfter) {
      window.clearTimeout(coinAutoHideTimer);
      coinAutoHideTimer = window.setTimeout(() => {
        touchCoinBarEl.classList.add('is-hidden');
      }, 900);
    }
  };
  btn.addEventListener('pointerup', release);
  btn.addEventListener('pointercancel', release);
}

bindPillAction(hudCoinBtn, 2, false);
bindPillAction(hudStartBtn, 3, true);

function setTouchMenuOpen(open: boolean): void {
  touchMenuDrawerEl.hidden = !open;
  touchMenuToggleBtn.setAttribute('aria-expanded', String(open));
}

touchMenuToggleBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  unlockVideoAudio();
  setTouchMenuOpen(touchMenuDrawerEl.hidden);
});

touchMenuDrawerEl.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-drawer-action]');
  if (!btn) return;
  const action = btn.dataset.drawerAction;
  setTouchMenuOpen(false);
  unlockVideoAudio();

  if (action === 'invite') {
    window.parent.postMessage({ type: 'SNK_CLOUD_COPY_INVITE' }, window.location.origin);
  } else if (action === 'coin') {
    pulseRetroButton(2, 130);
  } else if (action === 'start') {
    pulseRetroButton(3, 130);
    touchCoinBarEl.classList.add('is-hidden');
  } else if (action === 'cycle-seat') {
    setPlayerIndexLive((activePlayerIndex + 1) % 4);
  } else if (action === 'toggle-pad') {
    const nextStyle: TouchPadStyle = activeTouchPadStyle === 'dpad' ? 'stick' : 'dpad';
    applyTouchPadStyleLive(nextStyle);
    window.parent.postMessage({ type: 'SNK_TOUCH_PAD_CHANGED', touchPadStyle: nextStyle }, window.location.origin);
  } else if (action === 'keymap') {
    window.parent.postMessage({ type: 'SNK_OPEN_KEYMAP' }, window.location.origin);
  } else if (action === 'fullscreen') {
    window.parent.postMessage({ type: 'SNK_TOGGLE_FULLSCREEN' }, window.location.origin);
  } else if (action === 'exit') {
    cleanupConnection();
    window.parent.postMessage({ type: 'SNK_CLOSE_REQUEST' }, window.location.origin);
  }
});

document.addEventListener('pointerdown', (e) => {
  if (!touchMenuDrawerEl.hidden && !touchMenuWrapEl.contains(e.target as Node)) {
    setTouchMenuOpen(false);
  }
});

// ---------- CloudRetro WebSocket + WebRTC Session ----------
function matchCloudGame(games: CloudGameEntry[], targetId: string): string | null {
  const targetNorm = targetId.trim().toLowerCase().replace(/\.zip$/i, '');
  for (const g of games) {
    const raw = (g.title || '').trim();
    if (!raw) continue;
    const norm = raw.toLowerCase().replace(/\.zip$/i, '');
    if (norm === targetNorm) return raw;
  }
  return null;
}

function mungOpusStereo(sdp: string): string {
  return sdp.replace(/(a=fmtp:111 .*)/g, '$1;stereo=1');
}

function flushBufferedIce(): void {
  if (!pc || !pc.remoteDescription) return;
  const items = bufferedRemoteIce.splice(0, bufferedRemoteIce.length);
  for (const item of items) {
    if (!item) continue;
    void pc.addIceCandidate(typeof item === 'string' ? undefined : new RTCIceCandidate(item)).catch(() => {});
  }
}

function cleanupConnection(): void {
  stopRetroPadLoop();
  stopNetStatsMonitor();
  window.clearTimeout(connectTimeoutTimer);
  window.clearTimeout(revealFallbackTimer);

  if (activeRoomId && ws && ws.readyState === WebSocket.OPEN) {
    sendPacket(EP.GAME_QUIT, { room_id: activeRoomId });
  }

  if (mediaStream) {
    for (const track of mediaStream.getTracks()) {
      track.stop();
    }
    mediaStream = null;
  }
  videoEl.srcObject = null;

  if (dataChannel) {
    try { dataChannel.close(); } catch { /* ignore */ }
    dataChannel = null;
  }
  if (pc) {
    try { pc.close(); } catch { /* ignore */ }
    pc = null;
  }
  if (ws) {
    try { ws.close(); } catch { /* ignore */ }
    ws = null;
  }
}

async function startWebRtc(serverIce: RTCIceServer[] | undefined, payload: CloudLaunchPayload): Promise<void> {
  setTotalProgress(52, '正在建立低延迟联机通道...');

  const mergedIce: RTCIceServer[] = [];
  if (Array.isArray(serverIce)) {
    mergedIce.push(...serverIce);
  }
  if (Array.isArray(payload.iceServers)) {
    for (const entry of payload.iceServers) {
      mergedIce.push(entry as RTCIceServer);
    }
  }
  if (mergedIce.length === 0) {
    mergedIce.push({ urls: 'stun:stun.cloudflare.com:3478' });
  }

  pc = new RTCPeerConnection({ iceServers: mergedIce });
  mediaStream = new MediaStream();
  videoEl.srcObject = mediaStream;

  dataChannel = pc.createDataChannel('data', {
    negotiated: true,
    id: 0,
    ordered: false,
    maxRetransmits: 0,
  });
  dataChannel.binaryType = 'arraybuffer';
  dataChannel.onmessage = (ev) => {
    try {
      const text =
        typeof ev.data === 'string'
          ? ev.data
          : new TextDecoder().decode(new Uint8Array(ev.data as ArrayBuffer));
      handleServerMessage(JSON.parse(text));
    } catch {
      // Ignore malformed datachannel frames
    }
  };

  pc.addTransceiver('video', { direction: 'recvonly' });
  pc.addTransceiver('audio', { direction: 'recvonly' });

  pc.ontrack = (event) => {
    mediaStream?.addTrack(event.track);
    void videoEl.play().catch(() => {});
  };

  pc.onicecandidate = (event) => {
    if (event.candidate) {
      sendPacket(EP.WEBRTC_SIGNAL, { ice: JSON.stringify(event.candidate) });
    }
  };

  pc.onsignalingstatechange = () => {
    if (pc?.signalingState === 'stable') {
      flushBufferedIce();
    }
  };

  pc.onconnectionstatechange = () => {
    if (!pc) return;
    if (pc.connectionState === 'connected') {
      setTotalProgress(80, activeRoomId ? '正在加入好友房间...' : '正在创建联机房间...');
      sendPacket(EP.GAME_START, {
        game_name: matchedGameTitle || payload.cloudretroId,
        room_id: activeRoomId || '',
        player_index: activePlayerIndex,
        record: false,
        record_user: '',
      });
    } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
      if (!gameStarted) {
        setStatusError('联机通道建立失败', '当前网络环境受限，请稍后重试或切换网络后再进房。');
      }
    }
  };

  try {
    const offer = await pc.createOffer();
    if (offer.sdp) {
      offer.sdp = mungOpusStereo(offer.sdp);
    }
    await pc.setLocalDescription(offer);
    setTotalProgress(64, '正在同步音视频流...');
    sendPacket(EP.INIT_WEBRTC_STREAM, {
      initiator: true,
      sdp: JSON.stringify(offer),
    });
  } catch {
    setStatusError('联机初始化失败', '浏览器暂不支持当前联机通道，建议更换 Chrome / Edge / Safari 重试。');
  }
}

function handleServerMessage(msg: { t?: number; id?: string; p?: Record<string, unknown> }): void {
  if (!currentPayload || typeof msg.t !== 'number') return;

  switch (msg.t) {
    case EP.LATENCY_CHECK:
      setTotalProgress(26, '正在匹配最佳联机节点...');
      sendPacket(EP.LATENCY_CHECK, {}, msg.id);
      break;

    case EP.INIT: {
      setTotalProgress(40, '正在校验联机房游戏...');
      const p = (msg.p || {}) as { ice?: RTCIceServer[]; games?: CloudGameEntry[] };
      const serverGames = Array.isArray(p.games) ? p.games : [];

      if (!activeRoomId) {
        const matched = matchCloudGame(serverGames, currentPayload.cloudretroId);
        if (!matched) {
          cleanupConnection();
          setStatusError(
            `${currentPayload.gameName} 联机房即将开放`,
            '该游戏当前支持单机畅玩，好友联机功能正在准备中，请返回点击「单人开始」体验。'
          );
          return;
        }
        matchedGameTitle = matched;
      }

      void startWebRtc(p.ice, currentPayload);
      break;
    }

    case EP.WEBRTC_SIGNAL: {
      const p = (msg.p || {}) as { sdp?: string; ice?: string };
      if (typeof p.sdp === 'string' && pc) {
        try {
          const remoteSdp = JSON.parse(p.sdp) as RTCSessionDescriptionInit;
          void pc.setRemoteDescription(new RTCSessionDescription(remoteSdp)).then(() => {
            flushBufferedIce();
          });
        } catch {
          // Ignore malformed SDP
        }
      } else if (typeof p.ice === 'string' && pc) {
        try {
          const cand = p.ice ? (JSON.parse(p.ice) as RTCIceCandidateInit) : '';
          if (!pc.remoteDescription || pc.signalingState !== 'stable') {
            bufferedRemoteIce.push(cand);
          } else if (cand) {
            void pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
        } catch {
          // Ignore malformed ICE
        }
      }
      break;
    }

    case EP.GAME_START: {
      const p = (msg.p || {}) as { roomId?: string };
      if (typeof p.roomId === 'string' && p.roomId) {
        activeRoomId = p.roomId;
      }
      setTotalProgress(94, '正在接收游戏画面...');
      startRetroPadLoop();
      void videoEl.play().catch(() => {});
      window.parent.postMessage(
        {
          type: 'SNK_CLOUD_ROOM',
          roomId: activeRoomId,
          nodeId: activeNodeId,
          gameSlug: currentPayload.gameSlug,
          playerIndex: activePlayerIndex,
        },
        window.location.origin
      );
      revealFallbackTimer = window.setTimeout(() => {
        revealLiveStream();
      }, 1500);
      break;
    }

    case EP.GAME_SET_PLAYER_INDEX: {
      const nextIdx = Number(msg.p);
      if (Number.isFinite(nextIdx)) {
        updateSeatDisplay(nextIdx);
        window.parent.postMessage(
          { type: 'SNK_CLOUD_SEAT', playerIndex: activePlayerIndex },
          window.location.origin
        );
      }
      break;
    }

    case EP.GAME_ERROR_NO_FREE_SLOTS:
      setStatusError('房间人数已满', '当前联机房间席位已满，请返回新建一个联机房间。');
      break;
  }
}

function buildSignalingWsUrl(roomId: string, nodeId: string): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = new URL(`${proto}//${window.location.host}/cloud-ws`);
  if (roomId) {
    url.searchParams.set('room_id', roomId);
  }
  if (nodeId && nodeId !== 'default') {
    url.searchParams.set('node', nodeId);
  }
  return url.toString();
}

function bootCloudSession(payload: CloudLaunchPayload): void {
  if (launched) return;
  launched = true;
  currentPayload = payload;
  window.clearInterval(readyPingTimer);

  setCrt(Boolean(payload.crt));
  if (payload.coverUrl) {
    statusBgEl.style.backgroundImage = `url("${payload.coverUrl}")`;
  }
  statusTitleEl.textContent = payload.roomId
    ? `正在加入 ${payload.gameName} 联机房`
    : `${payload.gameName} · 好友联机`;

  activeKeyMap = normalizeKeyMap(payload.keymap);
  activeRoomId = (payload.roomId || '').trim();
  activeNodeId = (payload.nodeId || 'default').trim() || 'default';
  activeNodeName = (payload.nodeName || '').trim();
  updateSeatDisplay(payload.playerIndex || 0);
  applyControlModeLive(payload.controlMode || 'pc');
  applyTouchPadStyleLive(payload.touchPadStyle || 'dpad');

  setTotalProgress(12, activeNodeName ? `正在连接 ${activeNodeName}...` : '正在连接联机服务器...');

  connectTimeoutTimer = window.setTimeout(() => {
    if (!gameStarted) {
      cleanupConnection();
      setStatusError('联机服务器连接超时', '当前联机服务响应较慢，请稍后重试或先体验单机模式。');
    }
  }, 18000);

  const wsUrl = buildSignalingWsUrl(activeRoomId, activeNodeId);
  ws = new WebSocket(wsUrl);

  ws.onopen = () => {
    setTotalProgress(22, '已连上联机服务器，正在分配房间...');
  };

  ws.onmessage = (event) => {
    try {
      handleServerMessage(JSON.parse(String(event.data)));
    } catch {
      // Ignore malformed packets
    }
  };

  ws.onerror = () => {
    if (!gameStarted) {
      setStatusError('联机服务暂时不可用', '请稍后再试，或先返回体验单机畅玩模式。');
    }
  };

  ws.onclose = () => {
    if (!gameStarted && statusActionBtn.hidden) {
      setStatusError('联机连接已断开', '房间已关闭或网络波动，请返回重新发起联机。');
    }
  };
}

videoEl.addEventListener('playing', () => {
  revealLiveStream();
});

videoEl.addEventListener('loadeddata', () => {
  revealLiveStream();
});

statusActionBtn.addEventListener('click', () => {
  cleanupConnection();
  window.parent.postMessage({ type: 'SNK_CLOSE_REQUEST' }, window.location.origin);
});

audioResumePill.addEventListener('click', () => {
  unlockVideoAudio();
});

window.addEventListener('pointerdown', unlockVideoAudio, { passive: true });
window.addEventListener('beforeunload', cleanupConnection);

type CloudPlayerMessage =
  | CloudLaunchPayload
  | { type: 'SNK_CRT'; enabled: boolean }
  | { type: 'SNK_KEYMAP'; keymap: ArcadeKeyMap }
  | { type: 'SNK_CONTROL_MODE'; controlMode: ControlMode }
  | { type: 'SNK_TOUCH_PAD'; touchPadStyle: TouchPadStyle }
  | { type: 'SNK_SET_PLAYER_INDEX'; playerIndex: number }
  | { type: 'SNK_FOCUS' };

window.addEventListener('message', (event: MessageEvent) => {
  if (event.origin !== window.location.origin) return;
  const data = event.data as CloudPlayerMessage | null;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SNK_CLOUD_LAUNCH') {
    bootCloudSession(data);
  } else if (data.type === 'SNK_CRT') {
    setCrt(Boolean(data.enabled));
  } else if (data.type === 'SNK_KEYMAP') {
    activeKeyMap = normalizeKeyMap(data.keymap);
  } else if (data.type === 'SNK_CONTROL_MODE') {
    applyControlModeLive(data.controlMode);
  } else if (data.type === 'SNK_TOUCH_PAD') {
    applyTouchPadStyleLive(data.touchPadStyle);
  } else if (data.type === 'SNK_SET_PLAYER_INDEX') {
    setPlayerIndexLive(data.playerIndex);
  } else if (data.type === 'SNK_FOCUS') {
    window.focus();
  }
});

// Notify parent frame so SNK_CLOUD_LAUNCH is never missed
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
