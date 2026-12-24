import type { ArcadeKeyAction, ArcadeKeyMap, ControlMode, TouchPadStyle } from './types';

const KEYMAP_STORAGE_KEY = 'snk-arcade-web:keymap:v1';
const CONTROL_MODE_STORAGE_KEY = 'snk-arcade-web:control-mode:v1';
const TOUCH_PAD_STORAGE_KEY = 'snk-arcade-web:touch-pad:v1';

export const MOBILE_CONTROL_SUMMARY = '满屏游玩 · 左下方向/摇杆 · 右下轻重拳脚 · 顶部投币开始（开打自动隐藏）';

export function loadTouchPadStyle(): TouchPadStyle {
  try {
    const saved = localStorage.getItem(TOUCH_PAD_STORAGE_KEY);
    if (saved === 'dpad' || saved === 'stick') {
      return saved;
    }
  } catch {
    // Ignore storage access errors.
  }
  return 'dpad';
}

export function saveTouchPadStyle(style: TouchPadStyle): void {
  try {
    localStorage.setItem(TOUCH_PAD_STORAGE_KEY, style);
  } catch {
    // Ignore storage write errors.
  }
}

export function detectDeviceControlMode(): ControlMode {
  const ua = navigator.userAgent || '';
  const mobileUa = /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|MicroMessenger/i.test(ua);
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const hasTouch = (navigator.maxTouchPoints || 0) > 0;
  const narrowScreen = typeof window.innerWidth === 'number' && window.innerWidth <= 900;

  if (mobileUa || (coarsePointer && hasTouch) || (hasTouch && narrowScreen)) {
    return 'mobile';
  }
  return 'pc';
}

export function loadControlMode(): { mode: ControlMode; remembered: boolean } {
  try {
    const saved = localStorage.getItem(CONTROL_MODE_STORAGE_KEY);
    if (saved === 'mobile' || saved === 'pc') {
      return { mode: saved, remembered: true };
    }
  } catch {
    // Ignore storage access errors.
  }

  const detected = detectDeviceControlMode();
  try {
    localStorage.setItem(CONTROL_MODE_STORAGE_KEY, detected);
  } catch {
    // Ignore storage write errors.
  }
  return { mode: detected, remembered: false };
}

