import React from 'react';
import type { ContractStatus, RoomStatus } from '../../types/contract';
import './StatusBadge.css';

interface ContractStatusBadgeProps {
  status: ContractStatus;
}

const CONTRACT_STATUS_META: Record<ContractStatus, { label: string; tone: string }> = {
  pending_tenant_sign: { label: 'รอผู้เช่าลงนาม', tone: 'amber' },
  pending_admin_sign: { label: 'รอผู้ให้เช่าลงนาม', tone: 'slate' },
  completed: { label: 'เสร็จสมบูรณ์', tone: 'emerald' },
  purged: { label: 'ลบข้อมูลตาม PDPA แล้ว', tone: 'rose' },
};

export const StatusBadge: React.FC<ContractStatusBadgeProps> = ({ status }) => {
  const meta = CONTRACT_STATUS_META[status] ?? { label: status, tone: 'slate' };
  return (
    <span className={`status-badge status-badge--${meta.tone}`}>
      <span className="status-badge__dot" aria-hidden="true" />
      {meta.label}
    </span>
  );
};

interface RoomStatusBadgeProps {
  status: RoomStatus;
}

const ROOM_STATUS_META: Record<RoomStatus, { label: string; tone: string }> = {
  available: { label: 'ว่างพร้อมเข้าอยู่', tone: 'emerald' },
  occupied: { label: 'มีผู้เช่าแล้ว', tone: 'slate' },
  maintenance: { label: 'ปิดซ่อมบำรุง', tone: 'amber' },
};

export const RoomStatusBadge: React.FC<RoomStatusBadgeProps> = ({ status }) => {
  const meta = ROOM_STATUS_META[status] ?? { label: status, tone: 'slate' };
  return (
    <span className={`status-badge status-badge--${meta.tone}`}>
      <span className="status-badge__dot" aria-hidden="true" />
      {meta.label}
    </span>
  );
};
