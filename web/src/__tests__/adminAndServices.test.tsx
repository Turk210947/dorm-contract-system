import '@testing-library/jest-dom/vitest';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { apiClient } from '../services/apiClient';
import { gasPost } from '../services/gasApi';
import { IdCardViewer, resetIdCardRequestCache } from '../components/IdCardViewer/IdCardViewer';
import { AdminDashboardPage } from '../pages/AdminDashboardPage';
import { AdminLoginPage } from '../pages/AdminLoginPage';
import { sortContractsByExpiry } from '../utils/date';

const SAMPLE_SIG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

beforeEach(async () => {
  resetIdCardRequestCache();
  localStorage.clear();
  apiClient.setConnectionConfig({ mode: 'demo', gasUrl: '' });
  await apiClient.resetDemoData();
  await apiClient.adminLogout();
});

describe('Auth Guard & Admin Login (Salted SHA-256)', () => {
  it('rejects unauthenticated admin API calls with 401', async () => {
    await expect(apiClient.listContractsAdmin()).rejects.toMatchObject({ status: 401 });
    await expect(apiClient.getIdCardImageAdmin('CNT-2569-001')).rejects.toMatchObject({ status: 401 });
    await expect(
      apiClient.submitLandlordSignatureAdmin({
        contractId: 'CNT-2569-002',
        landlordName: 'ผู้ให้เช่า',
        signatureBase64: SAMPLE_SIG,
      }),
    ).rejects.toMatchObject({ status: 401 });
    await expect(
      apiClient.purgeTestDataAdmin({ forceAllTestData: true, reason: 'unauthorized test' }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it('rejects invalid admin credentials with 401 and accepts valid demo credentials', async () => {
    await expect(apiClient.adminLogin('admin', 'WrongPassword!')).rejects.toMatchObject({
      status: 401,
    });
    expect(apiClient.getAdminSession()).toBeNull();

    const session = await apiClient.adminLogin('admin', 'Admin@662110063');
    expect(session.sessionToken).toBeTruthy();
    expect(session.adminName).toContain('ผู้ดูแล');
    expect(apiClient.getAdminSession()?.sessionToken).toBe(session.sessionToken);
  });

  it('redirects unauthenticated visitors from /admin to /admin/login', async () => {
    render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route path="/admin" element={<AdminDashboardPage />} />
          <Route path="/admin/login" element={<AdminLoginPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('เข้าสู่ระบบผู้ดูแลหอพัก')).toBeInTheDocument();
  });
});

describe('PDPA Masking, Expiry Sorting & Contract Transitions', () => {
  it('strips raw national_id and returns only masked format in listContractsAdmin', async () => {
    await apiClient.adminLogin('admin', 'Admin@662110063');
    const contracts = await apiClient.listContractsAdmin();

    expect(contracts.length).toBe(4);
    for (const c of contracts) {
      expect(c.national_id).toBeUndefined();
      expect(c.national_id_masked).toMatch(/^\d-XXXX-XXXXX-\d{2}-\d$/);
    }
  });

  it('sorts contracts expiring soonest first and renders warning badge on dashboard', async () => {
    await apiClient.adminLogin('admin', 'Admin@662110063');
    const contracts = await apiClient.listContractsAdmin();
    const sorted = sortContractsByExpiry(contracts);

    // Seed contract CNT-2569-003 expires in ~24 days from today.
    expect(sorted[0].contract_id).toBe('CNT-2569-003');

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route path="/admin" element={<AdminDashboardPage />} />
          <Route path="/admin/login" element={<AdminLoginPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('CNT-2569-003')).toBeInTheDocument();
    });

    const bodyRows = screen.getAllByRole('row').slice(1); // Skip thead row
    expect(bodyRows[0]).toHaveTextContent('CNT-2569-003');
    expect(bodyRows[0]).toHaveTextContent(/ใกล้ครบกำหนด: เหลือ \d+ วัน/);
    expect(bodyRows[0]).toHaveTextContent('1-XXXX-XXXXX-91-0');
    expect(bodyRows[0]).not.toHaveTextContent('1100700357910');
  });

  it('enforces tenant-first signing order and computes SHA-256 integrity hash on counter-sign', async () => {
    await apiClient.adminLogin('admin', 'Admin@662110063');

    // Cannot landlord-sign before tenant signs (CNT-2569-001 is pending_tenant_sign).
    await expect(
      apiClient.submitLandlordSignatureAdmin({
        contractId: 'CNT-2569-001',
        landlordName: 'นางสาวพุทธรักษา ศิริวัฒน์',
        signatureBase64: SAMPLE_SIG,
      }),
    ).rejects.toMatchObject({ status: 409 });

    // Counter-signing pending_admin_sign (CNT-2569-002) succeeds and completes the contract.
    const completed = await apiClient.submitLandlordSignatureAdmin({
      contractId: 'CNT-2569-002',
      landlordName: 'นางสาวพุทธรักษา ศิริวัฒน์',
      signatureBase64: SAMPLE_SIG,
    });

    expect(completed.status).toBe('completed');
    expect(completed.landlord_signed_at).toBeTruthy();
    expect(completed.integrity_hash).toMatch(/^[A-F0-9]{64}$/);
    expect(completed.national_id).toBeUndefined();
  });

  it('supports returning a contract for revision with a reason', async () => {
    await apiClient.adminLogin('admin', 'Admin@662110063');
    const returned = await apiClient.returnContractForRevisionAdmin({
      contractId: 'CNT-2569-002',
      reason: 'กรุณาตรวจสอบที่อยู่ตามทะเบียนบ้านอีกครั้ง',
    });

    expect(returned.status).toBe('pending_tenant_sign');
    expect(returned.revision_note).toBe('กรุณาตรวจสอบที่อยู่ตามทะเบียนบ้านอีกครั้ง');
    expect(returned.tenant_signature_base64).toBe('');
  });
});

describe('IdCardViewer Audit Logging & PDPA Test Data Purge', () => {
  it('fetches private ID card image, displays watermark, and records VIEW_ID_CARD audit log', async () => {
    await apiClient.adminLogin('admin', 'Admin@662110063');

    render(
      <IdCardViewer
        contractId="CNT-2569-002"
        tenantName="นายธนพล สุขเจริญ"
        roomNumber="203"
        onClose={() => undefined}
      />,
    );

    const img = await screen.findByAltText('สำเนาบัตรประชาชนสำหรับสัญญา CNT-2569-002');
    expect(img).toBeInTheDocument();
    expect(screen.getByText(/ACTION: VIEW_ID_CARD/)).toBeInTheDocument();

    const logs = await apiClient.listAuditLogsAdmin();
    const viewLog = logs.find(
      (l) => l.action === 'VIEW_ID_CARD' && l.contract_id === 'CNT-2569-002',
    );
    expect(viewLog).toBeDefined();
  });

  it('calls getIdCardImageAdmin exactly once even when parent re-renders with new inline onViewed closures', async () => {
    await apiClient.adminLogin('admin', 'Admin@662110063');
    const spy = vi.spyOn(apiClient, 'getIdCardImageAdmin');

    const StatefulWrapper: React.FC = () => {
      const [viewEvents, setViewEvents] = React.useState(0);
      return (
        <div>
          <span data-testid="view-events">{viewEvents}</span>
          <IdCardViewer
            contractId="CNT-2569-002"
            tenantName="นายธนพล สุขเจริญ"
            roomNumber="203"
            onClose={() => undefined}
            onViewed={() => setViewEvents((n) => n + 1)}
          />
        </div>
      );
    };

    const { rerender } = render(<StatefulWrapper />);
    await screen.findByAltText('สำเนาบัตรประชาชนสำหรับสัญญา CNT-2569-002');
    await waitFor(() => {
      expect(screen.getByTestId('view-events')).toHaveTextContent('1');
    });

    // Force an additional parent re-render to mimic audit log state refresh
    rerender(<StatefulWrapper />);
    await new Promise((r) => setTimeout(r, 50));

    expect(spy).toHaveBeenCalledTimes(1);
    const logs = await apiClient.listAuditLogsAdmin();
    const viewLogs = logs.filter(
      (l) => l.action === 'VIEW_ID_CARD' && l.contract_id === 'CNT-2569-002',
    );
    expect(viewLogs).toHaveLength(1);
  });

  it('purges only is_test_data contracts and logs proof in TestPurgeLog', async () => {
    await apiClient.adminLogin('admin', 'Admin@662110063');

    const purgeResult = await apiClient.purgeTestDataAdmin({
      forceAllTestData: true,
      reason: 'Unit test PDPA purge verification',
    });

    expect(purgeResult.contracts_deleted).toBe(3);
    expect(purgeResult.drive_files_deleted).toBeGreaterThanOrEqual(3);
    expect(purgeResult.reason).toBe('Unit test PDPA purge verification');

    const remaining = await apiClient.listContractsAdmin();
    expect(remaining.length).toBe(1);
    expect(remaining[0].contract_id).toBe('CNT-2569-003');
    expect(remaining[0].is_test_data).toBe(false);

    // Purged contract's ID card image is deleted too.
    await expect(apiClient.getIdCardImageAdmin('CNT-2569-001')).rejects.toMatchObject({ status: 404 });

    const purgeLogs = await apiClient.listPurgeLogsAdmin();
    expect(purgeLogs[0].purge_id).toBe(purgeResult.purge_id);
  });
});

describe('GAS API Client CORS-Safe Transport', () => {
  it('uses POST with text/plain Content-Type and redirect follow', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: true, data: { service: 'DormContractGAS' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const data = await gasPost<{ service: string }>(
      'https://script.google.com/macros/s/demo/exec',
      'health',
      { check: 1 },
      'tok-123',
    );

    expect(data.service).toBe('DormContractGAS');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('https://script.google.com/macros/s/demo/exec');
    expect(init?.method).toBe('POST');
    expect(init?.redirect).toBe('follow');
    expect((init?.headers as Record<string, string>)['Content-Type']).toBe(
      'text/plain;charset=utf-8',
    );
    expect(JSON.parse(String(init?.body))).toEqual({
      action: 'health',
      sessionToken: 'tok-123',
      payload: { check: 1 },
    });
  });
});