export function saveControlMode(mode: ControlMode): void {
  try {
    localStorage.setItem(CONTROL_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage write errors.
  }
}

// Custom mobile virtual gamepad for SNK Neo Geo / Capcom CPS / IGS PGM:
// - Explicit 「投币」(Coin = 2) and 「开始」(Start = 3) pills
// - Ergonomic 2x2 轻拳(A=0) / 重拳(C=1) / 轻脚(B=8) / 重脚(D=9)
// - Smooth left arcade stick zone
// - Zero Fast / Slow / Rewind speed buttons (strictly normal 60 FPS arcade speed)
export const MOBILE_VIRTUAL_GAMEPAD = [
  {
    type: 'zone',
    id: 'dpad',
    location: 'left',
    left: '50%',
    top: '50%',
    joystickInput: false,
    color: 'rgba(255, 255, 255, 0.55)',
    inputValues: [4, 5, 6, 7],
  },
  {
    type: 'button',
    text: '轻拳',
    id: 'lp',
    location: 'right',
    left: 8,
    top: 8,
    fontSize: 14,
    bold: true,
    input_value: 0,
  },
  {
    type: 'button',
    text: '重拳',
    id: 'hp',
    location: 'right',
    left: 80,
    top: 8,
    fontSize: 14,
    bold: true,
    input_value: 1,
  },
  {
    type: 'button',
    text: '轻脚',
    id: 'lk',
    location: 'right',
    left: 8,
    top: 78,
    fontSize: 14,
    bold: true,
    input_value: 8,
  },
  {
    type: 'button',
    text: '重脚',
    id: 'hk',
    location: 'right',
    left: 80,
    top: 78,
    fontSize: 14,
    bold: true,
    input_value: 9,
  },
  {
    type: 'button',
    text: '投币',
    id: 'coin',
    location: 'center',
    left: 0,
    fontSize: 13,
    bold: true,
    block: true,
    input_value: 2,
  },
  {
    type: 'button',
    text: '开始',
    id: 'start',
    location: 'center',
    left: 84,
    fontSize: 13,
    bold: true,
    block: true,
    input_value: 3,
  },
];

// Verified against FBNeo libretro (d_neogeo.cpp + retro_input.cpp RETROPAD_CLASSIC):
// Button A (轻拳) = FIRE01 = JOYPAD_B (0)
// Button B (轻脚) = FIRE02 = JOYPAD_A (8)
// Button C (重拳) = FIRE03 = JOYPAD_Y (1)
// Button D (重脚) = FIRE04 = JOYPAD_X (9)
export const ACTION_TO_RETROPAD_ID: Record<ArcadeKeyAction, number> = {
  up: 4,
  down: 5,
  left: 6,
  right: 7,
  lp: 0,
  hp: 1,
  lk: 8,
  hk: 9,
  coin: 2,
  start: 3,
  extra1: 10,
  extra2: 11,
};

export const ACTION_TO_GAMEPAD_BUTTON: Record<ArcadeKeyAction, string> = {
  up: 'DPAD_UP',
  down: 'DPAD_DOWN',
  left: 'DPAD_LEFT',
  right: 'DPAD_RIGHT',
  lp: 'BUTTON_2',
  hp: 'BUTTON_4',
  lk: 'BUTTON_1',
  hk: 'BUTTON_3',
  coin: 'SELECT',
  start: 'START',
  extra1: 'LEFT_TOP_SHOULDER',
  extra2: 'RIGHT_TOP_SHOULDER',
};

export const DEFAULT_KEYMAP: ArcadeKeyMap = {
  up: 87,     // W
  down: 83,   // S
  left: 65,   // A
  right: 68,  // D
  lp: 72,     // H - 轻拳 (A)
  hp: 74,     // J - 重拳 (C)
  lk: 75,     // K - 轻脚 (B)
  hk: 76,     // L - 重脚 (D)
  coin: 32,   // Space - 投币 (避开 Shift 防止触发中文输入法切换)
  start: 13,  // Enter - 开始
  extra1: 85, // U - 组合键 / 六键扩展 1
  extra2: 73, // I - 组合键 / 六键扩展 2
};

export interface KeyBindingField {
  action: ArcadeKeyAction;
  label: string;
  hint: string;
}

export interface KeyBindingGroup {
  title: string;
  items: KeyBindingField[];
}

export const KEYMAP_GROUPS: KeyBindingGroup[] = [
  {
    title: '方向移动',
    items: [
      { action: 'up', label: '上', hint: '跳跃 / 上' },
      { action: 'down', label: '下', hint: '下蹲 / 下' },
      { action: 'left', label: '左', hint: '向左移动' },
      { action: 'right', label: '右', hint: '向右移动' },
    ],
  },
  {
    title: '出招按键',
    items: [
      { action: 'lp', label: '轻拳 (A)', hint: '射击 / 攻击' },
      { action: 'hp', label: '重拳 (C)', hint: '手雷 / 重攻' },
      { action: 'lk', label: '轻脚 (B)', hint: '跳跃 / 轻踢' },
      { action: 'hk', label: '重脚 (D)', hint: '道具 / 重踢' },
    ],
  },
  {
    title: '投币、开始与扩展键',
    items: [
      { action: 'coin', label: '投币', hint: '避免与输入法冲突' },
      { action: 'start', label: '开始', hint: '确认 / 暂停' },
      { action: 'extra1', label: '扩展键 1', hint: 'AB 闪避 / 六键' },
      { action: 'extra2', label: '扩展键 2', hint: 'CD 吹飞 / 六键' },
    ],
  },
];

const SPECIAL_KEY_LABELS: Record<number, string> = {
  8: 'Backspace',
  9: 'Tab',
  13: '回车',
  16: 'Shift',
  17: 'Ctrl',
  18: 'Alt',
  32: '空格',
  37: '←',
  38: '↑',
  39: '→',
  40: '↓',
  186: ';',
  187: '=',
  188: ',',
  189: '-',
  190: '.',
  191: '/',
  192: '`',
  219: '[',
  220: '\\',
  221: ']',
  222: "'",
};

export function formatKeyCodeLabel(code: number): string {
  if (!code || code <= 0) return '未绑定';
  if (SPECIAL_KEY_LABELS[code]) return SPECIAL_KEY_LABELS[code];
  if (code >= 65 && code <= 90) return String.fromCharCode(code);
  if (code >= 48 && code <= 57) return String.fromCharCode(code);
  if (code >= 96 && code <= 105) return `小键盘 ${code - 96}`;
  if (code >= 112 && code <= 123) return `F${code - 111}`;
  return `Key ${code}`;
}

export function normalizeKeyMap(input?: Partial<ArcadeKeyMap> | null): ArcadeKeyMap {
  const result: ArcadeKeyMap = { ...DEFAULT_KEYMAP };
  if (!input || typeof input !== 'object') return result;
  for (const key of Object.keys(DEFAULT_KEYMAP) as ArcadeKeyAction[]) {
    const val = input[key];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      result[key] = Math.trunc(val);
    }
  }
  return result;
}

