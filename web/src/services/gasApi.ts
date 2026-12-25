import type {
  AuditLogRecord,
  BotnoiCreateContractInput,
  BotnoiCreateContractResult,
  ContractRecord,
  DormSettings,
  IdCardImagePayload,
  RoomRecord,
  TestPurgeLogRecord,
} from '../types/contract';

interface GasEnvelope<T> {
  ok?: boolean;
  data?: T;
  error?: string;
  message?: string;
  status?: number;
  Result?: 'Added' | 'Error';
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status = 500) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function normalizeGasUrl(gasUrl: string): string {
  const trimmed = gasUrl.trim();
  if (!trimmed) {
    throw new ApiError('กรุณาระบุ Google Apps Script Web App URL ก่อนเชื่อมต่อ', 400);
  }
  return trimmed;
}

/**
 * Calls Google Apps Script Web App via POST with text/plain Content-Type
 * and redirect: 'follow' to avoid CORS preflight OPTIONS requests.
 */
export async function gasPost<T>(
  gasUrl: string,
  action: string,
  payload?: unknown,
  sessionToken?: string | null,
): Promise<T> {
  const targetUrl = normalizeGasUrl(gasUrl);
  let response: Response;

  try {
    response = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      redirect: 'follow',
      body: JSON.stringify({
        action,
        sessionToken: sessionToken || undefined,
        payload: payload ?? {},
      }),
    });
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Network error';
    throw new ApiError(`ไม่สามารถเชื่อมต่อ Google Apps Script ได้: ${detail}`, 0);
  }

  let parsed: GasEnvelope<T> & Record<string, unknown>;
  try {
    parsed = (await response.json()) as GasEnvelope<T> & Record<string, unknown>;
  } catch {
    throw new ApiError(
      `เซิร์ฟเวอร์ตอบกลับไม่ใช่ JSON ที่ถูกต้อง (HTTP ${response.status}) กรุณาตรวจสอบสิทธิ์การ Deploy Web App เป็น "Anyone"`,
      response.status || 502,
    );
  }

  if (!response.ok || parsed.ok === false) {
    const msg = parsed.error || parsed.message || `GAS API error (${response.status})`;
    throw new ApiError(msg, parsed.status ?? (response.ok ? 400 : response.status));
  }

  // Some GAS actions return { ok: true, data: ... } while Botnoi endpoints return flat JSON.
  if ('data' in parsed && parsed.data !== undefined && parsed.Result === undefined) {
    return parsed.data;
  }

  return parsed as unknown as T;
}

export async function gasTestConnection(
  gasUrl: string,
): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await gasPost<{ service?: string; version?: string; timestamp?: string }>(
      gasUrl,
      'health',
      {},
    );
    const label = res?.service || 'DormContractGAS';
    const ver = res?.version ? ` v${res.version}` : '';
    return {
      ok: true,
      message: `เชื่อมต่อสำเร็จ (${label}${ver})`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อ GAS Web App URL ได้',
    };
  }
}

export const gasApi = {
  testConnection: gasTestConnection,

  listAvailableRooms(gasUrl: string): Promise<RoomRecord[]> {
    return gasPost<RoomRecord[]>(gasUrl, 'listAvailableRooms', {});
  },

  getDormSettingsPublic(gasUrl: string): Promise<DormSettings> {
    return gasPost<DormSettings>(gasUrl, 'getDormSettingsPublic', {});
  },

  createContractFromChatbot(
    gasUrl: string,
    input: BotnoiCreateContractInput,
  ): Promise<BotnoiCreateContractResult> {
    return gasPost<BotnoiCreateContractResult>(gasUrl, 'createContractFromChatbot', input);
  },

  getContractByToken(
    gasUrl: string,
    token: string,
  ): Promise<{ contract: ContractRecord; dorm: DormSettings }> {
    return gasPost<{ contract: ContractRecord; dorm: DormSettings }>(
      gasUrl,
      'getContractByToken',
      { token },
    );
  },

  submitTenantSignature(
    gasUrl: string,
    params: { token: string; signatureBase64: string; acceptedTerms: boolean },
  ): Promise<ContractRecord> {
    return gasPost<ContractRecord>(gasUrl, 'submitTenantSignature', params);
  },

  adminLogin(
    gasUrl: string,
    username: string,
    password: string,
  ): Promise<{ sessionToken: string; adminName: string; expiresAt: string }> {
    return gasPost<{ sessionToken: string; adminName: string; expiresAt: string }>(
      gasUrl,
      'adminLogin',
      { username, password },
    );
  },

  listContractsAdmin(gasUrl: string, sessionToken: string): Promise<ContractRecord[]> {
    return gasPost<ContractRecord[]>(gasUrl, 'listContractsAdmin', {}, sessionToken);
  },

  getContractDetailAdmin(
    gasUrl: string,
    sessionToken: string,
    contractId: string,
  ): Promise<{ contract: ContractRecord; dorm: DormSettings }> {
    return gasPost<{ contract: ContractRecord; dorm: DormSettings }>(
      gasUrl,
      'getContractDetailAdmin',
      { contractId },
      sessionToken,
    );
  },

  getIdCardImageAdmin(
    gasUrl: string,
    sessionToken: string,
    contractId: string,
  ): Promise<IdCardImagePayload> {
    return gasPost<IdCardImagePayload>(
      gasUrl,
      'getIdCardImageAdmin',
      { contractId },
      sessionToken,
    );
  },

  submitLandlordSignatureAdmin(
    gasUrl: string,
    sessionToken: string,
    params: { contractId: string; landlordName: string; signatureBase64: string },
  ): Promise<ContractRecord> {
    return gasPost<ContractRecord>(gasUrl, 'submitLandlordSignatureAdmin', params, sessionToken);
  },

  returnContractForRevisionAdmin(
    gasUrl: string,
    sessionToken: string,
    params: { contractId: string; reason: string },
  ): Promise<ContractRecord> {
    return gasPost<ContractRecord>(gasUrl, 'returnContractForRevisionAdmin', params, sessionToken);
  },

  listRoomsAdmin(gasUrl: string, sessionToken: string): Promise<RoomRecord[]> {
    return gasPost<RoomRecord[]>(gasUrl, 'listRoomsAdmin', {}, sessionToken);
  },

  upsertRoomAdmin(
    gasUrl: string,
    sessionToken: string,
    room: RoomRecord,
  ): Promise<RoomRecord> {
    return gasPost<RoomRecord>(gasUrl, 'upsertRoomAdmin', { room }, sessionToken);
  },

  updateDormSettingsAdmin(
    gasUrl: string,
    sessionToken: string,
    settings: Partial<DormSettings>,
  ): Promise<DormSettings> {
    return gasPost<DormSettings>(gasUrl, 'updateDormSettingsAdmin', { settings }, sessionToken);
  },

  listAuditLogsAdmin(gasUrl: string, sessionToken: string): Promise<AuditLogRecord[]> {
    return gasPost<AuditLogRecord[]>(gasUrl, 'listAuditLogsAdmin', {}, sessionToken);
  },

  listPurgeLogsAdmin(gasUrl: string, sessionToken: string): Promise<TestPurgeLogRecord[]> {
    return gasPost<TestPurgeLogRecord[]>(gasUrl, 'listPurgeLogsAdmin', {}, sessionToken);
  },

  purgeTestDataAdmin(
    gasUrl: string,
    sessionToken: string,
    params: { forceAllTestData: boolean; retentionDays?: number; reason: string },
  ): Promise<TestPurgeLogRecord> {
    return gasPost<TestPurgeLogRecord>(gasUrl, 'purgeTestDataAdmin', params, sessionToken);
  },
};
