import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Download,
  FileSignature,
  FileText,
  Home,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Server,
  Settings,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AuditLogRecord,
  BackendMode,
  ContractRecord,
  ContractStatus,
  DormSettings,
  RoomRecord,
  RoomStatus,
  TestPurgeLogRecord,
} from '../types/contract';
import { apiClient } from '../services/apiClient';
import { StatusBadge, RoomStatusBadge } from '../components/StatusBadge/StatusBadge';
import { IdCardViewer } from '../components/IdCardViewer/IdCardViewer';
import { ContractDocument } from '../components/ContractDocument/ContractDocument';
import { SignaturePad } from '../components/SignaturePad/SignaturePad';
import { daysUntilExpiry, formatThaiDate, sortContractsByExpiry } from '../utils/date';
import { exportContractToPdf } from '../utils/pdfGenerator';
import './AdminDashboardPage.css';

type DashboardTab = 'contracts' | 'rooms' | 'settings' | 'pdpa' | 'gas';
type SortKey = 'expiring_soonest' | 'newest' | 'room';

const EMPTY_ROOM: RoomRecord = {
  room_number: '',
  floor: 1,
  room_type: 'Standard แอร์',
  monthly_rent: 3900,
  security_deposit: 3900,
  advance_rent: 3900,
  water_rate: 18,
  electric_rate: 7,
  status: 'available',
};

