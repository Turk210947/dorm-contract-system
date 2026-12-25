import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { apiClient } from '../services/apiClient';
import './AdminLoginPage.css';

export const AdminLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const existingSession = apiClient.getAdminSession();
  const config = apiClient.getConnectionConfig();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (existingSession) {
    return <Navigate to="/admin" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError('กรุณากรอกชื่อผู้ใช้และรหัสผ่าน');
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.adminLogin(username, password);
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'เข้าสู่ระบบไม่สำเร็จ');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page page-container">
      <div className="surface-card login-card">
        <div className="login-card__header">
          <span className="login-card__icon" aria-hidden="true">
            <ShieldCheck size={24} />
          </span>
          <h1>เข้าสู่ระบบผู้ดูแลหอพัก</h1>
          <p>สำหรับตรวจสอบสัญญา ลงนามฝ่ายผู้ให้เช่า และจัดการข้อมูลส่วนบุคคลตามสิทธิ์ PDPA</p>
        </div>

        <form className="login-form" onSubmit={handleSubmit} noValidate>
          {error && (
            <div className="alert-banner alert-error" role="alert">
              <AlertCircle size={18} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          <div className="form-field">
            <label htmlFor="admin-username" className="form-label">
              ชื่อผู้ใช้ (Username)
            </label>
            <input
              id="admin-username"
              type="text"
              className="form-input"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="กรอกชื่อผู้ใช้ผู้ดูแล"
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="admin-password" className="form-label">
              รหัสผ่าน (Password)
            </label>
            <input
              id="admin-password"
              type="password"
              className="form-input"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="กรอกรหัสผ่าน"
              required
            />
          </div>

          <button type="submit" className="btn btn-primary login-submit" disabled={submitting}>
            <KeyRound size={17} />
            {submitting ? 'กำลังตรวจสอบสิทธิ์...' : 'เข้าสู่ระบบผู้ดูแล'}
          </button>
        </form>

        <div className="login-meta">
          <div className="login-meta__row">
            <Lock size={14} />
            <span>
              ตรวจสอบรหัสผ่านด้วย Salted SHA-256 และออก Session Token อายุ 8 ชั่วโมง
            </span>
          </div>
          <div className="login-meta__box">
            <strong>โหมดปัจจุบัน:</strong>{' '}
            {config.mode === 'gas' && config.gasUrl ? 'Live GAS Web App' : 'Demo Mode (ข้อมูลจำลอง)'}
            {config.mode !== 'gas' && (
              <div className="login-meta__demo">
                สำหรับทดสอบ Demo Mode: ใช้ <code className="mono">admin</code> /{' '}
                <code className="mono">Admin@662110063</code>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
