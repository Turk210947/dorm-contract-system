import '@testing-library/jest-dom/vitest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { HashRouter, useNavigate } from 'react-router-dom';
import { apiClient } from '../services/apiClient';
import { AppLayout } from '../components/Layout/AppLayout';
import {
  computeContractIntegrityHash,
  formatNationalId,
  maskNationalId,
  validateThaiNationalId,
} from '../utils/pdpa';
import {
  calculateLeaseEndDate,
  daysUntilExpiry,
  formatThaiDate,
  sortContractsByExpiry,
} from '../utils/date';
import { validateEmail, validateIsoDate, validatePhone } from '../utils/validation';
import { SignaturePad } from '../components/SignaturePad/SignaturePad';
import { ContractDocument } from '../components/ContractDocument/ContractDocument';
import type { ContractRecord, DormSettings } from '../types/contract';

const SAMPLE_DORM: DormSettings = {
  dorm_name: 'หอพักบ้านพุทธรักษา เชียงใหม่',
  dorm_address: '99/1 ถนนสุเทพ ตำบลสุเทพ อำเภอเมืองเชียงใหม่ จังหวัดเชียงใหม่ 50200',
  landlord_name: 'สมชาย ใจมั่น',
  landlord_title: 'นาย',
  landlord_phone: '053123456',
  payment_due_day: 5,
  default_water_rate: 18,
  default_electric_rate: 7,
  dorm_rules: 'งดส่งเสียงดังหลัง 22.00 น.\nห้ามเลี้ยงสัตว์ภายในห้องพัก\nห้ามสูบบุหรี่ในอาคาร',
  updated_at: '2026-12-25T05:00:00Z',
};

function makeContract(overrides: Partial<ContractRecord> = {}): ContractRecord {
  return {
    contract_id: 'DC-2026-0001',
    contract_token: 'tok_demo_0001',
    status: 'pending_tenant_sign',
    is_test_data: true,
    pdpa_consent: true,
    pdpa_consent_at: '2026-12-25T05:00:00Z',
    line_user_id: 'U1234567890',
    prefix: 'นาย',
    full_name: 'ภานุวัฒน์ สุขสันต์',
    national_id: '1100800543219',
    national_id_masked: '1-XXXX-XXXXX-21-9',
    phone: '0894567890',
    email: 'phanuwat@example.com',
    registered_address: '128/45 ต.สุเทพ อ.เมืองเชียงใหม่ จ.เชียงใหม่ 50200',
    emergency_name: 'นางสมหญิง สุขสันต์',
    emergency_phone: '0819876543',
    room_number: '201',
    room_type: 'Standard Air',
    floor: 2,
    monthly_rent: 4500,
    security_deposit: 6000,
    advance_rent: 4500,
    water_rate: 18,
    electric_rate: 7,
    lease_months: 12,
    start_date: '2027-01-01',
    end_date: '2027-12-31',
    id_card_drive_file_id: 'drv_001',
    has_id_card_image: true,
    tenant_signature_base64: '',
    tenant_signed_at: '',
    landlord_name: 'นายสมชาย ใจมั่น',
    landlord_signature_base64: '',
    landlord_signed_at: '',
    pdf_drive_file_id: '',
    integrity_hash: '',
    created_at: '2026-12-25T07:30:00Z',
    updated_at: '2026-12-25T07:30:00Z',
    ...overrides,
  };
}

