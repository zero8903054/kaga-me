import type {
  ActionDef,
  FurnitureDef,
  GameConfig,
  JobDef,
  ProjectRecord,
  RoomFloorDef,
  SkillDef
} from '../../shared/apiTypes';

export type * from '../../shared/apiTypes';

export type ProjectSeed = ProjectRecord;

export interface GameData {
  config: GameConfig;
  rooms: RoomFloorDef[];
  furniture: FurnitureDef[];
  actions: ActionDef[];
  jobs: JobDef[];
  skills: SkillDef[];
  projects: ProjectSeed[];
}
