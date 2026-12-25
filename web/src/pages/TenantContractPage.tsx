import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import type { ContractRecord, DormSettings } from '../types/contract';
import { apiClient } from '../services/apiClient';
import { ContractDocument } from '../components/ContractDocument/ContractDocument';
import { SignaturePad } from '../components/SignaturePad/SignaturePad';
import { formatThaiDate } from '../utils/date';
import { formatNationalId } from '../utils/pdpa';
import { exportContractToPdf } from '../utils/pdfGenerator';
import './TenantContractPage.css';

const CONSENT_TEXT =
  'ข้าพเจ้าได้อ่านและตรวจสอบข้อความในสัญญาเช่าครบถ้วนถูกต้องแล้ว และตกลงลงลายมือชื่ออิเล็กทรอนิกส์เพื่อแสดงเจตนาผูกพันตามสัญญาเช่าฉบับนี้';

export const TenantContractPage: React.FC = () => {
  const { token = '' } = useParams<{ token: string }>();
  const documentRef = useRef<HTMLDivElement | null>(null);

  const [contract, setContract] = useState<ContractRecord | null>(null);
  const [dorm, setDorm] = useState<DormSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const loadContract = useCallback(async () => {
    if (!token) {
      setLoadError('ไม่พบรหัสลิงก์สัญญาเช่า');
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError('');
    try {
      const data = await apiClient.getContractByToken(token);
      setContract(data.contract);
      setDorm(data.dorm);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'ไม่พบสัญญาเช่าจากลิงก์นี้ หรือลิงก์อาจหมดอายุ'
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadContract();
  }, [loadContract]);

  const handleTenantSignatureConfirm = async (signatureBase64: string) => {
    if (!contract) return;
    if (!acceptedTerms) {
      setSubmitError('กรุณาติ๊กถูกช่องยืนยันเจตนาการอ่านสัญญาและลงลายมือชื่ออิเล็กทรอนิกส์ก่อน');
      return;
    }

    setSubmitError('');
    setSubmitting(true);
    try {
      const updated = await apiClient.submitTenantSignature({
        token,
        signatureBase64,
        acceptedTerms: true,
      });
      setContract(updated);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'ไม่สามารถบันทึกลายมือชื่อได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!contract || !documentRef.current) return;
    setExportingPdf(true);
    try {
      const fileName = `สัญญาเช่าหอพัก_${contract.contract_id}_ห้อง${contract.room_number}.pdf`;
      await exportContractToPdf(documentRef.current, fileName);
    } catch {
      setSubmitError('เกิดข้อผิดพลาดระหว่างสร้างไฟล์ PDF กรุณาลองใหม่อีกครั้งหรือกดพิมพ์หน้านี้');
    } finally {
      setExportingPdf(false);
    }
  };

  if (loading) {
    return (
      <div className="tenant-page page-container">
        <div className="tenant-state-card">
          <div className="tenant-spinner" aria-hidden="true" />
          <p>กำลังโหลดข้อมูลสัญญาเช่า...</p>
        </div>
      </div>
    );
  }

  if (loadError || !contract || !dorm) {
    return (
      <div className="tenant-page page-container">
        <div className="tenant-state-card tenant-state-card--error">
          <AlertTriangle size={28} />
          <h1>ไม่สามารถเปิดสัญญาเช่าได้</h1>
          <p>{loadError || 'ไม่พบข้อมูลสัญญาเช่า'}</p>
          <div className="tenant-state-actions">
            <Link to="/simulator" className="btn btn-primary">
              กลับไปจำลองแชทบอท
            </Link>
            <Link to="/" className="btn btn-secondary">
              กลับหน้าแรก
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const activeStep =
    contract.status === 'pending_tenant_sign'
      ? 1
      : contract.status === 'pending_admin_sign'
      ? 2
      : 3;

  return (
    <div className="tenant-page">
      <div className="page-container tenant-container">
        {/* Hero Header */}
        <header className="tenant-hero no-print">
          <div>
            <div className="tenant-hero__meta">
              <FileText size={16} />
              <span className="mono">{contract.contract_id}</span>
              <span>•</span>
              <span>ห้อง {contract.room_number}</span>
            </div>
            <h1 className="tenant-hero__title">ตรวจสอบและลงนามสัญญาเช่าหอพัก</h1>
            <p className="tenant-hero__sub">{dorm.dorm_name}</p>
          </div>
          <div className="tenant-hero__actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => window.print()}
            >
              <Printer size={15} />
              <span>พิมพ์เอกสาร</span>
            </button>
            {contract.status === 'completed' && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleDownloadPdf}
                disabled={exportingPdf}
              >
                <Download size={15} />
                <span>{exportingPdf ? 'กำลังสร้าง PDF...' : 'ดาวน์โหลด PDF'}</span>
              </button>
            )}
          </div>
        </header>

        {/* 3-Step Progress Indicator */}
        <nav className="tenant-stepper no-print" aria-label="ขั้นตอนสถานะสัญญา">
          <div className={`tenant-step ${activeStep >= 1 ? 'is-active' : ''} ${activeStep > 1 ? 'is-done' : ''}`}>
            <span className="tenant-step__num">1</span>
            <span className="tenant-step__label">ตรวจสอบข้อมูลสัญญา</span>
          </div>
          <div className={`tenant-step ${activeStep >= 2 ? 'is-active' : ''} ${activeStep > 2 ? 'is-done' : ''}`}>
            <span className="tenant-step__num">2</span>
            <span className="tenant-step__label">ผู้เช่าลงนามแล้ว (รอผู้ให้เช่าลงนาม)</span>
          </div>
          <div className={`tenant-step ${activeStep >= 3 ? 'is-active is-done' : ''}`}>
            <span className="tenant-step__num">3</span>
            <span className="tenant-step__label">สัญญาสมบูรณ์พร้อมดาวน์โหลด PDF</span>
          </div>
        </nav>

        {/* Revision Note Callout */}
        {contract.revision_note && (
          <div className="tenant-revision-alert no-print" role="alert">
            <AlertTriangle size={20} />
            <div>
              <strong>หมายเหตุจากผู้ดูแลหอพัก (กรุณาตรวจสอบและลงนามใหม่)</strong>
              <p>{contract.revision_note}</p>
            </div>
          </div>
        )}

        {/* Status-specific Callout Cards */}
        {contract.status === 'pending_admin_sign' && (
          <section className="tenant-status-banner tenant-status-banner--waiting no-print">
            <Clock size={24} />
            <div>
              <h2>คุณลงนามสัญญาเรียบร้อยแล้ว</h2>
              <p>
                บันทึกเวลาลงนามของผู้เช่าเมื่อ{' '}
                <strong>{formatThaiDate(contract.tenant_signed_at, true)}</strong>{' '}
                ขณะนี้อยู่ระหว่างรอผู้ให้เช่า ({contract.landlord_name || `${dorm.landlord_title}${dorm.landlord_name}`})
                ตรวจสอบและลงนามรับรอง เพื่อออกไฟล์ PDF ฉบับสมบูรณ์
              </p>
            </div>
          </section>
        )}

        {contract.status === 'completed' && (
          <section className="tenant-status-banner tenant-status-banner--completed no-print">
            <ShieldCheck size={26} />
            <div className="tenant-completed-content">
              <div className="tenant-verified-row">
                <h2>สัญญาเช่าเสร็จสมบูรณ์ทั้งสองฝ่าย</h2>
                <span className="tenant-verified-tag">
                  <CheckCircle2 size={14} />
                  <span>ยืนยันแล้ว (Verified)</span>
                </span>
              </div>
              <p>
                ผู้เช่าลงนาม: {formatThaiDate(contract.tenant_signed_at, true)} • ผู้ให้เช่าลงนาม:{' '}
                {formatThaiDate(contract.landlord_signed_at, true)}
              </p>
              <div className="tenant-hash-box">
                <span className="tenant-hash-label">SHA-256 Integrity Hash</span>
                <code className="tenant-hash-code">{contract.integrity_hash}</code>
              </div>
              <button
                type="button"
                className="btn btn-primary tenant-download-btn"
                onClick={handleDownloadPdf}
                disabled={exportingPdf}
              >
                <Download size={17} />
                <span>
                  {exportingPdf
                    ? 'กำลังสร้างไฟล์ PDF 2 หน้า...'
                    : 'ดาวน์โหลดสัญญาเช่าฉบับสมบูรณ์ (PDF)'}
                </span>
              </button>
            </div>
          </section>
        )}

        {contract.status === 'purged' && (
          <section className="tenant-status-banner tenant-status-banner--purged no-print">
            <AlertTriangle size={22} />
            <div>
              <h2>ข้อมูลสัญญานี้ถูกลบตามนโยบาย PDPA แล้ว</h2>
              <p>เอกสารชุดนี้เป็นข้อมูลทดสอบที่ดำเนินการลบออกจากระบบเรียบร้อยแล้ว</p>
            </div>
          </section>
        )}

        {/* Quick Summary Verification Card */}
        <section className="tenant-summary-card no-print">
          <h2 className="tenant-section-title">สรุปสาระสำคัญของสัญญา (กรุณาตรวจสอบก่อนลงนาม)</h2>
          <div className="tenant-summary-grid">
            <div className="tenant-kv">
              <span>ชื่อผู้เช่า</span>
              <strong>{contract.prefix}{contract.full_name}</strong>
            </div>
            <div className="tenant-kv">
              <span>เลขประจำตัวประชาชน</span>
              <strong className="mono">
                {contract.national_id
                  ? formatNationalId(contract.national_id)
                  : contract.national_id_masked}
              </strong>
            </div>
            <div className="tenant-kv">
              <span>ห้องพัก</span>
              <strong>ห้อง {contract.room_number} {contract.floor ? `(ชั้น ${contract.floor})` : ''}</strong>
            </div>
            <div className="tenant-kv">
              <span>ระยะเวลาเช่า</span>
              <strong>
                {contract.lease_months} เดือน ({formatThaiDate(contract.start_date)} –{' '}
                {formatThaiDate(contract.end_date)})
              </strong>
            </div>
            <div className="tenant-kv">
              <span>ค่าเช่ารายเดือน</span>
              <strong>{contract.monthly_rent.toLocaleString('th-TH')} บาท / เดือน</strong>
            </div>
            <div className="tenant-kv">
              <span>เงินประกัน / ล่วงหน้า</span>
              <strong>
                {contract.security_deposit.toLocaleString('th-TH')} /{' '}
                {contract.advance_rent.toLocaleString('th-TH')} บาท
              </strong>
            </div>
          </div>
        </section>

        {/* Full 2-Page A4 Legal Contract Preview */}
        <section className="tenant-doc-section">
          <div className="tenant-doc-caption no-print">
            <span>ตัวอย่างหนังสือสัญญาเช่าที่พักอาศัย 2 หน้า (ฟอนต์ Sarabun — เลื่อนซ้าย/ขวาได้บนหน้าจอมือถือ)</span>
          </div>
          <ContractDocument
            contract={contract}
            dorm={dorm}
            showFullNationalId={true}
            containerRef={documentRef}
          />
        </section>

        {/* Tenant Signing Action Area */}
        {contract.status === 'pending_tenant_sign' && (
          <section className="tenant-action-card no-print">
            <h2 className="tenant-section-title">ยืนยันเจตนาและลงลายมือชื่ออิเล็กทรอนิกส์ (ผู้เช่า)</h2>
            <p className="tenant-action-desc">
              ตามพระราชบัญญัติว่าด้วยธุรกรรมทางอิเล็กทรอนิกส์ พ.ศ. 2544 มาตรา 9
              ลายมือชื่ออิเล็กทรอนิกส์นี้จะมีผลผูกพันตามสัญญาเมื่อครบทั้งสองฝ่าย
            </p>

            <label className="tenant-consent-checkbox">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => {
                  setAcceptedTerms(e.target.checked);
                  if (e.target.checked) setSubmitError('');
                }}
              />
              <span>{CONSENT_TEXT}</span>
            </label>

            {submitError && (
              <div className="alert-banner alert-error tenant-submit-error" role="alert">
                {submitError}
              </div>
            )}

            <SignaturePad
              label="ลายมือชื่อผู้เช่า"
              signerName={`${contract.prefix}${contract.full_name}`}
              disabled={submitting || !acceptedTerms}
              confirmButtonText={
                submitting ? 'กำลังบันทึกลายมือชื่อ...' : 'ยืนยันและลงนามสัญญาเช่า'
              }
              onConfirm={handleTenantSignatureConfirm}
            />
          </section>
        )}
      </div>
    </div>
  );
};