describe('pdpa utilities', () => {
  it('validates Thai National IDs with MOI mod-11 checksum', () => {
    // 1-1008-00543-21-9 -> valid mod-11 check digit 9
    expect(validateThaiNationalId('1100800543219')).toBe(true);
    expect(validateThaiNationalId('1-1008-00543-21-9')).toBe(true);
    // 1-1008-00543-21-0 -> wrong check digit
    expect(validateThaiNationalId('1100800543210')).toBe(false);
    // Too short / non-numeric / repeated digits
    expect(validateThaiNationalId('123456')).toBe(false);
    expect(validateThaiNationalId('1111111111111')).toBe(false);
    expect(validateThaiNationalId('110080054321A')).toBe(false);
  });

  it('masks and formats Thai National IDs properly', () => {
    expect(formatNationalId('1234567890123')).toBe('1-2345-67890-12-3');
    expect(maskNationalId('1234567890123')).toBe('1-XXXX-XXXXX-12-3');
    expect(maskNationalId('1-2345-67890-12-3')).toBe('1-XXXX-XXXXX-12-3');
    // Preserves already-masked strings
    expect(maskNationalId('1-XXXX-XXXXX-12-3')).toBe('1-XXXX-XXXXX-12-3');
  });

  it('computes deterministic uppercase SHA-256 integrity hash', async () => {
    const payload = {
      contract_id: 'DC-2026-0001',
      room_number: '201',
      monthly_rent: 4500,
      start_date: '2027-01-01',
      end_date: '2027-12-31',
      tenant_signed_at: '2026-12-25T07:30:00Z',
      landlord_signed_at: '2026-12-25T09:00:00Z',
      tenant_sig_prefix: 'data:image/png;base64,TENANT',
      landlord_sig_prefix: 'data:image/png;base64,LANDLORD',
    };

    const hashA = await computeContractIntegrityHash(payload);
    const hashB = await computeContractIntegrityHash({ ...payload });
    const hashModified = await computeContractIntegrityHash({
      ...payload,
      monthly_rent: 4600,
    });

    expect(hashA).toMatch(/^[0-9A-F]{64}$/);
    expect(hashA).toBe(hashB);
    expect(hashA).not.toBe(hashModified);
  });
});

describe('date utilities', () => {
  it('calculates lease end date accurately', () => {
    expect(calculateLeaseEndDate('2027-01-01', 12)).toBe('2027-12-31');
    expect(calculateLeaseEndDate('2027-01-01', 6)).toBe('2027-06-30');
    expect(calculateLeaseEndDate('2027-01-15', 6)).toBe('2027-07-14');
  });

  it('formats Thai Buddhist Era dates with and without time', () => {
    expect(formatThaiDate('2027-01-01')).toBe('1 มกราคม พ.ศ. 2570');
    // 2026-12-25T07:30:00Z === 2026-12-25 14:30 Asia/Bangkok
    expect(formatThaiDate('2026-12-25T07:30:00Z', true)).toBe('25 ธันวาคม พ.ศ. 2569 เวลา 14:30 น.');
  });

  it('calculates daysUntilExpiry relative to reference date', () => {
    expect(daysUntilExpiry('2027-01-24', '2027-01-01')).toBe(23);
    expect(daysUntilExpiry('2026-12-30', '2027-01-01')).toBe(-2);
  });

  it('sorts contracts ascending by end_date and pushes purged to the bottom', () => {
    const items = [
      makeContract({ contract_id: 'C-LATER', end_date: '2027-10-01', status: 'completed' }),
      makeContract({ contract_id: 'C-PURGED', end_date: '2026-01-01', status: 'purged' }),
      makeContract({ contract_id: 'C-SOON', end_date: '2027-01-15', status: 'completed' }),
      makeContract({ contract_id: 'C-MID', end_date: '2027-06-30', status: 'pending_admin_sign' }),
    ];

    const sorted = sortContractsByExpiry(items);
    expect(sorted.map((c) => c.contract_id)).toEqual([
      'C-SOON',
      'C-MID',
      'C-LATER',
      'C-PURGED',
    ]);
    // Original array must not be mutated
    expect(items[0].contract_id).toBe('C-LATER');
  });
});

