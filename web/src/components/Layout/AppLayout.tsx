import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Building2, Menu, ShieldCheck, X } from 'lucide-react';
import { apiClient } from '../../services/apiClient';
import './AppLayout.css';

interface AppLayoutProps {
  children: React.ReactNode;
}

export const AppLayout: React.FC<AppLayoutProps> = ({ children }) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();
  const [config, setConfig] = useState(() => apiClient.getConnectionConfig());

  useEffect(() => {
    setConfig(apiClient.getConnectionConfig());
  }, [location.pathname, location.search, location.hash]);

  useEffect(() => {
    return apiClient.subscribeConnectionConfig(() => {
      setConfig(apiClient.getConnectionConfig());
    });
  }, []);

  const isGasMode = config.mode === 'gas' && Boolean(config.gasUrl.trim());

  const closeMenu = () => setMobileMenuOpen(false);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="page-container app-header__inner">
          <Link to="/" className="app-brand" onClick={closeMenu}>
            <span className="app-brand__mark" aria-hidden="true">
              <Building2 size={20} strokeWidth={2} />
            </span>
            <span className="app-brand__text">
              <span className="app-brand__title">หอพักบ้านพุทธรักษา</span>
              <span className="app-brand__subtitle">ระบบสัญญาเช่าอัตโนมัติ • IS 662110063</span>
            </span>
          </Link>

          <nav
            className={`app-nav ${mobileMenuOpen ? 'app-nav--open' : ''}`}
            aria-label="เมนูหลัก"
          >
            <NavLink
              to="/"
              end
              className={({ isActive }) => `app-nav__link ${isActive ? 'app-nav__link--active' : ''}`}
              onClick={closeMenu}
            >
              หน้าหลัก
            </NavLink>
            <NavLink
              to="/simulator"
              className={({ isActive }) => `app-nav__link ${isActive ? 'app-nav__link--active' : ''}`}
              onClick={closeMenu}
            >
              จำลองแชทบอท LINE
            </NavLink>
            <NavLink
              to="/contract/demo-token-201"
              className={({ isActive }) => `app-nav__link ${isActive ? 'app-nav__link--active' : ''}`}
              onClick={closeMenu}
            >
              ตัวอย่างสัญญาผู้เช่า
            </NavLink>
            <NavLink
              to="/admin"
              className={({ isActive }) => `app-nav__link app-nav__link--admin ${isActive ? 'app-nav__link--active' : ''}`}
              onClick={closeMenu}
            >
              <ShieldCheck size={15} />
              ผู้ดูแลหอพัก
            </NavLink>
          </nav>

          <div className="app-header__right">
            <span
              className={`mode-indicator ${isGasMode ? 'mode-indicator--gas' : 'mode-indicator--demo'}`}
              title={isGasMode ? `เชื่อมต่อ GAS: ${config.gasUrl}` : 'กำลังทำงานในโหมดข้อมูลจำลองบนเครื่อง'}
            >
              <span className="mode-indicator__dot" aria-hidden="true" />
              {isGasMode ? 'Live GAS' : 'Demo Mode'}
            </span>
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'ปิดเมนู' : 'เปิดเมนู'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </header>

      <main className="app-main">{children}</main>

      <footer className="app-footer">
        <div className="page-container app-footer__inner">
          <div>
            <strong>IS 662110063</strong> — การพัฒนาระบบรวบรวมข้อมูลผู้เช่าและออกสัญญาอัตโนมัติผ่านแชทบอทและเว็บแอปพลิเคชันสำหรับธุรกิจหอพัก
            <div className="app-footer__meta">
              จัดทำโดย นาย นัฏฐวัฒน์ ถาดทอง • หลักสูตร MMIT วิทยาลัยศิลปะ สื่อ และเทคโนโลยี มหาวิทยาลัยเชียงใหม่
            </div>
          </div>
          <div className="app-footer__note">
            คุ้มครองข้อมูลส่วนบุคคลตาม พ.ร.บ. PDPA พ.ศ. 2562 และรองรับลายมือชื่ออิเล็กทรอนิกส์ตาม พ.ร.บ. ธุรกรรมทางอิเล็กทรอนิกส์ พ.ศ. 2544
          </div>
        </div>
      </footer>
    </div>
  );
};
