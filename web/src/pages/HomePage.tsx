import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Database,
  FileSignature,
  LayoutDashboard,
  Lock,
  MessageSquareText,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { apiClient } from '../services/apiClient';
import './HomePage.css';

const MODULES = [
  {
    code: 'Module 1',
    icon: MessageSquareText,
    title: 'แชทบอท LINE OA + Botnoi',
    description:
      'ขอความยินยอม PDPA ก่อนเก็บข้อมูล รับข้อมูลผู้เช่าทีละขั้นตอน พร้อมตรวจรูปแบบเลขบัตรประชาชน 13 หลักและแนบภาพบัตร',
  },
  {
    code: 'Module 2',
    icon: Database,
    title: 'GAS API & จัดเก็บส่วนตัว',
    description:
      'คำนวณค่าเช่าจากฐานข้อมูลจริง (Google Sheets) บันทึกไฟล์บัตรใน Drive แบบ Private เท่านั้น และส่งลิงก์ลงนามเฉพาะบุคคล',
  },
  {
    code: 'Module 3',
    icon: FileSignature,
    title: 'ตรวจสอบและลงนามออนไลน์',
    description:
      'แสดงเอกสารสัญญาเช่ามาตรฐาน 2 หน้า A4 บนมือถือ ให้ผู้เช่าตรวจทาน ติ๊กยินยอม และวาดลายมือชื่ออิเล็กทรอนิกส์ได้ทันที',
  },
  {
    code: 'Module 4',
    icon: LayoutDashboard,
    title: 'แดชบอร์ดผู้ดูแลและ PDF',
    description:
      'ซ่อนเลขบัตร ปชช. ในหน้ารายการ เรียงตามสัญญาใกล้หมดอายุ บันทึก Audit Log การเปิดดูบัตร ลงนามฝ่ายหอพัก และส่งออก PDF',
  },
];