describe('validation utilities', () => {
  it('validates Thai mobile and landline numbers', () => {
    expect(validatePhone('0891234567')).toBe(true);
    expect(validatePhone('06-1234-5678')).toBe(true);
    expect(validatePhone('0912345678')).toBe(true);
    expect(validatePhone('053123456')).toBe(true);
    expect(validatePhone('021234567')).toBe(true);
    expect(validatePhone('1234567890')).toBe(false);
    expect(validatePhone('08123')).toBe(false);
  });

  it('validates email or dash fallback', () => {
    expect(validateEmail('-')).toBe(true);
    expect(validateEmail('tenant@cmu.ac.th')).toBe(true);
    expect(validateEmail('invalid-email')).toBe(false);
    expect(validateEmail('')).toBe(false);
  });

  it('validates strict ISO YYYY-MM-DD dates', () => {
    expect(validateIsoDate('2027-01-01')).toBe(true);
    expect(validateIsoDate('2028-02-29')).toBe(true);
    expect(validateIsoDate('2027-02-30')).toBe(false);
    expect(validateIsoDate('01/01/2027')).toBe(false);
  });
});

describe('SignaturePad', () => {
  it('rejects empty canvas submission with Thai error message', () => {
    const onConfirm = vi.fn();
    render(<SignaturePad label="ลายมือชื่อผู้เช่า" onConfirm={onConfirm} />);

    fireEvent.click(screen.getByRole('button', { name: /ยืนยันลายมือชื่อ/i }));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(
      screen.getByText('กรุณาลงลายมือชื่อในกรอบให้ชัดเจนก่อนกดยืนยัน')
    ).toBeInTheDocument();
  });
});

describe('ContractDocument', () => {
  it('renders two A4 pages with required Thai legal clauses and Proposal 8.1.3 disclaimer', () => {
    const contract = makeContract({
      status: 'completed',
      tenant_signature_base64: 'data:image/png;base64,iVBORw0KGgo=',
      tenant_signed_at: '2026-12-25T07:30:00Z',
      landlord_signature_base64: 'data:image/png;base64,iVBORw0KGgo=',
      landlord_signed_at: '2026-12-25T09:00:00Z',
      integrity_hash: 'ABCDEF1234567890',
    });

    const { container } = render(
      <ContractDocument contract={contract} dorm={SAMPLE_DORM} showFullNationalId={false} />
    );

    const pages = container.querySelectorAll('.contract-a4-page');
    expect(pages).toHaveLength(2);

    expect(screen.getByText('หนังสือสัญญาเช่าที่พักอาศัย (หอพัก)')).toBeInTheDocument();
    expect(screen.getByText(/ข้อ 1\. ทรัพย์สินที่เช่าและวัตถุประสงค์การเช่า/)).toBeInTheDocument();
    expect(screen.getByText(/ข้อ 2\. ระยะเวลาการเช่า/)).toBeInTheDocument();
    expect(screen.getByText(/ข้อ 3\. อัตราค่าเช่า/)).toBeInTheDocument();
    expect(screen.getByText(/ข้อ 4\. การบำรุงรักษาและหน้าที่ของคู่สัญญา/)).toBeInTheDocument();
    expect(screen.getByText(/ข้อ 5\. ระเบียบข้อบังคับของหอพัก/)).toBeInTheDocument();
    expect(screen.getByText(/ข้อ 6\. การบอกเลิกสัญญาและการคืนเงินประกัน/)).toBeInTheDocument();
    expect(screen.getByText(/ข้อ 7\. การคุ้มครองข้อมูลส่วนบุคคล \(PDPA\)/)).toBeInTheDocument();
    expect(screen.getByText(/พ\.ร\.บ\. คุ้มครองข้อมูลส่วนบุคคล พ\.ศ\. 2562/)).toBeInTheDocument();
    expect(screen.getByText(/พ\.ร\.บ\. ว่าด้วยธุรกรรมทางอิเล็กทรอนิกส์ พ\.ศ\. 2544 มาตรา 9/)).toBeInTheDocument();

    // Masked ID when showFullNationalId is false
    expect(screen.getByText('1-XXXX-XXXXX-21-9')).toBeInTheDocument();

    // Verbatim Proposal 8.1.3 legal disclaimer
    expect(screen.getByTestId('legal-disclaimer')).toHaveTextContent(
      'หมายเหตุ: ระบบนี้ทำหน้าที่นำข้อมูลเข้าสู่เทมเพลตสัญญาเช่าที่พักอาศัยมาตรฐานเท่านั้น ไม่ได้เป็นการให้คำปรึกษาทางกฎหมาย เจ้าของหอพักหรือผู้ใช้งานควรให้ผู้เชี่ยวชาญตรวจสอบเนื้อหาสัญญาก่อนนำไปใช้จริง'
    );
    expect(screen.getByText('ABCDEF1234567890')).toBeInTheDocument();
  });

  it('shows full formatted National ID when showFullNationalId is true', () => {
    const contract = makeContract();
    render(<ContractDocument contract={contract} dorm={SAMPLE_DORM} showFullNationalId={true} />);
    expect(screen.getByText('1-1008-00543-21-9')).toBeInTheDocument();
  });
});

