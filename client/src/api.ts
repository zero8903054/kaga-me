import { createLocalDemoApi } from './localDemoApi';
import type {
  ApplyPresetRequest,
  ApplyPresetResponse,
  CharacterBundleResponse,
  CheckinRequest,
  CheckinResponse,
  EinkCardPayload,
  FocusResponse,
  ProjectResponse,
  ProjectsResponse,
  RoomPlacement,
  RoomResponse,
  RoomsResponse,
  SavePlacementsRequest,
  SavePlacementsResponse,
  SwitchJobRequest,
  SwitchJobResponse,
  UpdateProjectRequest,
  UsersResponse,
  WsEvent,
  ZonePrivacyRequest
} from './types';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...init
  });
  const text = await res.text();
  let body: (T & { error?: string }) | null = null;
  if (text) {
    try {
      body = JSON.parse(text) as T & { error?: string };
    } catch {
      body = null;
    }
  }
  if (!res.ok) {
    throw new Error(body?.error ?? `HTTP ${res.status}: ${text || res.statusText}`);
  }
  return (body ?? {}) as T;
}

const IS_STATIC_DEMO = import.meta.env.VITE_STATIC_DEMO === 'true';

const remoteApi = {
  getUsers: () => fetchJson<UsersResponse>('/api/users'),
  getCharacter: (userId: string) => fetchJson<CharacterBundleResponse>(`/api/characters/${userId}`),
  activateFocus: (userId: string) =>
    fetchJson<FocusResponse>(`/api/characters/${userId}/focus`, { method: 'POST' }),
  switchJob: (userId: string, jobId: string) =>
    fetchJson<SwitchJobResponse>(`/api/characters/${userId}/job`, {
      method: 'POST',
      body: JSON.stringify({ jobId } satisfies SwitchJobRequest)
    }),
  checkin: (userId: string, actionId: string, sourceType = 'nfc_tag') =>
    fetchJson<CheckinResponse>('/api/actions/checkin', {
      method: 'POST',
      body: JSON.stringify({ userId, actionId, sourceType } satisfies CheckinRequest)
    }),
  getRooms: () => fetchJson<RoomsResponse>('/api/rooms'),
  saveRoomPlacements: (roomId: string, userId: string, placements: RoomPlacement[]) =>
    fetchJson<SavePlacementsResponse>(`/api/rooms/${roomId}/placements`, {
      method: 'PUT',
      body: JSON.stringify({ userId, placements } satisfies SavePlacementsRequest)
    }),
  applyPreset: (roomId: string, userId: string, presetId: string) =>
    fetchJson<ApplyPresetResponse>(`/api/rooms/${roomId}/preset`, {
      method: 'POST',
      body: JSON.stringify({ userId, presetId } satisfies ApplyPresetRequest)
    }),
  setZonePrivacy: (roomId: string, zoneId: string, isPublic: boolean) =>
    fetchJson<RoomResponse>(`/api/rooms/${roomId}/zones/${zoneId}/privacy`, {
      method: 'PATCH',
      body: JSON.stringify({ isPublic } satisfies ZonePrivacyRequest)
    }),
  getProjects: () => fetchJson<ProjectsResponse>('/api/projects'),
  updateProject: (id: string, progressPct: number) =>
    fetchJson<ProjectResponse>(`/api/projects/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ progressPct } satisfies UpdateProjectRequest)
    }),
  getEinkCard: (userId: string) => fetchJson<EinkCardPayload>(`/api/eink/${userId}/card`)
};

// 標註型別，讓靜態展示版的回應也必須符合同一份 API 契約
export const api: typeof remoteApi = IS_STATIC_DEMO ? createLocalDemoApi() : remoteApi;

const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 30000;

/** 斷線後自動重連。重新連上時呼叫 onReconnect，讓畫面補回斷線期間錯過的變更。 */
export function connectWs(handlers: {
  onEvent: (evt: WsEvent) => void;
  onReconnect: () => void;
}): () => void {
  if (IS_STATIC_DEMO) {
    return () => {};
  }
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const url = `${proto}//${location.host}/ws`;
  let ws: WebSocket;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let failedAttempts = 0;
  let stopped = false;

  const open = () => {
    ws = new WebSocket(url);
    ws.addEventListener('open', () => {
      const isReconnect = failedAttempts > 0;
      failedAttempts = 0;
      if (isReconnect) handlers.onReconnect();
    });
    ws.addEventListener('message', (e) => {
      try {
        handlers.onEvent(JSON.parse(String(e.data)) as WsEvent);
      } catch {
        // ignore malformed messages
      }
    });
    ws.addEventListener('close', () => {
      if (stopped) return;
      const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** failedAttempts);
      failedAttempts += 1;
      retryTimer = setTimeout(open, delay);
    });
  };

  open();
  return () => {
    stopped = true;
    clearTimeout(retryTimer);
    ws.close();
  };
}
