import React from 'react';
import type { ContractRecord, DormSettings } from '../../types/contract';
import { formatThaiDate } from '../../utils/date';
import { formatNationalId, maskNationalId } from '../../utils/pdpa';
import '../../styles/contract-print.css';
import './ContractDocument.css';

export interface ContractDocumentProps {
  contract: ContractRecord;
  dorm: DormSettings;
  showFullNationalId?: boolean;
  containerRef?: React.Ref<HTMLDivElement>;
}

const LEGAL_DISCLAIMER_TEXT =
  'หมายเหตุ: ระบบนี้ทำหน้าที่นำข้อมูลเข้าสู่เทมเพลตสัญญาเช่าที่พักอาศัยมาตรฐานเท่านั้น ไม่ได้เป็นการให้คำปรึกษาทางกฎหมาย เจ้าของหอพักหรือผู้ใช้งานควรให้ผู้เชี่ยวชาญตรวจสอบเนื้อหาสัญญาก่อนนำไปใช้จริง';

function formatBaht(amount: number): string {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '-';
  return num.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function thaiStatusLabel(status: ContractRecord['status']): string {
  switch (status) {
    case 'pending_tenant_sign':
      return 'รอผู้เช่าลงนาม';
    case 'pending_admin_sign':
      return 'รอผู้ให้เช่าลงนาม';
    case 'completed':
      return 'สมบูรณ์ทั้งสองฝ่าย';
    case 'purged':
      return 'ลบข้อมูลตาม PDPA แล้ว';
    default:
      return status;
  }
}

export const ContractDocument: React.FC<ContractDocumentProps> = ({
  contract,
  dorm,
  showFullNationalId = false,
  containerRef,
}) => {
  const displayedNationalId = showFullNationalId && contract.national_id
    ? formatNationalId(contract.national_id)
    : maskNationalId(contract.national_id_masked || contract.national_id || '');

  const tenantDisplayName = `${contract.prefix || ''}${contract.full_name || ''}`.trim() || '-';
  const landlordDisplayName = (
    contract.landlord_name ||
    `${dorm.landlord_title || ''}${dorm.landlord_name || ''}`
  ).trim() || '-';

  const ruleLines = String(dorm.dorm_rules || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const totalMoveIn =
    Number(contract.security_deposit || 0) + Number(contract.advance_rent || 0);

  return (
    <div className="contract-scroll-frame">
      <div ref={containerRef} className="contract-document-root" data-testid="contract-document">
        {/* ======================== PAGE 1 ======================== */}
        <article className="contract-a4-page" data-page="1">
          <div className="contract-watermark-bar">
            <span>เลขที่สัญญา: {contract.contract_id}</span>
            <span>สถานะ: {thaiStatusLabel(contract.status)}</span>
            {contract.is_test_data && (
              <span className="contract-test-tag">ข้อมูลทดสอบระบบ (IS 662110063)</span>
            )}
          </div>

          <header className="contract-header">
            <div className="contract-crest" aria-hidden="true">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M3 10.5L12 3l9 7.5" />
                <path d="M5 9.5V20h14V9.5" />
                <path d="M9.5 20v-5.5h5V20" />
              </svg>
            </div>
            <h1 className="contract-title">หนังสือสัญญาเช่าที่พักอาศัย (หอพัก)</h1>
            <p className="contract-dorm-name">{dorm.dorm_name}</p>
            <p className="contract-dorm-address">{dorm.dorm_address}</p>
          </header>

          <div className="contract-meta-row">
            <div>
              <strong>ทำที่:</strong> {dorm.dorm_name}
            </div>
            <div>
              <strong>วันที่ทำสัญญา:</strong> {formatThaiDate(contract.created_at)}
            </div>
          </div>

          <section className="contract-parties-box">
            <p className="contract-intro-line">
              สัญญาฉบับนี้ทำขึ้นระหว่างคู่สัญญาทั้งสองฝ่าย ดังรายละเอียดต่อไปนี้
            </p>

            <div className="contract-party">
              <span className="contract-party-role">ฝ่ายผู้ให้เช่า</span>
              <div className="contract-party-body">
                <p>
                  <strong>{landlordDisplayName}</strong> เจ้าของ/ผู้มีอำนาจจัดการ{' '}
                  <strong>{dorm.dorm_name}</strong> ตั้งอยู่เลขที่ {dorm.dorm_address}{' '}
                  โทรศัพท์ติดต่อ {dorm.landlord_phone || '-'} ซึ่งต่อไปในสัญญานี้จะเรียกว่า{' '}
                  <strong>“ผู้ให้เช่า”</strong> ฝ่ายหนึ่ง กับ
                </p>
              </div>
            </div>

            <div className="contract-party">
              <span className="contract-party-role">ฝ่ายผู้เช่า</span>
              <div className="contract-party-body">
                <p>
                  <strong>{tenantDisplayName}</strong>{' '}
                  เลขประจำตัวประชาชน{' '}
                  <strong className="contract-mono">{displayedNationalId}</strong>{' '}
                  ที่อยู่ตามทะเบียนบ้าน {contract.registered_address || '-'}{' '}
                  โทรศัพท์ <strong className="contract-mono">{contract.phone || '-'}</strong>{' '}
                  อีเมล {contract.email || '-'}{' '}
                  ผู้ติดต่อกรณีฉุกเฉิน {contract.emergency_name || '-'}{' '}
                  (โทร. {contract.emergency_phone || '-'}) ซึ่งต่อไปในสัญญานี้จะเรียกว่า{' '}
                  <strong>“ผู้เช่า”</strong> อีกฝ่ายหนึ่ง
                </p>
              </div>
            </div>

            <p className="contract-intro-line contract-intro-line--closing">
              คู่สัญญาทั้งสองฝ่ายตกลงทำสัญญาเช่าที่พักอาศัย โดยมีข้อความและเงื่อนไขดังต่อไปนี้
            </p>
          </section>

          <section className="contract-clause">
            <h2 className="contract-clause-title">ข้อ 1. ทรัพย์สินที่เช่าและวัตถุประสงค์การเช่า</h2>
            <p className="contract-clause-text">
              ผู้ให้เช่าตกลงให้เช่า และผู้เช่าตกลงเช่าห้องพักเลขที่{' '}
              <strong>{contract.room_number}</strong>
              {contract.floor ? ` ชั้นที่ ${contract.floor}` : ''}
              {contract.room_type ? ` (${contract.room_type})` : ''} ภายใน{' '}
              <strong>{dorm.dorm_name}</strong> เพื่อใช้เป็นที่พักอาศัยเท่านั้น
              ผู้เช่าตกลงจะไม่นำห้องพักไปใช้ประกอบกิจการอันผิดกฎหมาย
              ไม่เก็บวัตถุไวไฟหรือสิ่งเสพติด และไม่นำห้องพักไปให้ผู้อื่นเช่าช่วงหรือโอนสิทธิการเช่า
              เว้นแต่จะได้รับความยินยอมเป็นลายลักษณ์อักษรจากผู้ให้เช่า
            </p>
          </section>

          <section className="contract-clause">
            <h2 className="contract-clause-title">ข้อ 2. ระยะเวลาการเช่า</h2>
            <p className="contract-clause-text">
              สัญญานี้มีกำหนดระยะเวลาเช่า <strong>{contract.lease_months} เดือน</strong>{' '}
              เริ่มตั้งแต่วันที่ <strong>{formatThaiDate(contract.start_date)}</strong>{' '}
              และสิ้นสุดสัญญาในวันที่ <strong>{formatThaiDate(contract.end_date)}</strong>{' '}
              หากผู้เช่าประสงค์จะต่ออายุสัญญา จะต้องแจ้งให้ผู้ให้เช่าทราบล่วงหน้าไม่น้อยกว่า 30 วัน
              ก่อนวันครบกำหนดสัญญา
            </p>
          </section>

          <section className="contract-clause">
            <h2 className="contract-clause-title">
              ข้อ 3. อัตราค่าเช่า เงินประกัน ค่าเช่าล่วงหน้า ค่าสาธารณูปโภค และวันครบกำหนดชำระ
            </h2>
            <table className="contract-finance-table">
              <tbody>
                <tr>
                  <th>3.1 อัตราค่าเช่ารายเดือน</th>
                  <td className="contract-num">{formatBaht(contract.monthly_rent)} บาท / เดือน</td>
                </tr>
                <tr>
                  <th>3.2 เงินประกันความเสียหาย</th>
                  <td className="contract-num">{formatBaht(contract.security_deposit)} บาท</td>
                </tr>
                <tr>
                  <th>3.3 ค่าเช่าล่วงหน้า (1 เดือน)</th>
                  <td className="contract-num">{formatBaht(contract.advance_rent)} บาท</td>
                </tr>
                <tr className="contract-finance-highlight">
                  <th>รวมยอดชำระแรกเข้า (3.2 + 3.3)</th>
                  <td className="contract-num">{formatBaht(totalMoveIn)} บาท</td>
                </tr>
                <tr>
                  <th>3.4 อัตราค่าน้ำประปา</th>
                  <td className="contract-num">{formatBaht(contract.water_rate)} บาท / หน่วย</td>
                </tr>
                <tr>
                  <th>3.5 อัตราค่าไฟฟ้า</th>
                  <td className="contract-num">{formatBaht(contract.electric_rate)} บาท / หน่วย</td>
                </tr>
                <tr>
                  <th>3.6 กำหนดวันชำระค่าเช่าและค่าบริการ</th>
                  <td>ภายในวันที่ {dorm.payment_due_day || 5} ของทุกเดือน</td>
                </tr>
              </tbody>
            </table>
            <p className="contract-clause-note">
              เงินประกันความเสียหายไม่ถือเป็นค่าเช่าล่วงหน้า และจะไม่นำมาหักกลบกับค่าเช่าเดือนสุดท้าย
              เว้นแต่ผู้ให้เช่าจะตกลงเป็นลายลักษณ์อักษร ผู้เช่าต้องชำระค่าเช่าพร้อมค่าน้ำและค่าไฟตามมิเตอร์จริงภายในกำหนดเวลาดังกล่าว
            </p>
          </section>

          <section className="contract-clause">
            <h2 className="contract-clause-title">ข้อ 4. การบำรุงรักษาและหน้าที่ของคู่สัญญา</h2>
            <ul className="contract-list">
              <li>
                ผู้เช่าต้องดูแลรักษาห้องพัก เฟอร์นิเจอร์ เครื่องปรับอากาศ และสุขภัณฑ์ให้อยู่ในสภาพดี
                หากเกิดความเสียหายจากการใช้งานผิดปกติหรือความประมาทเลินเล่อ ผู้เช่าเป็นผู้รับผิดชอบค่าซ่อมแซมตามจริง
              </li>
              <li>
                ผู้เช่าห้ามดัดแปลง ต่อเติม เจาะผนัง หรือเปลี่ยนแปลงระบบไฟฟ้าและประปาโดยไม่ได้รับอนุญาตจากผู้ให้เช่า
              </li>
              <li>
                ผู้ให้เช่ารับผิดชอบดูแลรักษาโครงสร้างอาคาร ระบบส่วนกลาง และความปลอดภัยพื้นฐานของหอพักให้พร้อมใช้งานอยู่เสมอ
              </li>
            </ul>
          </section>

          <footer className="contract-page-footer">
            <span>{dorm.dorm_name} — เอกสารอ้างอิง {contract.contract_id}</span>
            <span>หน้า 1 / 2</span>
          </footer>
        </article>

        {/* ======================== PAGE 2 ======================== */}
        <article className="contract-a4-page" data-page="2">
          <div className="contract-watermark-bar">
            <span>เลขที่สัญญา: {contract.contract_id}</span>
            <span>ห้องพักเลขที่: {contract.room_number}</span>
            <span>ต่อจากหน้า 1</span>
          </div>

          <section className="contract-clause">
            <h2 className="contract-clause-title">ข้อ 5. ระเบียบข้อบังคับของหอพัก</h2>
            <p className="contract-clause-text">
              ผู้เช่ายอมรับและตกลงปฏิบัติตามระเบียบข้อบังคับของ {dorm.dorm_name} ดังต่อไปนี้โดยเคร่งครัด:
            </p>
            {ruleLines.length > 0 ? (
              <ul className="contract-list contract-list--rules">
                {ruleLines.map((rule, idx) => (
                  <li key={`${idx}-${rule.slice(0, 12)}`}>{rule.replace(/^[-•\d.)\s]+/, '').trim() || rule}</li>
                ))}
              </ul>
            ) : (
              <ul className="contract-list contract-list--rules">
                <li>งดส่งเสียงดังรบกวนผู้พักอาศัยอื่นหลังเวลา 22.00 น.</li>
                <li>ห้ามนำสัตว์เลี้ยงเข้ามาพักอาศัยภายในห้องพัก</li>
                <li>ห้ามสูบบุหรี่และห้ามนำสารเสพติดเข้ามาภายในบริเวณหอพัก</li>
                <li>รักษาความสะอาดพื้นที่ส่วนกลางและปฏิบัติตามมาตรการความปลอดภัยของหอพัก</li>
              </ul>
            )}
          </section>

          <section className="contract-clause">
            <h2 className="contract-clause-title">ข้อ 6. การบอกเลิกสัญญาและการคืนเงินประกัน</h2>
            <ul className="contract-list">
              <li>
                <strong>การแจ้งย้ายออกล่วงหน้า:</strong> ผู้เช่าที่ประสงค์จะเลิกสัญญาหรือย้ายออก
                ต้องแจ้งให้ผู้ให้เช่าทราบล่วงหน้าเป็นลายลักษณ์อักษรไม่น้อยกว่า 30 วัน
                หากอยู่ครบกำหนดสัญญาและไม่มีค่าใช้จ่ายค้างชำระ ผู้ให้เช่าจะคืนเงินประกันภายใน 15 วันทำการนับแต่วันส่งมอบห้อง
              </li>
              <li>
                <strong>การเลิกสัญญาก่อนกำหนด:</strong> หากผู้เช่าย้ายออกก่อนครบระยะเวลาเช่าตามข้อ 2
                หรือผิดเงื่อนไขในสัญญาจนเป็นเหตุให้ผู้ให้เช่าบอกเลิกสัญญา ผู้ให้เช่ามีสิทธิริบเงินประกันความเสียหายตามข้อตกลงในสัญญานี้
              </li>
              <li>
                <strong>การผิดนัดชำระ:</strong> หากผู้เช่าค้างชำระค่าเช่าเกินกว่า 7 วันนับจากวันครบกำหนด
                ผู้ให้เช่ามีสิทธิออกหนังสือแจ้งเตือนและดำเนินการระงับสิทธิการใช้บริการหรือบอกเลิกสัญญาได้ตามกฎหมาย
              </li>
            </ul>
          </section>

          <section className="contract-clause">
            <h2 className="contract-clause-title">
              ข้อ 7. การคุ้มครองข้อมูลส่วนบุคคล (PDPA) และลายมือชื่ออิเล็กทรอนิกส์
            </h2>
            <ul className="contract-list">
              <li>
                <strong>พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA):</strong>{' '}
                ผู้ให้เช่าจะจัดเก็บและใช้ข้อมูลส่วนบุคคลของผู้เช่า รวมถึงสำเนาบัตรประจำตัวประชาชน
                เฉพาะเพื่อวัตถุประสงค์ในการจัดทำและบริหารสัญญาเช่าเท่านั้น โดยจำกัดสิทธิการเข้าถึงเฉพาะผู้ดูแลที่ได้รับมอบหมาย
                ไม่เปิดเผยแก่บุคคลภายนอกโดยมิได้รับความยินยอม และปิดบังเลขบัตรประชาชนบางส่วนในการแสดงผลทั่วไป
              </li>
              <li>
                <strong>พ.ร.บ. ว่าด้วยธุรกรรมทางอิเล็กทรอนิกส์ พ.ศ. 2544 มาตรา 9:</strong>{' '}
                คู่สัญญาทั้งสองฝ่ายตกลงยอมรับให้ลายมือชื่ออิเล็กทรอนิกส์ พร้อมวัน-เวลาที่ลงนาม
                และรหัสตรวจสอบความสมบูรณ์ของเอกสาร (Integrity Hash) ที่บันทึกผ่านระบบนี้
                มีผลผูกพันตามกฎหมายเช่นเดียวกับลายมือชื่อบนเอกสารกระดาษทุกประการ
              </li>
            </ul>
            <p className="contract-pdpa-consent-note">
              บันทึกความยินยอม PDPA ของผู้เช่า:{' '}
              {contract.pdpa_consent
                ? `ยินยอมเมื่อ ${formatThaiDate(contract.pdpa_consent_at, true)}`
                : 'ยังไม่มีบันทึกความยินยอม'}
            </p>
          </section>

          <section className="contract-closing-line">
            <p>
              คู่สัญญาทั้งสองฝ่ายได้อ่านและเข้าใจข้อความในสัญญาเช่าฉบับนี้โดยตลอดแล้ว
              เห็นว่าถูกต้องตรงตามเจตนา จึงได้ลงลายมือชื่ออิเล็กทรอนิกส์ไว้เป็นสำคัญ
            </p>
          </section>

          <section className="contract-signatures-grid">
            <div className="contract-sig-box">
              <div className="contract-sig-role">ลงชื่อ ผู้เช่า</div>
              <div className="contract-sig-canvas-area">
                {contract.tenant_signature_base64 ? (
                  <img
                    src={contract.tenant_signature_base64}
                    alt={`ลายมือชื่อผู้เช่า ${tenantDisplayName}`}
                    className="contract-sig-image"
                  />
                ) : (
                  <span className="contract-sig-pending">รอการลงนาม</span>
                )}
              </div>
              <div className="contract-sig-line" />
              <div className="contract-sig-name">({tenantDisplayName})</div>
              <div className="contract-sig-timestamp">
                {contract.tenant_signed_at
                  ? `ลงนามเมื่อ: ${formatThaiDate(contract.tenant_signed_at, true)}`
                  : 'รอการลงนาม'}
              </div>
            </div>

            <div className="contract-sig-box">
              <div className="contract-sig-role">ลงชื่อ ผู้ให้เช่า</div>
              <div className="contract-sig-canvas-area">
                {contract.landlord_signature_base64 ? (
                  <img
                    src={contract.landlord_signature_base64}
                    alt={`ลายมือชื่อผู้ให้เช่า ${landlordDisplayName}`}
                    className="contract-sig-image"
                  />
                ) : (
                  <span className="contract-sig-pending">รอการลงนาม</span>
                )}
              </div>
              <div className="contract-sig-line" />
              <div className="contract-sig-name">({landlordDisplayName})</div>
              <div className="contract-sig-timestamp">
                {contract.landlord_signed_at
                  ? `ลงนามเมื่อ: ${formatThaiDate(contract.landlord_signed_at, true)}`
                  : 'รอการลงนาม'}
              </div>
            </div>
          </section>

          <section className="contract-integrity-strip">
            <div className="contract-integrity-row">
              <span className="contract-integrity-label">เลขที่เอกสารอ้างอิง:</span>
              <span className="contract-mono">{contract.contract_id}</span>
            </div>
            <div className="contract-integrity-row">
              <span className="contract-integrity-label">SHA-256 Integrity Hash:</span>
              <span className="contract-mono contract-hash-value">
                {contract.integrity_hash || 'จะถูกคำนวณและประทับเมื่อผู้ให้เช่าลงนามรับรองครบทั้งสองฝ่าย'}
              </span>
            </div>
          </section>

          <aside className="contract-legal-disclaimer" data-testid="legal-disclaimer">
            {LEGAL_DISCLAIMER_TEXT}
          </aside>

          <footer className="contract-page-footer">
            <span>{dorm.dorm_name} — เอกสารอ้างอิง {contract.contract_id}</span>
            <span>หน้า 2 / 2</span>
          </footer>
        </article>
      </div>
    </div>
  );
};
