/**
 * 前後端共用的 API 契約。只放型別，不放執行期程式碼。
 * 改動這裡會同時影響 client/ 與 server/，兩邊都要通過型別檢查。
 */

export type ActionCategory = 'read' | 'workout' | 'craft' | 'work' | 'civic' | 'rest';
export type StatKey = 'str' | 'dex' | 'int' | 'rep';

// ---- 資料定義 ----

export interface GameConfig {
  propertyName: string;
  propertyAddress: string;
  expBasePerLevel: number;
  expGrowthPerLevel: number;
  deviceMultiplier: number;
  fatigueMultiplier: number;
  focusBuffMultiplier: number;
  focusBuffMpCost: number;
  dailySoftCapCount: number;
  softCapMultiplier: number;
  dailyBaseHpRestore: number;
  glimmerChance: number;
  jobStarThresholds: number[];
  roomPublishReward: { dex: number; rep: number; exp: number };
  roomPublishCooldownMinutes: number;
  roomPublishMaxDailyRewards: number;
}

export interface RoomZone {
  id: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  isPublic: boolean;
}

export interface NfcPoint {
  id: string;
  label: string;
  x: number;
  y: number;
  actionId: string;
}

export interface RoomPlacement {
  id: string;
  furnitureId: string;
  gridX: number;
  gridY: number;
  rotation: 0 | 90 | 180 | 270;
}

export interface RoomPreset {
  id: string;
  name: string;
  placements: RoomPlacement[];
}

export interface RoomFloorDef {
  id: string;
  name: string;
  floor: string;
  widthTiles: number;
  heightTiles: number;
  layout: string[];
  zones: RoomZone[];
  nfcPoints: NfcPoint[];
  presets: RoomPreset[];
}

/** 樓層定義加上目前的擺設與隱私狀態 */
export interface RoomState extends RoomFloorDef {
  placements: RoomPlacement[];
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface FurnitureDef {
  id: string;
  name: string;
  category: string;
  w: number;
  h: number;
  blocking: boolean;
  color: string;
  accent: string;
}

export interface ActionDef {
  id: string;
  name: string;
  category: ActionCategory;
  sourceHint: string;
  baseExp: number;
  hpDelta: number;
  mpDelta: number;
  statDeltas: Partial<Record<StatKey, number>>;
  description: string;
}

export interface JobDef {
  id: string;
  name: string;
  title: string;
  color: string;
  passiveCategories: ActionCategory[];
  passiveBonus: number;
  passiveDescription: string;
  unlockRequirements: {
    stats: Partial<Record<StatKey, number>>;
    actionCounts: Partial<Record<ActionCategory, number>>;
  };
}

export interface SkillDef {
  id: string;
  name: string;
  category: ActionCategory;
  minStat?: { stat: StatKey; value: number };
  requiredJob?: string;
  description: string;
  expBonus: number;
}

export interface UserRecord {
  id: string;
  handle: string;
  displayName: string;
  hasEinkDevice: boolean;
  expMultiplier: number;
  avatarSeed: number;
}

export interface UserSummary extends UserRecord {
  level: number;
  currentJobId: string;
}

export interface CharacterState {
  userId: string;
  level: number;
  totalExp: number;
  currentJobId: string;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  str: number;
  dex: number;
  int: number;
  rep: number;
  statusState: 'normal' | 'fatigued';
  focusBuffCharges: number;
  lastResetDate: string;
}

export interface CharacterJobState {
  jobId: string;
  masteryStar: number;
  jobExp: number;
  isUnlocked: boolean;
}

export interface CharacterSkillState {
  skillId: string;
  unlockedViaGlimmer: boolean;
  unlockedAt: string;
}

export interface ActivityLogRecord {
  id: number;
  userId: string;
  sourceType: string;
  actionId: string;
  category: string;
  expGained: number;
  statDelta: Record<string, number>;
  glimmerSkillId: string | null;
  localDate: string;
  createdAt: string;
}

export interface ProjectRecord {
  id: string;
  title: string;
  type: string;
  description: string;
  progressPct: number;
  status: string;
  linkedRoomId: string;
}

export interface LevelProgress {
  level: number;
  currentLevelExp: number;
  nextLevelExp: number;
}

export interface MultiplierBreakdown {
  device: number;
  fatigue: number;
  focus: number;
  jobPassive: number;
  skillBonus: number;
  softCap: number;
}

export interface RoomPublishReward {
  eligible: boolean;
  reason?: string;
  dex: number;
  rep: number;
  exp: number;
}

// ---- REST 請求 ----

export interface CheckinRequest {
  userId: string;
  actionId: string;
  sourceType?: string;
}

export interface SwitchJobRequest {
  jobId: string;
}

export interface SavePlacementsRequest {
  userId: string;
  placements: RoomPlacement[];
}

export interface ApplyPresetRequest {
  userId: string;
  presetId: string;
}

export interface ZonePrivacyRequest {
  isPublic: boolean;
}

export interface UpdateProjectRequest {
  progressPct: number;
  status?: string;
}

// ---- REST 回應 ----

export interface UsersResponse {
  users: UserSummary[];
}

export interface CharacterBundleResponse {
  user: UserRecord;
  character: CharacterState;
  levelProgress: LevelProgress;
  jobs: CharacterJobState[];
  skills: CharacterSkillState[];
  todayCategoryCounts: Record<string, number>;
  dailyCapLimit: number;
  recentLogs: ActivityLogRecord[];
  catalogs: {
    actions: ActionDef[];
    jobs: JobDef[];
    skills: SkillDef[];
    config: GameConfig;
  };
}

export interface FocusResponse {
  character: CharacterState;
}

export interface SwitchJobResponse {
  ok: true;
  currentJobId: string;
}

export interface CheckinResponse {
  character: CharacterState;
  levelProgress: LevelProgress;
  expGained: number;
  statDelta: Record<string, number>;
  multipliers: MultiplierBreakdown;
  leveledUp: boolean;
  previousLevel: number;
  newlyUnlockedJobs: string[];
  glimmerSkill: SkillDef | null;
}

export interface RoomsResponse {
  propertyName: string;
  propertyAddress: string;
  rooms: RoomState[];
  furniture: FurnitureDef[];
}

export interface RoomResponse {
  room: RoomState;
}

export interface SavePlacementsResponse extends RoomResponse {
  reward: RoomPublishReward;
}

export interface ApplyPresetResponse extends RoomResponse {
  appliedPreset: string;
}

export interface ProjectsResponse {
  projects: ProjectRecord[];
}

export interface ProjectResponse {
  project: ProjectRecord;
}

export interface EinkCardPayload {
  width: number;
  height: number;
  grayscaleLevels: number;
  propertyTag: string;
  userId: string;
  displayName: string;
  handle: string;
  avatarSeed: number;
  hasEinkDevice: boolean;
  deviceBonusLabel: string;
  level: number;
  jobId: string;
  jobName: string;
  jobStar: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  str: number;
  dex: number;
  int: number;
  rep: number;
  buffLabel: string;
  skillCount: number;
  syncedAt: string;
}

// ---- WebSocket ----

export interface WsEvent {
  type: 'room:updated' | 'character:updated' | 'project:updated';
  payload: unknown;
  timestamp: string;
}
