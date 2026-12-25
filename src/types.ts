export type ArcadePlatform = 'neogeo' | 'cps1' | 'cps2' | 'pgm';
export type PlayMode = 'local' | 'netplay' | 'cloudretro';

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface RuntimeConfig {
  siteName: string;
  romBaseUrl: string;
  biosBaseUrl: string;
  coverBaseUrl: string;
  emulatorJsDataUrl: string;
  emulatorJsNetplayDataUrl: string;
  netplayServerUrl: string;
  cloudRetroUrl: string;
  iceServers: IceServerConfig[];
  defaultMode: PlayMode;
  defaultCrt: boolean;
}

export interface ArcadeGame {
  id: number;
  slug: string;
  title: string;
  subtitle: string;
  platform: ArcadePlatform;
  publisher: string;
  genre: string;
  year: number;
  players: number;
  rom: string;
  bios: string;
  core: string;
  cover: string;
  palette: [string, string, string];
  controls: string;
  cloudretroId: string;
}

export type ArcadeKeyAction =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'lp'
  | 'hp'
  | 'lk'
  | 'hk'
  | 'coin'
  | 'start'
  | 'extra1'
  | 'extra2';

export type ControlMode = 'pc' | 'mobile';
export type TouchPadStyle = 'dpad' | 'stick';

export type ArcadeKeyMap = Record<ArcadeKeyAction, number>;

export interface PlayerLaunchPayload {
  type: 'SNK_LAUNCH';
  gameId: number;
  gameName: string;
  coverUrl?: string;
  core: string;
  romUrl?: string;
  romFile?: File;
  biosUrl?: string;
  biosFile?: File;
  dataPath: string;
  mode: 'local' | 'netplay';
  netplayServerUrl: string;
  iceServers: IceServerConfig[];
  crt: boolean;
  keymap: ArcadeKeyMap;
  controlMode: ControlMode;
  touchPadStyle: TouchPadStyle;
}

export interface CloudLaunchPayload {
  type: 'SNK_CLOUD_LAUNCH';
  gameSlug: string;
  gameName: string;
  cloudretroId: string;
  coverUrl?: string;
  roomId?: string;
  nodeId?: string;
  nodeName?: string;
  playerIndex: number;
  cloudRetroUrl: string;
  iceServers: IceServerConfig[];
  crt: boolean;
  keymap: ArcadeKeyMap;
  controlMode: ControlMode;
  touchPadStyle: TouchPadStyle;
}

export interface AcceleratorNode {
  id: string;
  name: string;
  region: string;
  probeUrl: string;
  iceServers: IceServerConfig[];
  games: string[];
  capacity: number;
  activeRooms: number;
  lastSeen: number;
}

export interface RoomMember {
  seat: number;
  label: string;
  isHost: boolean;
}

export interface ArcadeRoom {
  id: string;
  code: string;
  gameSlug: string;
  gameTitle: string;
  maxPlayers: number;
  playerCount: number;
  hasPassword: boolean;
  password?: string;
  status: 'waiting' | 'playing';
  cloudRoomId: string;
  nodeId: string;
  members: RoomMember[];
  createdAt: number;
  updatedAt: number;
}
