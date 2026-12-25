import type {
  AuditLogRecord,
  BackendConnectionConfig,
  BotnoiCreateContractInput,
  BotnoiCreateContractResult,
  ContractRecord,
  DormSettings,
  IdCardImagePayload,
  RoomRecord,
  TestPurgeLogRecord,
} from '../types/contract';
import { ApiError, gasApi, gasTestConnection } from './gasApi';
import {
  clearAdminSession,
  getAdminSessionSync,
  mockStore,
  saveAdminSession,
  type AdminSession,
} from './mockStore';

const CONFIG_STORAGE_KEY = 'dorm_contract_backend_config_v1';
export const CONNECTION_CONFIG_CHANGE_EVENT = 'dorm-connection-config-change';

const memoryConfigFallback = new Map<string, string>();

function readConfigRaw(): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(CONFIG_STORAGE_KEY);
    }
  } catch {
    // Fallback below
  }
  return memoryConfigFallback.get(CONFIG_STORAGE_KEY) ?? null;
}

function writeConfigRaw(val: string): void {
  const prev = readConfigRaw();
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CONFIG_STORAGE_KEY, val);
    } else {
      memoryConfigFallback.set(CONFIG_STORAGE_KEY, val);
    }
  } catch {
    memoryConfigFallback.set(CONFIG_STORAGE_KEY, val);
  }
  if (prev !== val && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new Event(CONNECTION_CONFIG_CHANGE_EVENT));
  }
}

