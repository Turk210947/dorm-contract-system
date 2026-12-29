# ระบบรวบรวมข้อมูลผู้เช่าและออกสัญญาเช่าหอพักอัตโนมัติ (IS 662110063)

> **Thai Title:** การพัฒนาระบบรวบรวมข้อมูลผู้เช่าและออกสัญญาอัตโนมัติผ่านแชทบอทและเว็บแอปพลิเคชันสำหรับธุรกิจหอพัก  
> **English Title:** Development of Tenant Data Collection and Automated Contract Generation System via Chatbot and Web Application for Dormitory Management  
> **ผู้จัดทำ:** นาย นัฏฐวัฒน์ ถาดทอง (รหัสนักศึกษา 662110063) — หลักสูตรการจัดการสมัยใหม่และเทคโนโลยีสารสนเทศ (MMIT) วิทยาลัยศิลปะ สื่อ และเทคโนโลยี มหาวิทยาลัยเชียงใหม่

---

## ภาพรวมระบบ (System Overview)

ระบบนี้ออกแบบให้เชื่อมต่อครบวงจร 4 โมดูลเพื่อลดภาระงานเอกสารซ้ำซ้อน ลดข้อผิดพลาดจากการคัดลอกข้อมูล และคุ้มครองข้อมูลส่วนบุคคลตาม **พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA)** รวมถึงรองรับลายมือชื่ออิเล็กทรอนิกส์ตาม **พ.ร.บ. ว่าด้วยธุรกรรมทางอิเล็กทรอนิกส์ พ.ศ. 2544**:

1. **LINE OA + Botnoi Chatbot (`botnoi/`)** — ขอความยินยอม PDPA ก่อนเก็บข้อมูล รับข้อมูลผู้เช่าทีละขั้นตอน ตรวจเลขบัตรประชาชน 13 หลัก (Mod-11) รับรูปบัตรประชาชน และเรียก API สร้างสัญญา
2. **Google Apps Script API & Private Storage (`gas/`)** — เชื่อมต่อ Google Sheets 5 แท็บ (`DormSettings`, `Rooms`, `Contracts`, `AuditLogs`, `TestPurgeLog`), ดึงค่าเช่าจากตารางห้องพักจริง (ไม่เชื่อค่าจากฝั่งผู้ใช้), บันทึกรูปบัตรใน Google Drive แบบ `PRIVATE / NONE` เท่านั้น และคุ้มครอง Admin Endpoint ด้วย Salted SHA-256 + HMAC Session Token
3. **Web App — ตรวจสอบและลงนามผู้เช่า (`web/`)** — รองรับการใช้งานบนมือถือ (`390px`+) แสดงสัญญาเช่ามาตรฐาน 2 หน้า A4 (`Sarabun`) ยืนยันเจตนา และลงลายมือชื่อผ่าน HTML5 Canvas Signature Pad
4. **Web App — แดชบอร์ดผู้ดูแลและ PDF (`web/`)** — ปิดบังเลขบัตรประชาชนในรายการ (`1-XXXX-XXXXX-12-3`), เรียงตามสัญญาใกล้ครบกำหนดก่อน, เปิดดูรูปบัตรผ่าน GAS Proxy พร้อมบันทึก `VIEW_ID_CARD` Audit Log, ลงนามผู้ให้เช่าพร้อมคำนวณ **SHA-256 Integrity Hash**, ส่งออก PDF 2 หน้า, และระบบลบข้อมูลทดสอบ 30 วันพร้อม `TestPurgeLog`

---

## โครงสร้างโปรเจกต์ (Repository Structure)

```text
dorm-contract-system/
├── web/                              # React + Vite + TypeScript Web App (Vanilla CSS)
│   ├── src/types/contract.ts         # Shared TypeScript interfaces
│   ├── src/services/                 # apiClient, gasApi (POST text/plain), mockStore, seedData
│   ├── src/utils/                    # pdpa, date (พ.ศ.), validation, pdfGenerator (jsPDF)
│   ├── src/components/               # AppLayout, StatusBadge, IdCardViewer, SignaturePad, ContractDocument
│   ├── src/pages/                    # HomePage, ChatbotSimulatorPage, TenantContractPage, AdminLoginPage, AdminDashboardPage
│   └── src/__tests__/                # Vitest unit & integration tests
├── gas/                              # Google Apps Script Web API Middleware & Node VM Tests
│   ├── *.gs, appsscript.json         # Backend logic (5 tabs, Auth, Drive Private, PDPA, BotnoiWebhook)
│   ├── README.md                     # คู่มือติดตั้ง Apps Script ทีละขั้นตอน
│   └── tests/gasLogic.test.mjs       # Node 22 built-in test runner
├── botnoi/                           # Botnoi SME Platform v6.46.0 & LINE OA Blueprint
│   ├── botnoi-project-blueprint.json # Unified AI_* Architecture v6.46.0 (4 AI_*, 3 API_*, 5 QRP_*, 2 FX_*, RM_dorm_main, mp_image)
│   ├── line-flex-templates.json      # LINE Flex Message JSONs
│   ├── webhook-contract.json         # API request/response contract (&fmt=json, loose-JSON, contract_hist)
│   └── SETUP_GUIDE.md                # คู่มือตั้งค่า LINE OA + Botnoi Console v6.46.0
├── deliverables/                     # ชุดเอกสารและผลทดสอบสอบจบ IS 662110063 (สร้างและเก็บไว้ในเครื่อง Local — อยู่ใน .gitignore)
│   ├── diagrams/                     # แผนภาพ 6 ชุด (.mmd/.svg/.png ≥2400px: Use-Case, 2 Swimlanes, 5-Layer Botnoi, Arch, ER)
│   ├── report/                       # เล่มรายงาน 5 บท (.md/.docx) & ไฟล์ประเมินผลผูกสูตร (.xlsx)
│   ├── slides/                       # สไลด์สอบจบ 19 หน้า (.pptx) & บทพูด/Q&A (.md)
│   ├── screenshots/                  # ภาพหน้าจอระบบจริง 7 ภาพ (01–07)
│   └── test-results/                 # ผลทดสอบอัตโนมัติ (GAS 11/11, Integration 20/20, Web 29/29, Botnoi 6/6 PASS), Live E2E JSON, rm_dorm_main.png, ตัวอย่าง PDF TC-09
├── docs/
│   ├── architecture/system-diagrams.md  # Mermaid diagrams (Architecture, DFD, ER, Sequence, PDPA)
│   ├── deployment/DEPLOYMENT_GUIDE.md   # คู่มือ Deploy ครบวงจร (GAS + GitHub Pages/Vercel + LINE)
│   └── is-evaluation/                   # ชุดทดสอบและประเมินผลตาม Proposal 8.1.4
└── .github/workflows/deploy-pages.yml   # CI Test + Deploy web/dist to GitHub Pages
```