export const AdminDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const session = apiClient.getAdminSession();

  const [activeTab, setActiveTab] = useState<DashboardTab>('contracts');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [contracts, setContracts] = useState<ContractRecord[]>([]);
  const [rooms, setRooms] = useState<RoomRecord[]>([]);
  const [dormSettings, setDormSettings] = useState<DormSettings | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<DormSettings | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [purgeLogs, setPurgeLogs] = useState<TestPurgeLogRecord[]>([]);

  // Filters & sorting
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ContractStatus>('all');
  const [sortKey, setSortKey] = useState<SortKey>('expiring_soonest');

  // Modals
  const [idViewerTarget, setIdViewerTarget] = useState<ContractRecord | null>(null);
  const [previewTarget, setPreviewTarget] = useState<{ contract: ContractRecord; dorm: DormSettings } | null>(null);
  const [signTarget, setSignTarget] = useState<ContractRecord | null>(null);
  const [landlordSignerName, setLandlordSignerName] = useState('');
  const [signingBusy, setSigningBusy] = useState(false);

  const [revisionTarget, setRevisionTarget] = useState<ContractRecord | null>(null);
  const [revisionReason, setRevisionReason] = useState('');
  const [revisionBusy, setRevisionBusy] = useState(false);

  const [pdfBusy, setPdfBusy] = useState(false);
  const contractPdfRef = useRef<HTMLDivElement>(null);

  // Room form
  const [roomDraft, setRoomDraft] = useState<RoomRecord>(EMPTY_ROOM);
  const [roomBusy, setRoomBusy] = useState(false);

  // Dorm settings busy
  const [settingsBusy, setSettingsBusy] = useState(false);

  // PDPA Purge form
  const [forceAllTestData, setForceAllTestData] = useState(false);
  const [retentionDays, setRetentionDays] = useState(30);
  const [purgeReason, setPurgeReason] = useState('ล้างข้อมูลทดสอบครบกำหนด 30 วันตามนโยบาย PDPA');
  const [confirmPurgeArmed, setConfirmPurgeArmed] = useState(false);
  const [purgeBusy, setPurgeBusy] = useState(false);

  // GAS Config
  const initialConfig = apiClient.getConnectionConfig();
  const [gasMode, setGasMode] = useState<BackendMode>(initialConfig.mode);
  const [gasUrlInput, setGasUrlInput] = useState(initialConfig.gasUrl);
  const [gasTestResult, setGasTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [gasTesting, setGasTesting] = useState(false);

  const flashMessage = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
  }, []);

  const loadAllData = useCallback(async () => {
    setLoading(true);
    try {
      const [cList, rList, dorm, logs, purges] = await Promise.all([
        apiClient.listContractsAdmin(),
        apiClient.listRoomsAdmin(),
        apiClient.getDormSettingsPublic(),
        apiClient.listAuditLogsAdmin(),
        apiClient.listPurgeLogsAdmin(),
      ]);
      setContracts(cList);
      setRooms(rList);
      setDormSettings(dorm);
      setSettingsDraft(dorm);
      setLandlordSignerName((prev) => prev || dorm.landlord_name);
      setAuditLogs(logs);
      setPurgeLogs(purges);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        await apiClient.adminLogout();
        navigate('/admin/login', { replace: true });
        return;
      }
      flashMessage('error', err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลได้');
    } finally {
      setLoading(false);
    }
  }, [flashMessage, navigate]);

  const refreshAuditLogsOnly = useCallback(async () => {
    try {
      const logs = await apiClient.listAuditLogsAdmin();
      setAuditLogs(logs);
    } catch {
      // Non-critical silent refresh
    }
  }, []);

  const handleIdCardViewed = useCallback(() => {
    void refreshAuditLogsOnly();
  }, [refreshAuditLogsOnly]);

  useEffect(() => {
    if (session) {
      void loadAllData();
    }
  }, [Boolean(session), loadAllData]);

  const kpis = useMemo(() => {
    const total = contracts.length;
    const pendingTenant = contracts.filter((c) => c.status === 'pending_tenant_sign').length;
    const pendingAdmin = contracts.filter((c) => c.status === 'pending_admin_sign').length;
    const completed = contracts.filter((c) => c.status === 'completed').length;
    const expiringSoon = contracts.filter((c) => {
      if (c.status === 'purged' || !c.end_date) return false;
      const days = daysUntilExpiry(c.end_date);
      return days >= 0 && days <= 30;
    }).length;
    return { total, pendingTenant, pendingAdmin, completed, expiringSoon };
  }, [contracts]);

  const filteredContracts = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const list = contracts.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!term) return true;
      return (
        c.contract_id.toLowerCase().includes(term) ||
        c.full_name.toLowerCase().includes(term) ||
        c.room_number.toLowerCase().includes(term) ||
        c.national_id_masked.toLowerCase().includes(term)
      );
    });

    if (sortKey === 'expiring_soonest') {
      return sortContractsByExpiry(list);
    }
    if (sortKey === 'room') {
      return [...list].sort((a, b) => a.room_number.localeCompare(b.room_number, 'th'));
    }
    return [...list].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }, [contracts, searchTerm, statusFilter, sortKey]);

  if (!session) {
    return <Navigate to="/admin/login" replace />;
  }

  const handleLogout = async () => {
    await apiClient.adminLogout();
    navigate('/admin/login', { replace: true });
  };

  const handleOpenPreview = async (contract: ContractRecord) => {
    try {
      const detail = await apiClient.getContractDetailAdmin(contract.contract_id);
      setPreviewTarget(detail);
    } catch (err) {
      flashMessage('error', err instanceof Error ? err.message : 'ไม่สามารถเปิดเอกสารสัญญาได้');
    }
  };

  const handleDownloadPdf = async () => {
    if (!previewTarget || !contractPdfRef.current) return;
    setPdfBusy(true);
    try {
      const fileName = `สัญญาเช่าหอพัก_${previewTarget.contract.contract_id}_ห้อง${previewTarget.contract.room_number}.pdf`;
      await exportContractToPdf(contractPdfRef.current, fileName);
      flashMessage('success', `ส่งออกไฟล์ PDF สำเร็จ: ${fileName}`);
    } catch (err) {
      flashMessage('error', err instanceof Error ? err.message : 'ส่งออกไฟล์ PDF ไม่สำเร็จ');
    } finally {
      setPdfBusy(false);
    }
  };

  const handleConfirmLandlordSign = async (signatureBase64: string) => {
    if (!signTarget) return;
    setSigningBusy(true);
    try {
      const updated = await apiClient.submitLandlordSignatureAdmin({
        contractId: signTarget.contract_id,
        landlordName: landlordSignerName.trim() || dormSettings?.landlord_name || 'ผู้ให้เช่า',
        signatureBase64,
      });
      setSignTarget(null);
      flashMessage(
        'success',
        `ลงนามผู้ให้เช่าสำเร็จ สัญญา ${updated.contract_id} เสร็จสมบูรณ์ (Integrity Hash: ${updated.integrity_hash.slice(0, 12)}…)`,
      );
      await loadAllData();
    } catch (err) {
      flashMessage('error', err instanceof Error ? err.message : 'ไม่สามารถลงนามผู้ให้เช่าได้');
    } finally {
      setSigningBusy(false);
    }
  };

  const handleSubmitRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revisionTarget) return;
    if (!revisionReason.trim()) {
      flashMessage('error', 'กรุณาระบุเหตุผลในการส่งกลับแก้ไข');
      return;
    }
    setRevisionBusy(true);
    try {
      await apiClient.returnContractForRevisionAdmin({
        contractId: revisionTarget.contract_id,
        reason: revisionReason.trim(),
      });
      setRevisionTarget(null);
      setRevisionReason('');
      flashMessage('success', `ส่งสัญญา ${revisionTarget.contract_id} กลับให้ผู้เช่าตรวจสอบแก้ไขเรียบร้อย`);
      await loadAllData();
    } catch (err) {
      flashMessage('error', err instanceof Error ? err.message : 'ส่งกลับแก้ไขไม่สำเร็จ');
    } finally {
      setRevisionBusy(false);
    }
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setRoomBusy(true);
    try {
      const saved = await apiClient.upsertRoomAdmin(roomDraft);
      setRoomDraft(EMPTY_ROOM);
      flashMessage('success', `บันทึกข้อมูลห้องพัก ${saved.room_number} เรียบร้อยแล้ว`);
      await loadAllData();
    } catch (err) {
      flashMessage('error', err instanceof Error ? err.message : 'บันทึกข้อมูลห้องพักไม่สำเร็จ');
    } finally {
      setRoomBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settingsDraft) return;
    setSettingsBusy(true);
    try {
      const updated = await apiClient.updateDormSettingsAdmin(settingsDraft);
      setDormSettings(updated);
      setSettingsDraft(updated);
      flashMessage('success', 'บันทึกการตั้งค่าข้อมูลหอพักเรียบร้อยแล้ว');
      await loadAllData();
    } catch (err) {
      flashMessage('error', err instanceof Error ? err.message : 'บันทึกการตั้งค่าไม่สำเร็จ');
    } finally {
      setSettingsBusy(false);
    }
  };

  const handleExecutePurge = async () => {
    if (!confirmPurgeArmed) {
      setConfirmPurgeArmed(true);
      return;
    }
    setPurgeBusy(true);
    try {
      const res = await apiClient.purgeTestDataAdmin({
        forceAllTestData,
        retentionDays,
        reason: purgeReason.trim() || 'ลบข้อมูลทดสอบตามนโยบาย PDPA',
      });
      setConfirmPurgeArmed(false);
      flashMessage(
        'success',
        `ดำเนินการ Purge สำเร็จ (${res.purge_id}): ลบ ${res.contracts_deleted} สัญญา และไฟล์แนบ ${res.drive_files_deleted} ไฟล์`,
      );
      await loadAllData();
    } catch (err) {
      flashMessage('error', err instanceof Error ? err.message : 'ลบข้อมูลทดสอบไม่สำเร็จ');
    } finally {
      setPurgeBusy(false);
    }
  };

  const handleTestGas = async () => {
    setGasTesting(true);
    setGasTestResult(null);
    const result = await apiClient.testGasConnection(gasUrlInput);
    setGasTestResult(result);
    setGasTesting(false);
  };

  const handleSaveGasConfig = () => {
    if (gasMode === 'gas' && !gasUrlInput.trim()) {
      setGasTestResult({ ok: false, message: 'กรุณาระบุ Google Apps Script Web App URL ก่อนเปิดโหมด Live GAS' });
      return;
    }
    apiClient.setConnectionConfig({ mode: gasMode, gasUrl: gasUrlInput.trim() });
    flashMessage(
      'success',
      `บันทึกการเชื่อมต่อเป็นโหมด ${gasMode === 'gas' ? 'Live GAS' : 'Demo Mode'} แล้ว กรุณาเข้าสู่ระบบใหม่อีกครั้ง`,
    );
    navigate('/admin/login', { replace: true });
  };

  const handleResetDemo = async () => {
    await apiClient.resetDemoData();
    flashMessage('success', 'รีเซ็ตข้อมูลจำลองกลับเป็นค่าเริ่มต้น (8 ห้องพัก, 4 สัญญาตัวอย่าง) เรียบร้อยแล้ว');
    await loadAllData();
  };

  return (
    <div className="admin-page page-container">
      <div className="admin-header">
        <div>
          <h1 className="admin-header__title">แดชบอร์ดผู้ดูแลหอพัก</h1>
          <p className="admin-header__sub">
            {dormSettings?.dorm_name || 'หอพักบ้านพุทธรักษา เชียงใหม่'} • ผู้ใช้งาน: <strong>{session.adminName}</strong>
          </p>
        </div>
        <div className="admin-header__actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => void loadAllData()}
            disabled={loading}
          >
            <RefreshCw size={15} />
            รีเฟรช
          </button>
          <button type="button" className="btn btn-danger-outline btn-sm" onClick={handleLogout}>
            <LogOut size={15} />
            ออกจากระบบ
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`alert-banner ${feedback.type === 'success' ? 'alert-success' : 'alert-error'} admin-feedback`}
          role="status"
        >
          {feedback.type === 'success' ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
          <span style={{ flex: 1 }}>{feedback.text}</span>
          <button
            type="button"
            className="admin-feedback__close"
            onClick={() => setFeedback(null)}
            aria-label="ปิดการแจ้งเตือน"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* KPI Summary */}
      <section className="kpi-grid" aria-label="สรุปตัวเลขสัญญาเช่า">
        <div className="surface-card kpi-card">
          <span className="kpi-card__label">สัญญาทั้งหมด</span>
          <strong className="kpi-card__value">{kpis.total}</strong>
          <span className="kpi-card__meta">ฉบับในระบบ</span>
        </div>
        <div className="surface-card kpi-card">
          <span className="kpi-card__label">รอผู้เช่าลงนาม</span>
          <strong className="kpi-card__value kpi-value--amber">{kpis.pendingTenant}</strong>
          <span className="kpi-card__meta">ส่งลิงก์ผ่าน LINE แล้ว</span>
        </div>
        <div className="surface-card kpi-card">
          <span className="kpi-card__label">รอผู้ให้เช่าลงนาม</span>
          <strong className="kpi-card__value">{kpis.pendingAdmin}</strong>
          <span className="kpi-card__meta">พร้อมตรวจสอบ &amp; ลงนาม</span>
        </div>
        <div className="surface-card kpi-card">
          <span className="kpi-card__label">เสร็จสมบูรณ์</span>
          <strong className="kpi-card__value kpi-value--emerald">{kpis.completed}</strong>
          <span className="kpi-card__meta">มี SHA-256 Hash</span>
        </div>
        <div className="surface-card kpi-card kpi-card--highlight">
          <span className="kpi-card__label">ใกล้ครบกำหนดใน 30 วัน</span>
          <strong className="kpi-card__value kpi-value--rose">{kpis.expiringSoon}</strong>
          <span className="kpi-card__meta">ควรติดต่อต่อสัญญา</span>
        </div>
      </section>

      {/* Tab Bar */}
      <div className="admin-tabs" role="tablist" aria-label="เมนูการจัดการหอพัก">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'contracts'}
          className={`admin-tab ${activeTab === 'contracts' ? 'admin-tab--active' : ''}`}
          onClick={() => setActiveTab('contracts')}
        >
          <FileText size={16} />
          สัญญาเช่า ({contracts.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'rooms'}
          className={`admin-tab ${activeTab === 'rooms' ? 'admin-tab--active' : ''}`}
          onClick={() => setActiveTab('rooms')}
        >
          <Home size={16} />
          ห้องพัก ({rooms.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'settings'}
          className={`admin-tab ${activeTab === 'settings' ? 'admin-tab--active' : ''}`}
          onClick={() => setActiveTab('settings')}
        >
          <Settings size={16} />
          ตั้งค่าหอพัก
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'pdpa'}
          className={`admin-tab ${activeTab === 'pdpa' ? 'admin-tab--active' : ''}`}
          onClick={() => setActiveTab('pdpa')}
        >
          <ShieldAlert size={16} />
          PDPA &amp; ลบข้อมูลทดสอบ
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'gas'}
          className={`admin-tab ${activeTab === 'gas' ? 'admin-tab--active' : ''}`}
          onClick={() => setActiveTab('gas')}
        >
          <Server size={16} />
          การเชื่อมต่อ GAS
        </button>
      </div>

      {/* Tab Panels */}
      {activeTab === 'contracts' && (
        <section className="surface-card tab-panel">
          <div className="contracts-toolbar">
            <div className="search-box">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                className="form-input search-box__input"
                placeholder="ค้นหาเลขที่สัญญา, ชื่อผู้เช่า, เลขห้อง..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                aria-label="ค้นหาสัญญาเช่า"
              />
            </div>

            <div className="toolbar-controls">
              <select
                className="form-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | ContractStatus)}
                aria-label="กรองตามสถานะสัญญา"
              >
                <option value="all">ทุกสถานะ</option>
                <option value="pending_tenant_sign">รอผู้เช่าลงนาม</option>
                <option value="pending_admin_sign">รอผู้ให้เช่าลงนาม</option>
                <option value="completed">เสร็จสมบูรณ์</option>
                <option value="purged">ลบตาม PDPA แล้ว</option>
              </select>

              <select
                className="form-select"
                value={sortKey}
                onChange={(e) => setSortKey(e.target.value as SortKey)}
                aria-label="เรียงลำดับสัญญา"
              >
                <option value="expiring_soonest">เรียง: ใกล้ครบกำหนดก่อน</option>
                <option value="newest">เรียง: สร้างล่าสุดก่อน</option>
                <option value="room">เรียง: เลขห้อง</option>
              </select>
            </div>
          </div>

          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>เลขที่สัญญา</th>
                  <th>ห้อง / ผู้เช่า</th>
                  <th>เลขบัตร ปชช. (PDPA)</th>
                  <th>วันครบกำหนดสัญญา</th>
                  <th>สถานะ</th>
                  <th>การดำเนินการ</th>
                </tr>
              </thead>
              <tbody>
                {filteredContracts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="table-empty">
                      {loading ? 'กำลังโหลดรายการสัญญา...' : 'ไม่พบรายการสัญญาที่ตรงกับเงื่อนไข'}
                    </td>
                  </tr>
                ) : (
                  filteredContracts.map((c) => {
                    const daysLeft = c.end_date ? daysUntilExpiry(c.end_date) : null;
                    const isExpiringSoon = c.status !== 'purged' && daysLeft !== null && daysLeft <= 30;

                    return (
                      <tr key={c.contract_id}>
                        <td>
                          <div className="mono cell-strong">{c.contract_id}</div>
                          {c.is_test_data && <span className="test-tag">ข้อมูลทดสอบ</span>}
                        </td>
                        <td>
                          <div className="cell-strong">
                            ห้อง {c.room_number} • {c.prefix}
                            {c.full_name}
                          </div>
                          <div className="cell-sub">
                            ค่าเช่า {c.monthly_rent.toLocaleString('th-TH')} บาท/เดือน • {c.lease_months} เดือน
                          </div>
                        </td>
                        <td>
                          <span className="mono masked-id-pill">{c.national_id_masked}</span>
                        </td>
                        <td>
                          <div>{c.end_date ? formatThaiDate(c.end_date) : '-'}</div>
                          {isExpiringSoon && daysLeft !== null && (
                            <span
                              className={`expiry-badge ${daysLeft < 0 ? 'expiry-badge--overdue' : ''}`}
                            >
                              {daysLeft < 0
                                ? `เกินกำหนด ${Math.abs(daysLeft)} วัน`
                                : `ใกล้ครบกำหนด: เหลือ ${daysLeft} วัน`}
                            </span>
                          )}
                        </td>
                        <td>
                          <StatusBadge status={c.status} />
                        </td>
                        <td>
                          <div className="row-actions">
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => void handleOpenPreview(c)}
                            >
                              <FileText size={14} />
                              ดูสัญญา
                            </button>
                            {c.has_id_card_image && c.status !== 'purged' && (
                              <button
                                type="button"
                                className="btn btn-soft btn-sm"
                                onClick={() => setIdViewerTarget(c)}
                              >
                                <CreditCard size={14} />
                                ดูบัตร
                              </button>
                            )}
                            {c.status === 'pending_admin_sign' && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => {
                                  setSignTarget(c);
                                  setLandlordSignerName(c.landlord_name || dormSettings?.landlord_name || '');
                                }}
                              >
                                <FileSignature size={14} />
                                ลงนาม
                              </button>
                            )}
                            {(c.status === 'pending_admin_sign' || c.status === 'pending_tenant_sign') && (
                              <button
                                type="button"
                                className="btn btn-danger-outline btn-sm"
                                onClick={() => {
                                  setRevisionTarget(c);
                                  setRevisionReason('');
                                }}
                              >
                                <RotateCcw size={14} />
                                ส่งกลับแก้
                              </button>
                            )}
                            {c.status === 'completed' && (
                              <button
                                type="button"
                                className="btn btn-soft btn-sm"
                                onClick={() => void handleOpenPreview(c)}
                              >
                                <Download size={14} />
                                PDF
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {activeTab === 'rooms' && (
        <div className="rooms-layout">
          <section className="surface-card tab-panel">
            <h2 className="panel-title">รายการห้องพักทั้งหมด ({rooms.length} ห้อง)</h2>
            <p className="panel-desc">
              แชทบอทและ GAS จะดึงเฉพาะอัตราค่าเช่าและเงินประกันจากตารางนี้เท่านั้น เพื่อป้องกันการแก้ไขตัวเลขจากฝั่งผู้ใช้
            </p>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ห้อง</th>
                    <th>ชั้น / ประเภท</th>
                    <th>ค่าเช่า/เดือน</th>
                    <th>เงินประกัน</th>
                    <th>ค่าน้ำ / ค่าไฟ</th>
                    <th>สถานะ</th>
                    <th>แก้ไข</th>
                  </tr>
                </thead>
                <tbody>
                  {rooms.map((r) => (
                    <tr key={r.room_number}>
                      <td className="mono cell-strong">{r.room_number}</td>
                      <td>
                        <div>ชั้น {r.floor}</div>
                        <div className="cell-sub">{r.room_type}</div>
                      </td>
                      <td>{r.monthly_rent.toLocaleString('th-TH')} ฿</td>
                      <td>{r.security_deposit.toLocaleString('th-TH')} ฿</td>
                      <td>
                        <div className="cell-sub">
                          น้ำ {r.water_rate} / ไฟ {r.electric_rate} บ.
                        </div>
                      </td>
                      <td>
                        <RoomStatusBadge status={r.status} />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setRoomDraft({ ...r })}
                        >
                          แก้ไข
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="surface-card tab-panel">
            <h2 className="panel-title">
              <Plus size={18} /> เพิ่ม / แก้ไขข้อมูลห้องพัก
            </h2>
            <form className="form-grid" onSubmit={handleSaveRoom}>
              <div className="form-field">
                <label className="form-label" htmlFor="rm-number">เลขห้องพัก</label>
                <input
                  id="rm-number"
                  className="form-input"
                  value={roomDraft.room_number}
                  onChange={(e) => setRoomDraft({ ...roomDraft, room_number: e.target.value })}
                  placeholder="เช่น 304"
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="rm-floor">ชั้น</label>
                <input
                  id="rm-floor"
                  type="number"
                  min={1}
                  className="form-input"
                  value={roomDraft.floor}
                  onChange={(e) => setRoomDraft({ ...roomDraft, floor: Number(e.target.value) })}
                  required
                />
              </div>
              <div className="form-field form-field--span2">
                <label className="form-label" htmlFor="rm-type">ประเภทห้อง</label>
                <input
                  id="rm-type"
                  className="form-input"
                  value={roomDraft.room_type}
                  onChange={(e) => setRoomDraft({ ...roomDraft, room_type: e.target.value })}
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="rm-rent">ค่าเช่า/เดือน (บาท)</label>
                <input
                  id="rm-rent"
                  type="number"
                  min={0}
                  className="form-input"
                  value={roomDraft.monthly_rent}
                  onChange={(e) =>
                    setRoomDraft({ ...roomDraft, monthly_rent: Number(e.target.value) })
                  }
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="rm-dep">เงินประกัน (บาท)</label>
                <input
                  id="rm-dep"
                  type="number"
                  min={0}
                  className="form-input"
                  value={roomDraft.security_deposit}
                  onChange={(e) =>
                    setRoomDraft({ ...roomDraft, security_deposit: Number(e.target.value) })
                  }
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="rm-adv">ค่าเช่าล่วงหน้า (บาท)</label>
                <input
                  id="rm-adv"
                  type="number"
                  min={0}
                  className="form-input"
                  value={roomDraft.advance_rent}
                  onChange={(e) =>
                    setRoomDraft({ ...roomDraft, advance_rent: Number(e.target.value) })
                  }
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="rm-status">สถานะห้อง</label>
                <select
                  id="rm-status"
                  className="form-select"
                  value={roomDraft.status}
                  onChange={(e) =>
                    setRoomDraft({ ...roomDraft, status: e.target.value as RoomStatus })
                  }
                >
                  <option value="available">ว่างพร้อมเข้าอยู่</option>
                  <option value="occupied">มีผู้เช่าแล้ว</option>
                  <option value="maintenance">ปิดซ่อมบำรุง</option>
                </select>
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="rm-water">ค่าน้ำ (บาท/หน่วย)</label>
                <input
                  id="rm-water"
                  type="number"
                  min={0}
                  className="form-input"
                  value={roomDraft.water_rate}
                  onChange={(e) =>
                    setRoomDraft({ ...roomDraft, water_rate: Number(e.target.value) })
                  }
                  required
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="rm-elec">ค่าไฟ (บาท/หน่วย)</label>
                <input
                  id="rm-elec"
                  type="number"
                  min={0}
                  className="form-input"
                  value={roomDraft.electric_rate}
                  onChange={(e) =>
                    setRoomDraft({ ...roomDraft, electric_rate: Number(e.target.value) })
                  }
                  required
                />
              </div>
              <div className="form-actions form-field--span2">
                <button type="submit" className="btn btn-primary" disabled={roomBusy}>
                  <Save size={16} />
                  {roomBusy ? 'กำลังบันทึก...' : 'บันทึกห้องพัก'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setRoomDraft(EMPTY_ROOM)}
                >
                  ล้างฟอร์ม
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {activeTab === 'settings' && settingsDraft && (
        <section className="surface-card tab-panel">
          <h2 className="panel-title">ตั้งค่าข้อมูลหอพักและระเบียบข้อบังคับ</h2>
          <p className="panel-desc">
            ข้อมูลส่วนนี้จะนำไปแสดงอัตโนมัติในหัวเอกสารสัญญาเช่า ข้อ 5 ระเบียบหอพัก และช่องลงนามฝ่ายผู้ให้เช่า
          </p>
          <form className="form-grid" onSubmit={handleSaveSettings}>
            <div className="form-field">
              <label className="form-label" htmlFor="ds-name">ชื่อหอพัก</label>
              <input
                id="ds-name"
                className="form-input"
                value={settingsDraft.dorm_name}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, dorm_name: e.target.value })}
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="ds-phone">เบอร์โทรศัพท์ติดต่อ</label>
              <input
                id="ds-phone"
                className="form-input"
                value={settingsDraft.landlord_phone}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, landlord_phone: e.target.value })
                }
                required
              />
            </div>
            <div className="form-field form-field--span2">
              <label className="form-label" htmlFor="ds-addr">ที่อยู่หอพัก</label>
              <input
                id="ds-addr"
                className="form-input"
                value={settingsDraft.dorm_address}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, dorm_address: e.target.value })
                }
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="ds-landlord">ชื่อ-นามสกุลผู้ให้เช่า</label>
              <input
                id="ds-landlord"
                className="form-input"
                value={settingsDraft.landlord_name}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, landlord_name: e.target.value })
                }
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="ds-title">ตำแหน่งผู้ลงนาม</label>
              <input
                id="ds-title"
                className="form-input"
                value={settingsDraft.landlord_title}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, landlord_title: e.target.value })
                }
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="ds-due">วันครบกำหนดชำระค่าเช่า (ของเดือน)</label>
              <input
                id="ds-due"
                type="number"
                min={1}
                max={28}
                className="form-input"
                value={settingsDraft.payment_due_day}
                onChange={(e) =>
                  setSettingsDraft({ ...settingsDraft, payment_due_day: Number(e.target.value) })
                }
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label" htmlFor="ds-rates">ค่าน้ำ / ค่าไฟเริ่มต้น (บาท/หน่วย)</label>
              <div className="inline-inputs">
                <input
                  id="ds-rates"
                  type="number"
                  min={0}
                  className="form-input"
                  value={settingsDraft.default_water_rate}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      default_water_rate: Number(e.target.value),
                    })
                  }
                  aria-label="ค่าน้ำเริ่มต้น"
                />
                <input
                  type="number"
                  min={0}
                  className="form-input"
                  value={settingsDraft.default_electric_rate}
                  onChange={(e) =>
                    setSettingsDraft({
                      ...settingsDraft,
                      default_electric_rate: Number(e.target.value),
                    })
                  }
                  aria-label="ค่าไฟเริ่มต้น"
                />
              </div>
            </div>
            <div className="form-field form-field--span2">
              <label className="form-label" htmlFor="ds-rules">ระเบียบข้อบังคับหอพัก (ข้อ 5 ในสัญญา)</label>
              <textarea
                id="ds-rules"
                className="form-textarea"
                rows={7}
                value={settingsDraft.dorm_rules}
                onChange={(e) => setSettingsDraft({ ...settingsDraft, dorm_rules: e.target.value })}
              />
            </div>
            <div className="form-actions form-field--span2">
              <button type="submit" className="btn btn-primary" disabled={settingsBusy}>
                <Save size={16} />
                {settingsBusy ? 'กำลังบันทึก...' : 'บันทึกการตั้งค่าหอพัก'}
              </button>
            </div>
          </form>
        </section>
      )}

      {activeTab === 'pdpa' && (
        <div className="pdpa-layout">
          <section className="surface-card tab-panel purge-card">
            <h2 className="panel-title">
              <Trash2 size={18} /> ระบบลบข้อมูลทดสอบตามนโยบาย PDPA (30-Day Retention Purge)
            </h2>
            <p className="panel-desc">
              ลบเฉพาะสัญญาที่ระบุ <code className="mono">is_test_data = true</code> พร้อมไฟล์รูปบัตรประชาชนในพื้นที่จัดเก็บส่วนตัว โดยไม่กระทบข้อมูลสัญญาจริง และบันทึกหลักฐานลง <strong>TestPurgeLog</strong> เสมอ
            </p>
            <div className="purge-form">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={forceAllTestData}
                  onChange={(e) => {
                    setForceAllTestData(e.target.checked);
                    setConfirmPurgeArmed(false);
                  }}
                />
                <span>
                  บังคับลบข้อมูลทดสอบทั้งหมดทันที (ไม่ต้องรอครบ {retentionDays} วัน)
                </span>
              </label>

              {!forceAllTestData && (
                <div className="form-field" style={{ maxWidth: 220 }}>
                  <label className="form-label" htmlFor="purge-days">อายุข้อมูลทดสอบขั้นต่ำ (วัน)</label>
                  <input
                    id="purge-days"
                    type="number"
                    min={1}
                    className="form-input"
                    value={retentionDays}
                    onChange={(e) => setRetentionDays(Number(e.target.value) || 30)}
                  />
                </div>
              )}

              <div className="form-field">
                <label className="form-label" htmlFor="purge-reason">เหตุผลการลบข้อมูลทดสอบ</label>
                <input
                  id="purge-reason"
                  className="form-input"
                  value={purgeReason}
                  onChange={(e) => setPurgeReason(e.target.value)}
                />
              </div>

              <div className="form-actions">
                <button
                  type="button"
                  className={`btn ${confirmPurgeArmed ? 'btn-danger' : 'btn-danger-outline'}`}
                  onClick={() => void handleExecutePurge()}
                  disabled={purgeBusy}
                >
                  <Trash2 size={16} />
                  {purgeBusy
                    ? 'กำลังลบข้อมูล...'
                    : confirmPurgeArmed
                      ? 'ยืนยันการลบข้อมูลทดสอบถาวร'
                      : 'ดำเนินการลบข้อมูลทดสอบ (PDPA Purge)'}
                </button>
                {confirmPurgeArmed && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setConfirmPurgeArmed(false)}
                  >
                    ยกเลิก
                  </button>
                )}
              </div>
            </div>
          </section>

          <section className="surface-card tab-panel">
            <h2 className="panel-title">ประวัติการลบข้อมูลทดสอบ (TestPurgeLog)</h2>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>รหัสรอบ</th>
                    <th>วันเวลา</th>
                    <th>ผู้ดำเนินการ</th>
                    <th>ลบสัญญา</th>
                    <th>ลบไฟล์แนบ</th>
                    <th>เหตุผล</th>
                  </tr>
                </thead>
                <tbody>
                  {purgeLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="table-empty">ยังไม่มีประวัติการลบข้อมูลทดสอบ</td>
                    </tr>
                  ) : (
                    purgeLogs.map((p) => (
                      <tr key={p.purge_id}>
                        <td className="mono cell-strong">{p.purge_id}</td>
                        <td>{formatThaiDate(p.purged_at, true)}</td>
                        <td>{p.actor_id}</td>
                        <td>{p.contracts_deleted} ฉบับ</td>
                        <td>{p.drive_files_deleted} ไฟล์</td>
                        <td>{p.reason}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="surface-card tab-panel">
            <h2 className="panel-title">บันทึกการเข้าถึงและกิจกรรมระบบ (AuditLogs)</h2>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>รหัส</th>
                    <th>วันเวลา</th>
                    <th>บทบาท / ผู้ใช้</th>
                    <th>เหตุการณ์ (Action)</th>
                    <th>สัญญา</th>
                    <th>รายละเอียด</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="table-empty">ยังไม่มีบันทึกกิจกรรม</td>
                    </tr>
                  ) : (
                    auditLogs.map((log) => (
                      <tr key={log.log_id}>
                        <td className="mono">{log.log_id}</td>
                        <td className="nowrap">{formatThaiDate(log.timestamp, true)}</td>
                        <td>
                          <div className="cell-strong">{log.actor_role}</div>
                          <div className="cell-sub">{log.actor_id}</div>
                        </td>
                        <td>
                          <span
                            className={`action-pill ${
                              log.action === 'VIEW_ID_CARD'
                                ? 'action-pill--amber'
                                : log.action === 'PDPA_PURGE_TEST_DATA'
                                  ? 'action-pill--rose'
                                  : ''
                            }`}
                          >
                            {log.action}
                          </span>
                        </td>
                        <td className="mono">{log.contract_id}</td>
                        <td>{log.details}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {activeTab === 'gas' && (
        <section className="surface-card tab-panel">
          <h2 className="panel-title">การเชื่อมต่อ Google Apps Script Web App (Live Backend)</h2>
          <p className="panel-desc">
            สลับระหว่างโหมดข้อมูลจำลองบนเครื่อง (Demo Mode) กับ GAS Web App จริงที่เชื่อม Google Sheets และ Google Drive ส่วนตัว
            โดยคำขอทั้งหมดใช้ <code className="mono">POST</code> +{' '}
            <code className="mono">Content-Type: text/plain;charset=utf-8</code> เพื่อหลีกเลี่ยงปัญหา CORS Preflight
          </p>

          <div className="gas-form">
            <div className="radio-group">
              <label className={`radio-card ${gasMode === 'demo' ? 'radio-card--active' : ''}`}>
                <input
                  type="radio"
                  name="backend-mode"
                  value="demo"
                  checked={gasMode === 'demo'}
                  onChange={() => setGasMode('demo')}
                />
                <div>
                  <strong>Demo Mode (ข้อมูลจำลองบนเบราว์เซอร์)</strong>
                  <p>ใช้งานได้ทันทีโดยไม่ต้องDeploy Google Apps Script เหมาะสำหรับทดสอบและนำเสนอ</p>
                </div>
              </label>

              <label className={`radio-card ${gasMode === 'gas' ? 'radio-card--active' : ''}`}>
                <input
                  type="radio"
                  name="backend-mode"
                  value="gas"
                  checked={gasMode === 'gas'}
                  onChange={() => setGasMode('gas')}
                />
                <div>
                  <strong>Live Google Apps Script (Production / Field Trial)</strong>
                  <p>เชื่อมต่อ Google Sheets 5 แท็บ และโฟลเดอร์ Google Drive ส่วนตัวจริง</p>
                </div>
              </label>
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="gas-url">Google Apps Script Web App URL</label>
              <input
                id="gas-url"
                type="url"
                className="form-input mono"
                value={gasUrlInput}
                onChange={(e) => setGasUrlInput(e.target.value)}
                placeholder="https://script.google.com/macros/s/AKfycb.../exec"
              />
            </div>

            {gasTestResult && (
              <div className={`alert-banner ${gasTestResult.ok ? 'alert-success' : 'alert-error'}`}>
                {gasTestResult.ok ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
                <span>{gasTestResult.message}</span>
              </div>
            )}

            <div className="form-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => void handleTestGas()}
                disabled={gasTesting || !gasUrlInput.trim()}
              >
                <Server size={16} />
                {gasTesting ? 'กำลังทดสอบ...' : 'ทดสอบการเชื่อมต่อ (action=health)'}
              </button>
              <button type="button" className="btn btn-primary" onClick={handleSaveGasConfig}>
                <Save size={16} />
                บันทึกโหมดและเริ่มเข้าสู่ระบบใหม่
              </button>
            </div>

            <div className="gas-reset-box">
              <div>
                <strong>รีเซ็ตข้อมูลจำลอง (Demo Mode)</strong>
                <p>กู้คืนห้องพัก 8 ห้อง สัญญาตัวอย่าง 4 ฉบับ และประวัติตัวอย่างกลับสู่ค่าเริ่มต้น</p>
              </div>
              <button
                type="button"
                className="btn btn-danger-outline btn-sm"
                onClick={() => void handleResetDemo()}
              >
                <RotateCcw size={15} />
                Reset Demo Data
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Private ID Card Viewer Modal */}
      {idViewerTarget && (
        <IdCardViewer
          contractId={idViewerTarget.contract_id}
          tenantName={`${idViewerTarget.prefix}${idViewerTarget.full_name}`}
          roomNumber={idViewerTarget.room_number}
          onClose={() => setIdViewerTarget(null)}
          onViewed={handleIdCardViewed}
        />
      )}

      {/* Contract Preview & PDF Modal */}
      {previewTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="ตัวอย่างเอกสารสัญญาเช่า"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewTarget(null);
          }}
        >
          <div className="modal-dialog modal-dialog--wide">
            <div className="modal-header">
              <div>
                <h2 className="modal-title">
                  เอกสารสัญญาเช่า {previewTarget.contract.contract_id} (ห้อง {previewTarget.contract.room_number})
                </h2>
                <p className="modal-sub">
                  แสดงแบบปิดบังเลขบัตร ปชช. ({previewTarget.contract.national_id_masked}) เพื่อคุ้มครองข้อมูลส่วนบุคคล
                </p>
              </div>
              <div className="modal-header__actions">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => void handleDownloadPdf()}
                  disabled={pdfBusy}
                >
                  <Download size={15} />
                  {pdfBusy ? 'กำลังสร้าง PDF...' : 'ดาวน์โหลด PDF (2 หน้า)'}
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setPreviewTarget(null)}
                  aria-label="ปิดหน้าต่าง"
                >
                  <X size={20} />
                </button>
              </div>
            </div>
            <div className="modal-body modal-body--paper">
              <ContractDocument
                contract={previewTarget.contract}
                dorm={previewTarget.dorm}
                showFullNationalId={false}
                containerRef={contractPdfRef}
              />
            </div>
          </div>
        </div>
      )}

      {/* Landlord Counter-Sign Modal */}
      {signTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="ลงนามฝ่ายผู้ให้เช่า"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSignTarget(null);
          }}
        >
          <div className="modal-dialog">
            <div className="modal-header">
              <div>
                <h2 className="modal-title">ลงนามฝ่ายผู้ให้เช่า (Counter-Sign)</h2>
                <p className="modal-sub">
                  สัญญา {signTarget.contract_id} • ห้อง {signTarget.room_number} • {signTarget.prefix}
                  {signTarget.full_name}
                </p>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setSignTarget(null)}
                aria-label="ปิดหน้าต่าง"
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div className="alert-banner alert-info">
                <span>
                  ผู้เช่าลงนามแล้วเมื่อ {formatThaiDate(signTarget.tenant_signed_at, true)} เมื่อผู้ให้เช่าลงนามยืนยัน
                  ระบบจะเปลี่ยนสถานะเป็น <strong>เสร็จสมบูรณ์</strong> และสร้าง <strong>SHA-256 Integrity Hash</strong>
                </span>
              </div>
              <div className="form-field" style={{ marginTop: 14, marginBottom: 14 }}>
                <label className="form-label" htmlFor="ll-signer-name">ชื่อ-นามสกุลผู้ให้เช่า</label>
                <input
                  id="ll-signer-name"
                  className="form-input"
                  value={landlordSignerName}
                  onChange={(e) => setLandlordSignerName(e.target.value)}
                  required
                />
              </div>
              <SignaturePad
                label="กรอบลงลายมือชื่อผู้ให้เช่า"
                signerName={landlordSignerName}
                disabled={signingBusy}
                confirmButtonText={signingBusy ? 'กำลังบันทึก...' : 'ยืนยันลงนามผู้ให้เช่า'}
                onConfirm={(dataUrl) => void handleConfirmLandlordSign(dataUrl)}
                onCancel={() => setSignTarget(null)}
              />
            </div>
          </div>
        </div>
      )}

      {/* Return for Revision Modal */}
      {revisionTarget && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="ส่งกลับแก้ไขสัญญา"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRevisionTarget(null);
          }}
        >
          <div className="modal-dialog modal-dialog--sm">
            <div className="modal-header">
              <div>
                <h2 className="modal-title">ส่งสัญญาเช่ากลับให้ผู้เช่าแก้ไข</h2>
                <p className="modal-sub">
                  {revisionTarget.contract_id} • ห้อง {revisionTarget.room_number}
                </p>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setRevisionTarget(null)}
                aria-label="ปิดหน้าต่าง"
              >
                <X size={20} />
              </button>
            </div>
            <form className="modal-body" onSubmit={handleSubmitRevision}>
              <div className="form-field">
                <label className="form-label" htmlFor="rev-reason">ระบุสิ่งที่ผู้เช่าต้องตรวจสอบหรือแก้ไข</label>
                <textarea
                  id="rev-reason"
                  className="form-textarea"
                  value={revisionReason}
                  onChange={(e) => setRevisionReason(e.target.value)}
                  placeholder="เช่น ที่อยู่ตามทะเบียนบ้านไม่ครบถ้วน หรือกรุณาลงลายมือชื่อใหม่ให้ชัดเจน"
                  required
                />
              </div>
              <div className="form-actions" style={{ marginTop: 16 }}>
                <button type="submit" className="btn btn-danger" disabled={revisionBusy}>
                  {revisionBusy ? 'กำลังบันทึก...' : 'ยืนยันส่งกลับแก้ไข'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setRevisionTarget(null)}
                >
                  ยกเลิก
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