function isValidHttpsUrl(url: string): boolean {
  const clean = url.trim();
  if (!/^https:\/\/.+/i.test(clean)) return false;
  try {
    const parsed = new URL(clean);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function readGasParamFromLocation(): string {
  if (typeof window === 'undefined' || !window.location) return '';
  try {
    const searchParams = new URLSearchParams(window.location.search || '');
    const fromSearch = (searchParams.get('gas') || '').trim();
    if (isValidHttpsUrl(fromSearch)) return fromSearch;

    const hash = window.location.hash || '';
    const qIdx = hash.indexOf('?');
    if (qIdx !== -1) {
      const hashParams = new URLSearchParams(hash.slice(qIdx + 1));
      const fromHash = (hashParams.get('gas') || '').trim();
      if (isValidHttpsUrl(fromHash)) return fromHash;
    }
  } catch {
    // Ignore malformed query strings
  }
  return '';
}

function readDefaultEnvGasUrl(): string {
  const raw =
    typeof import.meta !== 'undefined' && import.meta.env
      ? String(import.meta.env.VITE_DEFAULT_GAS_URL || '').trim()
      : '';
  return isValidHttpsUrl(raw) ? raw : '';
}

function readStoredConfig(): BackendConnectionConfig | null {
  const raw = readConfigRaw();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<BackendConnectionConfig>;
    if (parsed.mode === 'gas' || parsed.mode === 'demo') {
      return {
        mode: parsed.mode,
        gasUrl: typeof parsed.gasUrl === 'string' ? parsed.gasUrl : '',
      };
    }
  } catch {
    // Ignore corrupt config
  }
  return null;
}

function getConfig(): BackendConnectionConfig {
  const urlGas = readGasParamFromLocation();
  const stored = readStoredConfig();
  if (urlGas) {
    const autoCfg: BackendConnectionConfig = { mode: 'gas', gasUrl: urlGas };
    if (!stored || stored.mode !== 'gas' || stored.gasUrl.trim() !== urlGas) {
      writeConfigRaw(JSON.stringify(autoCfg));
    }
    return autoCfg;
  }
  if (stored) {
    return stored;
  }
  const envGas = readDefaultEnvGasUrl();
  if (envGas) {
    const envCfg: BackendConnectionConfig = { mode: 'gas', gasUrl: envGas };
    writeConfigRaw(JSON.stringify(envCfg));
    return envCfg;
  }
  return { mode: 'demo', gasUrl: '' };
}

function requireGasSessionToken(): string {
  const session = getAdminSessionSync();
  if (!session?.sessionToken) {
    throw new ApiError('Unauthorized: กรุณาเข้าสู่ระบบผู้ดูแลหอพัก', 401);
  }
  return session.sessionToken;
}

function useGas(): string | null {
  const cfg = getConfig();
  if (cfg.mode === 'gas' && cfg.gasUrl.trim()) {
    return cfg.gasUrl.trim();
  }
  return null;
}

export const apiClient = {
  getConnectionConfig(): BackendConnectionConfig {
    return getConfig();
  },

  setConnectionConfig(config: BackendConnectionConfig): void {
    const clean: BackendConnectionConfig = {
      mode: config.mode === 'gas' ? 'gas' : 'demo',
      gasUrl: (config.gasUrl || '').trim(),
    };
    writeConfigRaw(JSON.stringify(clean));
    // Reset admin session when switching backends so demo tokens are never sent to live GAS.
    clearAdminSession();
  },

  subscribeConnectionConfig(listener: () => void): () => void {
    if (typeof window === 'undefined') {
      return () => {};
    }
    window.addEventListener(CONNECTION_CONFIG_CHANGE_EVENT, listener);
    window.addEventListener('storage', listener);
    window.addEventListener('hashchange', listener);
    return () => {
      window.removeEventListener(CONNECTION_CONFIG_CHANGE_EVENT, listener);
      window.removeEventListener('storage', listener);
      window.removeEventListener('hashchange', listener);
    };
  },

  testGasConnection(gasUrl: string): Promise<{ ok: boolean; message: string }> {
    return gasTestConnection(gasUrl);
  },

  listAvailableRooms(): Promise<RoomRecord[]> {
    const gasUrl = useGas();
    return gasUrl ? gasApi.listAvailableRooms(gasUrl) : mockStore.listAvailableRooms();
  },

  getDormSettingsPublic(): Promise<DormSettings> {
    const gasUrl = useGas();
    return gasUrl ? gasApi.getDormSettingsPublic(gasUrl) : mockStore.getDormSettingsPublic();
  },

  createContractFromChatbot(
    input: BotnoiCreateContractInput,
  ): Promise<BotnoiCreateContractResult> {
    const gasUrl = useGas();
    return gasUrl
      ? gasApi.createContractFromChatbot(gasUrl, input)
      : mockStore.createContractFromChatbot(input);
  },

  getContractByToken(
    token: string,
  ): Promise<{ contract: ContractRecord; dorm: DormSettings }> {
    const gasUrl = useGas();
    return gasUrl
      ? gasApi.getContractByToken(gasUrl, token)
      : mockStore.getContractByToken(token);
  },

  submitTenantSignature(params: {
    token: string;
    signatureBase64: string;
    acceptedTerms: boolean;
  }): Promise<ContractRecord> {
    const gasUrl = useGas();
    return gasUrl
      ? gasApi.submitTenantSignature(gasUrl, params)
      : mockStore.submitTenantSignature(params);
  },

  async adminLogin(username: string, password: string): Promise<AdminSession> {
    const gasUrl = useGas();
    if (gasUrl) {
      const session = await gasApi.adminLogin(gasUrl, username, password);
      saveAdminSession(session);
      return session;
    }
    return mockStore.adminLogin(username, password);
  },

  async adminLogout(): Promise<void> {
    await mockStore.adminLogout();
  },

  getAdminSession(): AdminSession | null {
    return getAdminSessionSync();
  },

  listContractsAdmin(): Promise<ContractRecord[]> {
    const gasUrl = useGas();
    if (gasUrl) {
      return gasApi.listContractsAdmin(gasUrl, requireGasSessionToken());
    }
    return mockStore.listContractsAdmin();
  },

  getContractDetailAdmin(
    contractId: string,
  ): Promise<{ contract: ContractRecord; dorm: DormSettings }> {
    const gasUrl = useGas();
    if (gasUrl) {
      return gasApi.getContractDetailAdmin(gasUrl, requireGasSessionToken(), contractId);
    }
    return mockStore.getContractDetailAdmin(contractId);
  },

  getIdCardImageAdmin(contractId: string): Promise<IdCardImagePayload> {
    const gasUrl = useGas();
    if (gasUrl) {
      return gasApi.getIdCardImageAdmin(gasUrl, requireGasSessionToken(), contractId);
    }
    return mockStore.getIdCardImageAdmin(contractId);
  },

  submitLandlordSignatureAdmin(params: {
    contractId: string;
    landlordName: string;
    signatureBase64: string;
  }): Promise<ContractRecord> {
    const gasUrl = useGas();
    if (gasUrl) {
      return gasApi.submitLandlordSignatureAdmin(gasUrl, requireGasSessionToken(), params);
    }
    return mockStore.submitLandlordSignatureAdmin(params);
  },

  returnContractForRevisionAdmin(params: {
    contractId: string;
    reason: string;
  }): Promise<ContractRecord> {
    const gasUrl = useGas();
    if (gasUrl) {
      return gasApi.returnContractForRevisionAdmin(gasUrl, requireGasSessionToken(), params);
    }
    return mockStore.returnContractForRevisionAdmin(params);
  },

  listRoomsAdmin(): Promise<RoomRecord[]> {
    const gasUrl = useGas();
    if (gasUrl) {
      return gasApi.listRoomsAdmin(gasUrl, requireGasSessionToken());
    }
    return mockStore.listRoomsAdmin();
  },

  upsertRoomAdmin(room: RoomRecord): Promise<RoomRecord> {
    const gasUrl = useGas();
    if (gasUrl) {
      return gasApi.upsertRoomAdmin(gasUrl, requireGasSessionToken(), room);
    }
    return mockStore.upsertRoomAdmin(room);
  },

  updateDormSettingsAdmin(settings: Partial<DormSettings>): Promise<DormSettings> {
    const gasUrl = useGas();
    if (gasUrl) {
      return gasApi.updateDormSettingsAdmin(gasUrl, requireGasSessionToken(), settings);
    }
    return mockStore.updateDormSettingsAdmin(settings);
  },

  listAuditLogsAdmin(): Promise<AuditLogRecord[]> {
    const gasUrl = useGas();
    if (gasUrl) {
      return gasApi.listAuditLogsAdmin(gasUrl, requireGasSessionToken());
    }
    return mockStore.listAuditLogsAdmin();
  },

  listPurgeLogsAdmin(): Promise<TestPurgeLogRecord[]> {
    const gasUrl = useGas();
    if (gasUrl) {
      return gasApi.listPurgeLogsAdmin(gasUrl, requireGasSessionToken());
    }
    return mockStore.listPurgeLogsAdmin();
  },

  purgeTestDataAdmin(params: {
    forceAllTestData: boolean;
    retentionDays?: number;
    reason: string;
  }): Promise<TestPurgeLogRecord> {
    const gasUrl = useGas();
    if (gasUrl) {
      return gasApi.purgeTestDataAdmin(gasUrl, requireGasSessionToken(), params);
    }
    return mockStore.purgeTestDataAdmin(params);
  },

  resetDemoData(): Promise<void> {
    return mockStore.resetDemoData();
  },
};