export const HomePage: React.FC = () => {
  const config = apiClient.getConnectionConfig();
  const isGasMode = config.mode === 'gas' && Boolean(config.gasUrl.trim());

  return (
    <div className="home-page">
      <section className="home-hero">
        <div className="page-container home-hero__grid">
          <div className="home-hero__content">
            <h1 className="home-hero__title">
              ระบบรวบรวมข้อมูลผู้เช่าและออกสัญญาเช่าหอพักอัตโนมัติ
            </h1>
            <p className="home-hero__lead">
              เชื่อมต่อ LINE Official Account + Botnoi Chatbot, Google Apps Script และเว็บแอปพลิเคชันลงนามอิเล็กทรอนิกส์
              เพื่อลดงานเอกสารซ้ำซ้อน ลดความผิดพลาดในการคัดลอกข้อมูล และคุ้มครองข้อมูลส่วนบุคคลตาม พ.ร.บ. PDPA พ.ศ. 2562
            </p>
            <div className="home-hero__actions">
              <Link to="/simulator" className="btn btn-primary">
                <MessageSquareText size={18} />
                ทดลองจำลองแชทบอท LINE
              </Link>
              <Link to="/contract/demo-token-201" className="btn btn-soft">
                <FileSignature size={18} />
                เปิดตัวอย่างสัญญาผู้เช่า
              </Link>
              <Link to="/admin" className="btn btn-secondary">
                <ShieldCheck size={18} />
                เข้าสู่แดชบอร์ดผู้ดูแล
              </Link>
            </div>
          </div>

          <aside className="surface-card home-status-card" aria-label="สถานะการเชื่อมต่อระบบ">
            <div className="home-status-card__header">
              <Server size={18} />
              <h2>สถานะการเชื่อมต่อ Backend</h2>
            </div>
            <div className="home-status-card__row">
              <span>โหมดการทำงาน</span>
              <strong className={isGasMode ? 'text-emerald' : 'text-amber'}>
                {isGasMode ? 'เชื่อมต่อ Google Apps Script (Live)' : 'โหมดข้อมูลจำลอง (Demo Local)'}
              </strong>
            </div>
            <div className="home-status-card__row">
              <span>กรณีศึกษา</span>
              <strong>หอพักบ้านพุทธรักษา เชียงใหม่</strong>
            </div>
            <div className="home-status-card__row">
              <span>บัญชีผู้ดูแลทดลอง</span>
              <span className="mono home-status-card__cred">admin / Admin@662110063</span>
            </div>
            <p className="home-status-card__hint">
              {isGasMode
                ? 'ระบบส่งคำขอแบบ POST (text/plain) ไปยัง GAS Web App ที่ตั้งค่าไว้โดยตรง'
                : 'พร้อมใช้งานทันทีด้วยข้อมูลจำลอง 8 ห้องพัก และ 4 สัญญาตัวอย่าง สามารถเปลี่ยนเป็น Live GAS URL ได้ที่หน้าผู้ดูแลหอพัก'}
            </p>
            <Link to="/admin" className="home-status-card__link">
              ตั้งค่าการเชื่อมต่อและจัดการสัญญา <ArrowRight size={15} />
            </Link>
          </aside>
        </div>
      </section>

      <section className="home-section">
        <div className="page-container">
          <div className="section-heading">
            <h2>ขอบเขตการพัฒนาระบบ 4 โมดูลหลัก</h2>
            <p>ออกแบบสอดคล้องตามข้อเสนอโครงงาน IS 662110063 ตั้งแต่การขอความยินยอมจนถึงการลบข้อมูลทดสอบตามรอบเวลา</p>
          </div>
          <div className="module-grid">
            {MODULES.map((mod) => {
              const Icon = mod.icon;
              return (
                <article key={mod.code} className="surface-card module-card">
                  <div className="module-card__top">
                    <span className="module-card__icon" aria-hidden="true">
                      <Icon size={20} strokeWidth={1.9} />
                    </span>
                    <span className="module-card__code">{mod.code}</span>
                  </div>
                  <h3 className="module-card__title">{mod.title}</h3>
                  <p className="module-card__desc">{mod.description}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <section className="home-section home-section--muted">
        <div className="page-container">
          <div className="section-heading">
            <h2>ลำดับการทำงานตั้งแต่ต้นจนจบ (End-to-End Flow)</h2>
            <p>ทุกขั้นตอนตรวจสอบความถูกต้องและบันทึกหลักฐานลง Audit Log อัตโนมัติ</p>
          </div>
          <ol className="flow-strip">
            <li className="flow-step">
              <span className="flow-step__num">1</span>
              <h3>ยินยอม PDPA &amp; กรอกข้อมูล</h3>
              <p>ผู้เช่ากดยินยอมผ่าน LINE Chatbot เลือกห้องว่าง และอัปโหลดรูปบัตรประชาชน</p>
            </li>
            <li className="flow-step">
              <span className="flow-step__num">2</span>
              <h3>สร้างสัญญา &amp; เก็บบัตรแบบปิด</h3>
              <p>GAS ดึงค่าเช่าจากตาราง Rooms ตรวจ Mod-11 และสร้างลิงก์เฉพาะฉบับ</p>
            </li>
            <li className="flow-step">
              <span className="flow-step__num">3</span>
              <h3>ผู้เช่าลงนามฝ่ายแรก</h3>
              <p>เปิดลิงก์ตรวจรายละเอียด 2 หน้า ยืนยันเจตนา และลงลายมือชื่อบนหน้าจอมือถือ</p>
            </li>
            <li className="flow-step">
              <span className="flow-step__num">4</span>
              <h3>ผู้ให้เช่าลงนาม &amp; ออก PDF</h3>
              <p>แอดมินเปิดดูบัตรผ่าน Proxy, ลงนามปิดสัญญา, คำนวณ SHA-256 Hash และดาวน์โหลด PDF</p>
            </li>
          </ol>

          <div className="pdpa-bar">
            <Lock size={18} style={{ flexShrink: 0 }} />
            <div>
              <strong>มาตรการคุ้มครองข้อมูลส่วนบุคคล 4 ประการ (Proposal 8.1.2):</strong>{' '}
              (1) บันทึกความยินยอม PDPA ก่อนเก็บข้อมูล • (2) ปิดบังเลขบัตรประชาชนในหน้ารายการ (1-XXXX-XXXXX-12-3) •
              (3) จำกัดสิทธิ์เข้าถึงไฟล์รูปบัตรเฉพาะแอดมินพร้อมบันทึก Audit Log • (4) ระบบลบข้อมูลทดสอบหลังครบกำหนด 30 วันพร้อม TestPurgeLog
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