describe('apiClient ?gas= auto-configuration', () => {
  const SAMPLE_GAS_URL = 'https://script.google.com/macros/s/AKfycbTest123/exec';

  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState({}, '', '/');
  });

  it('auto-uses and persists ?gas= from window.location.search', () => {
    window.history.replaceState(
      {},
      '',
      `/?gas=${encodeURIComponent(SAMPLE_GAS_URL)}#/contract/tok_abc`,
    );

    const cfg = apiClient.getConnectionConfig();
    expect(cfg).toEqual({ mode: 'gas', gasUrl: SAMPLE_GAS_URL });

    const persisted = JSON.parse(
      window.localStorage.getItem('dorm_contract_backend_config_v1') || '{}',
    );
    expect(persisted).toEqual({ mode: 'gas', gasUrl: SAMPLE_GAS_URL });
  });

  it('auto-uses and persists ?gas= from hash query string (/#/contract/:token?gas=...)', () => {
    window.history.replaceState(
      {},
      '',
      `/#/contract/tok_xyz?gas=${encodeURIComponent(SAMPLE_GAS_URL)}`,
    );

    const cfg = apiClient.getConnectionConfig();
    expect(cfg).toEqual({ mode: 'gas', gasUrl: SAMPLE_GAS_URL });
  });

  it('ignores non-https ?gas= URLs and falls back to demo mode', () => {
    window.history.replaceState({}, '', '/?gas=http%3A%2F%2Finsecure.example.com%2Fexec');

    const cfg = apiClient.getConnectionConfig();
    expect(cfg).toEqual({ mode: 'demo', gasUrl: '' });
  });
});

describe('AppLayout connection mode badge reactivity', () => {
  const SAMPLE_GAS_URL = 'https://script.google.com/macros/s/AKfycbTest123/exec';

  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState({}, '', '/');
  });

  it('updates header badge immediately when apiClient.setConnectionConfig changes between demo and gas', () => {
    render(
      <HashRouter>
        <AppLayout>
          <div>content</div>
        </AppLayout>
      </HashRouter>,
    );

    expect(screen.getByText('Demo Mode')).toBeInTheDocument();

    act(() => {
      apiClient.setConnectionConfig({ mode: 'gas', gasUrl: SAMPLE_GAS_URL });
    });

    const liveBadge = screen.getByText('Live GAS');
    expect(liveBadge).toBeInTheDocument();
    expect(liveBadge).toHaveAttribute('title', expect.stringContaining(SAMPLE_GAS_URL));

    act(() => {
      apiClient.setConnectionConfig({ mode: 'demo', gasUrl: '' });
    });

    expect(screen.getByText('Demo Mode')).toBeInTheDocument();
  });

  it('switches header badge to Live GAS when navigating inside HashRouter to a route carrying ?gas=', () => {
    const NavTrigger: React.FC<{ to: string }> = ({ to }) => {
      const navigate = useNavigate();
      return (
        <button type="button" onClick={() => navigate(to)}>
          go
        </button>
      );
    };

    render(
      <HashRouter>
        <AppLayout>
          <NavTrigger to={`/contract/tok_xyz?gas=${encodeURIComponent(SAMPLE_GAS_URL)}`} />
        </AppLayout>
      </HashRouter>,
    );

    expect(screen.getByText('Demo Mode')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'go' }));

    expect(screen.getByText('Live GAS')).toBeInTheDocument();
  });
});