export function loadKeyMap(): ArcadeKeyMap {
  try {
    const raw = localStorage.getItem(KEYMAP_STORAGE_KEY);
    if (raw) {
      return normalizeKeyMap(JSON.parse(raw) as Partial<ArcadeKeyMap>);
    }
  } catch {
    // Ignore invalid saved keymap.
  }
  return { ...DEFAULT_KEYMAP };
}

export function saveKeyMap(map: ArcadeKeyMap): void {
  localStorage.setItem(KEYMAP_STORAGE_KEY, JSON.stringify(normalizeKeyMap(map)));
}

export function resetKeyMap(): ArcadeKeyMap {
  localStorage.removeItem(KEYMAP_STORAGE_KEY);
  return { ...DEFAULT_KEYMAP };
}

export function formatKeySummary(map: ArcadeKeyMap): string {
  const move = `${formatKeyCodeLabel(map.up)}${formatKeyCodeLabel(map.down)}${formatKeyCodeLabel(map.left)}${formatKeyCodeLabel(map.right)}`;
  return `${move} 移动 · ${formatKeyCodeLabel(map.lp)} 轻拳 · ${formatKeyCodeLabel(map.hp)} 重拳 · ${formatKeyCodeLabel(map.lk)} 轻脚 · ${formatKeyCodeLabel(map.hk)} 重脚 · ${formatKeyCodeLabel(map.coin)}投币 · ${formatKeyCodeLabel(map.start)}开始`;
}

export function toEjsDefaultControls(
  map: ArcadeKeyMap
): Record<number, Record<number, { value: number; value2?: string }>> {
  const p1: Record<number, { value: number; value2?: string }> = {};

  for (const action of Object.keys(ACTION_TO_RETROPAD_ID) as ArcadeKeyAction[]) {
    const id = ACTION_TO_RETROPAD_ID[action];
    p1[id] = {
      value: map[action],
      value2: ACTION_TO_GAMEPAD_BUTTON[action],
    };
  }

  // Clear unused triggers, analog sticks (16..23), and quick/speed hotkeys (24..29)
  // so H / J / K / L / U / I never collide with EmulatorJS's default stick bindings
  // and Fast Forward / Slow Motion / Rewind stay disabled at normal arcade speed.
  for (const unusedId of [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29]) {
    p1[unusedId] = { value: 0 };
  }

  return { 0: p1 };
}