---

## เริ่มต้นใช้งานอย่างรวดเร็ว (Quick Start)

### 1. รันเว็บแอปพลิเคชัน (Demo Mode พร้อมใช้งานทันที)

```bash
cd web
npm install
npm run dev
```

เปิดเบราว์เซอร์ที่ URL ที่ Vite แสดง (รองรับทั้ง **Demo Mode** ด้วยข้อมูลจำลอง 8 ห้องพักและ 4 สัญญา และ **Live GAS Mode** โดยตั้งค่าที่แท็บ *การเชื่อมต่อ GAS* ในแดชบอร์ดผู้ดูแล หรือแนบพารามิเตอร์ `?gas=<encoded_exec_url>` ในลิงก์ลงนามเพื่อให้เชื่อมต่ออัตโนมัติ พร้อมป้ายสถานะ `Live GAS` / `Demo Mode` แบบ reactive บนแถบส่วนหัว)

- **บัญชีผู้ดูแลสำหรับ Demo Mode:**
  - Username: `admin`
  - Password: `Admin@662110063`
  - *(ตรวจสอบด้วย Salted SHA-256 hash — เปลี่ยนรหัสผ่านในระบบจริงผ่าน `setAdminPassword()` ใน GAS `Setup.gs`)*
- **เส้นทางสำคัญ (HashRouter):**
  - `#/` — หน้าหลักและภาพรวม 4 โมดูล
  - `#/simulator` — จำลองแชทบอท LINE OA + Botnoi แบบอินเทอร์แอกทีฟ (มีปุ่ม Quick Fill)
  - `#/contract/demo-token-201` — ตัวอย่างหน้าตรวจสอบและลงนามสำหรับผู้เช่า
  - `#/admin/login` & `#/admin` — แดชบอร์ดผู้ดูแลหอพัก

### 2. รันชุดทดสอบทั้งหมด (Automated Verification)

```bash
# ทดสอบ Google Apps Script Logic (Node 22+ built-in runner: 11/11 PASS)
node --test gas/tests/gasLogic.test.mjs

# ทดสอบ Integration 20 กรณีผู้เช่า (20/20 [320/320] PASS; Data Accuracy >= 95%, Process Success >= 90%)
node docs/is-evaluation/integration-test-runner.mjs

# ทดสอบและ Build เว็บแอปพลิเคชัน (Vitest 29/29 + tsc + vite build)
cd web
npm test -- --run
npm run build
```

> **Live Botnoi E2E:** ผ่านครบ **6/6 PASS** (`contract_hist` `Type: JSON · Can Overwrite` + `mp_image` -> `AI_Contract` jump-to-step-13 + plain-text no-`**` summary rule) — รายละเอียดบันทึกไว้ใน `deliverables/test-results/` และภาพหน้าจอ `01–07` ใน `deliverables/screenshots/`.

---

## เอกสารอ้างอิงและคู่มือเพิ่มเติม

- **คู่มือติดตั้ง Google Apps Script Backend:** [`gas/README.md`](gas/README.md)
- **คู่มือตั้งค่า LINE OA & Botnoi SME Platform:** [`botnoi/SETUP_GUIDE.md`](botnoi/SETUP_GUIDE.md)
- **คู่มือ Deploy ระบบขึ้นใช้งานจริง:** [`docs/deployment/DEPLOYMENT_GUIDE.md`](docs/deployment/DEPLOYMENT_GUIDE.md)
- **แผนภาพสถาปัตยกรรมและฐานข้อมูล:** [`docs/architecture/system-diagrams.md`](docs/architecture/system-diagrams.md)
- **ชุดประเมินผลโครงงาน IS (Proposal 8.1.4):** [`docs/is-evaluation/`](docs/is-evaluation/)

---

> **หมายเหตุทางกฎหมาย (Proposal 8.1.3):** ระบบนี้ทำหน้าที่นำข้อมูลเข้าสู่เทมเพลตสัญญาเช่าที่พักอาศัยมาตรฐานเท่านั้น ไม่ได้เป็นการให้คำปรึกษาทางกฎหมาย เจ้าของหอพักหรือผู้ใช้งานควรให้ผู้เชี่ยวชาญตรวจสอบเนื้อหาสัญญาก่อนนำไปใช้จริง
