export type ContractStatus = 'pending_tenant_sign' | 'pending_admin_sign' | 'completed' | 'purged';
export type RoomStatus = 'available' | 'occupied' | 'maintenance';

export interface DormSettings {
  dorm_name: string;
  dorm_address: string;
  landlord_name: string;
  landlord_title: string;
  landlord_phone: string;
  payment_due_day: number;
  default_water_rate: number;
  default_electric_rate: number;
  dorm_rules: string;
  updated_at: string;
}

export interface RoomRecord {
  room_number: string;
  floor: number;
  room_type: string;
  monthly_rent: number;
  security_deposit: number;
  advance_rent: number;
  water_rate: number;
  electric_rate: number;
  status: RoomStatus;
}

export interface ContractRecord {
  contract_id: string;
  contract_token: string;
  status: ContractStatus;
  is_test_data: boolean;
  pdpa_consent: boolean;
  pdpa_consent_at: string;
  line_user_id: string;
  prefix: string;
  full_name: string;
  national_id?: string;
  national_id_masked: string;
  phone: string;
  email: string;
  registered_address: string;
  emergency_name: string;
  emergency_phone: string;
  room_number: string;
  room_type?: string;
  floor?: number;
  monthly_rent: number;
  security_deposit: number;
  advance_rent: number;
  water_rate: number;
  electric_rate: number;
  lease_months: number;
  start_date: string;
  end_date: string;
  id_card_drive_file_id: string;
  has_id_card_image: boolean;
  tenant_signature_base64: string;
  tenant_signed_at: string;
  landlord_name: string;
  landlord_signature_base64: string;
  landlord_signed_at: string;
  pdf_drive_file_id: string;
  integrity_hash: string;
  revision_note?: string;
  created_at: string;
  updated_at: string;
}

export interface BotnoiCreateContractInput {
  pdpa_consent: boolean;
  line_user_id: string;
  prefix: string;
  full_name: string;
  national_id: string;
  phone: string;
  email: string;
  registered_address: string;
  emergency_name: string;
  emergency_phone: string;
  room_number: string;
  lease_months: number;
  start_date: string;
  id_card_image_url?: string;
  id_card_message_id?: string;
  id_card_base64?: string;
  is_test_data?: boolean;
}

export interface BotnoiCreateContractResult {
  Result: 'Added' | 'Error';
  ok: boolean;
  contract_id: string;
  contract_token: string;
  contract_url: string;
  room_number: string;
  monthly_rent: number;
  security_deposit: number;
  start_date: string;
  end_date: string;
  reply_text: string;
  error?: string;
}

export interface IdCardImagePayload {
  contract_id: string;
  mime_type: string;
  data_url: string;
  retrieved_at: string;
  retrieved_by: string;
}

export interface AuditLogRecord {
  log_id: string;
  timestamp: string;
  actor_role: 'tenant' | 'admin' | 'botnoi' | 'system';
  actor_id: string;
  action: string;
  contract_id: string;
  details: string;
}

export interface TestPurgeLogRecord {
  purge_id: string;
  purged_at: string;
  actor_id: string;
  contracts_deleted: number;
  drive_files_deleted: number;
  reason: string;
}

export type BackendMode = 'demo' | 'gas';

export interface BackendConnectionConfig {
  mode: BackendMode;
  gasUrl: string;
}
