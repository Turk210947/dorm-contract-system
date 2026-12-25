import React, { useEffect, useRef, useState } from 'react';
import { Lock, ShieldAlert, X } from 'lucide-react';
import type { IdCardImagePayload } from '../../types/contract';
import { apiClient } from '../../services/apiClient';
import './IdCardViewer.css';

interface IdCardViewerProps {
  contractId: string;
  tenantName: string;
  roomNumber: string;
  onClose: () => void;
  onViewed?: () => void;
}

function formatAuditTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('th-TH', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

const inFlightIdCardRequests = new Map<string, Promise<IdCardImagePayload>>();

/** Clears the short-lived StrictMode deduplication cache (used in unit tests). */
export function resetIdCardRequestCache(): void {
  inFlightIdCardRequests.clear();
}

function fetchIdCardDeduped(contractId: string): Promise<IdCardImagePayload> {
  const existing = inFlightIdCardRequests.get(contractId);
  if (existing) return existing;

  const promise = apiClient.getIdCardImageAdmin(contractId).finally(() => {
    setTimeout(() => {
      if (inFlightIdCardRequests.get(contractId) === promise) {
        inFlightIdCardRequests.delete(contractId);
      }
    }, 250);
  });
  inFlightIdCardRequests.set(contractId, promise);
  return promise;
}

export const IdCardViewer: React.FC<IdCardViewerProps> = ({
  contractId,
  tenantName,
  roomNumber,
  onClose,
  onViewed,
}) => {
  const [payload, setPayload] = useState<IdCardImagePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const onViewedRef = useRef(onViewed);
  onViewedRef.current = onViewed;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    fetchIdCardDeduped(contractId)
      .then((res) => {
        if (!active) return;
        setPayload(res);
        setLoading(false);
        onViewedRef.current?.();
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'ไม่สามารถดึงภาพบัตรประชาชนได้');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [contractId]);

  return (
    <div
      className="idv-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="idv-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="idv-modal">
        <div className="idv-header">
          <div>
            <h2 id="idv-modal-title" className="idv-title">
              <Lock size={18} />
              ตรวจสอบสำเนาบัตรประจำตัวประชาชน (PDPA Vault)
            </h2>
            <p className="idv-subtitle">
              สัญญา {contractId} • ห้อง {roomNumber} • {tenantName}
            </p>
          </div>
          <button
            type="button"
            className="idv-close-btn"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
          >
            <X size={20} />
          </button>
        </div>

        <div className="idv-body">
          <div className="alert-banner alert-warning idv-notice">
            <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>การเข้าถึงถูกบันทึกใน Audit Log แล้ว (ACTION: VIEW_ID_CARD)</strong> —
              เอกสารนี้ถูกดึงผ่านสิทธิ์ผู้ดูแลเท่านั้น ไม่มีการเปิดลิงก์สาธารณะ (Private Drive Proxy)
            </div>
          </div>

          {loading && (
            <div className="idv-state">กำลังตรวจสอบสิทธิ์และดึงภาพจากพื้นที่จัดเก็บส่วนตัว...</div>
          )}

          {error && (
            <div className="alert-banner alert-error">{error}</div>
          )}

          {payload && !loading && (
            <div className="idv-image-frame">
              <img
                src={payload.data_url}
                alt={`สำเนาบัตรประชาชนสำหรับสัญญา ${contractId}`}
                className="idv-image"
                draggable={false}
              />
              <div className="idv-watermark" aria-hidden="true">
                <span>
                  เข้าถึงโดย {payload.retrieved_by} • {formatAuditTime(payload.retrieved_at)} • {contractId}
                </span>
                <span>
                  ห้ามเผยแพร่นอกวัตถุประสงค์สัญญาเช่า (PDPA)
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="idv-footer">
          {payload && (
            <span className="idv-meta">
              บันทึกการเปิดดูเมื่อ: {formatAuditTime(payload.retrieved_at)} โดย {payload.retrieved_by}
            </span>
          )}
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            ปิดหน้าต่าง
          </button>
        </div>
      </div>
    </div>
  );
};
