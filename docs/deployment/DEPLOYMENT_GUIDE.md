# คู่มือการติดตั้งและเผยแพร่ระบบจริง (End-to-End Deployment Guide)

คู่มือนี้อธิบายขั้นตอนการนำระบบ **Dormitory Automated Contract Generation System (IS 662110063)** ขึ้นใช้งานจริงบนสภาพแวดล้อมคลาวด์ที่ใช้งานฟรี/ต้นทุนต่ำ ตั้งแต่ **Google Sheets + Google Apps Script** ไปจนถึง **GitHub Pages / Vercel** และการเชื่อม **LINE OA + Botnoi.AI**

---

## ขั้นตอนที่ 1: ติดตั้งฐานข้อมูล Google Sheets และ GAS Web App Middleware

1. สร้าง Google Sheets ใหม่ 1 ไฟล์ ตั้งชื่อว่า `DormContract_Database`
2. เปิดเมนู **Extensions -> Apps Script**
3. นำไฟล์จากโฟลเดอร์ `gas/` ของโครงงานไปวางในโปรเจกต์ Apps Script ให้ครบทุกไฟล์ (`appsscript.json`, `Setup.gs`, `Auth.gs`, `SheetsRepo.gs`, `DriveService.gs`, `PdpaService.gs`, `BotnoiWebhook.gs`, `Code.gs`) — สามารถเปิดดูรายละเอียดการเปิดใช้งาน `appsscript.json` manifest ใน `gas/README.md`
4. เลือกฟังก์ชัน **`setupSystem`** แล้วกด **Run** (กดอนุญาตสิทธิ์ OAuth ในครั้งแรก)
   - ระบบจะสร้างแท็บฐานข้อมูลทั้ง 5 แท็บ (`DormSettings`, `Rooms`, `Contracts`, `AuditLogs`, `TestPurgeLog`) พร้อมข้อมูลเริ่มต้น
   - ระบบจะสร้างโฟลเดอร์ Private Google Drive (`ID_Cards_Private` และ `Signed_PDFs_Private`) แบบ `PRIVATE / NONE`
   - ตั้งรหัสผ่านเริ่มต้นของ Admin (`admin` / `Admin@662110063`) — **แนะนำให้เปลี่ยนทันทีเมื่อขึ้นระบบจริง** ด้วยฟังก์ชัน `setAdminPassword("<รหัสผ่านใหม่ที่แข็งแรง>")`
5. กด **Deploy -> New deployment**
   - Type: **Web app**
   - Execute as: **Me (USER_DEPLOYING)**
   - Who has access: **Anyone (ANYONE_ANONYMOUS)** *(จำเป็นเพื่อให้เว็บแอปและ Botnoi เรียก Webhook ได้ โดยสิทธิ์ฝั่ง Admin ยังคงถูกป้องกันด้วย HMAC Session Token ที่คืนค่า `401` หากไม่ได้เข้าสู่ระบบ)*
6. คัดลอก **Web App URL** (ลงท้ายด้วย `/exec`) เก็บไว้

> **สำคัญ**: หากแก้ไขโค้ด `.gs` ในอนาคต ให้เลือก **Deploy -> Manage deployments -> Edit -> Version: New version -> Deploy** เพื่อรักษา URL เดิมไว้

---

## ขั้นตอนที่ 2: Build และ Deploy เว็บแอปพลิเคชัน (GitHub Pages หรือ Vercel)

### ทางเลือก A: GitHub Pages (อัตโนมัติผ่าน GitHub Actions)
1. ตรวจสอบไฟล์ `.github/workflows/deploy-pages.yml` (ซึ่งกำหนดให้รันการทดสอบ GAS, Integration Test 20 รอบ, Unit Test ของเว็บแอป และ Build `web/dist`)
2. เปิด GitHub Repository -> **Settings -> Pages -> Build and deployment -> Source: GitHub Actions**
3. Push โค้ดขึ้น branch `main` ระบบจะ Build และเผยแพร่อัตโนมัติที่ `https://<USERNAME>.github.io/<REPO_NAME>/`
4. เนื่องจาก `web/vite.config.ts` ตั้งค่า `base: './'` และใช้ `HashRouter` (`/#/contract/:token`, `/#/admin`) จึงทำงานบน Subpath ของ GitHub Pages ได้โดยไม่เกิด `404`

### ทางเลือก B: Vercel
1. เข้าสู่ Vercel -> **Add New Project** -> Import Repository
2. ตั้งค่า **Root Directory**: `web`
3. ตรวจสอบค่า Build & Output (ไฟล์ `web/vercel.json` ถูกตั้งค่าไว้แล้ว):
   - Build Command: `npm run build`
   - Output Directory: `dist`
4. กด **Deploy** จะได้ URL รูปแบบ `https://<PROJECT>.vercel.app`

---

## ขั้นตอนที่ 3: เชื่อมโยง URL ระหว่าง GAS, เว็บแอป, LINE OA และ Botnoi.AI

1. กลับไปที่ Apps Script Editor (`Setup.gs`) และรันฟังก์ชัน:
   - `setWebAppBaseUrl("https://<YOUR_DEPLOYED_WEB_APP_URL>")` *(ไม่ต้องมี `/` ปิดท้าย)*
   - `setGasWebAppUrl("https://<YOUR_GAS_EXEC_URL>")` *(เพื่อให้ลิงก์ลงนามแนบ `?gas=<encoded>` เปิดใช้งานได้อัตโนมัติจากทุกอุปกรณ์)*
   - `setLineChannelAccessToken("<LONG_LIVED_CHANNEL_ACCESS_TOKEN>")` *(หากใช้ Botnoi ผ่าน LINE Messaging API)*
   - `setAdminPassword("<รหัสผ่านผู้ดูแลใหม่>")` *(สำหรับใช้งานจริง)*
2. เปิดเว็บแอปที่ Deploy แล้ว -> เข้าหน้า `/#/admin/login` -> เข้าสู่ระบบ -> ไปที่แท็บ **"การเชื่อมต่อ GAS"**:
   - เปลี่ยนโหมดจาก `Demo Mode` เป็น **`Live GAS Mode`**
   - วาง **GAS Web App URL** (`/exec`)
   - กด **"ทดสอบการเชื่อมต่อ"** (ต้องขึ้นสถานะเชื่อมต่อสำเร็จจาก `?action=health` / `{ action: "health" }`)
3. ตั้งค่า **LINE OA Manager**, **LINE Developers Console** และ **Botnoi.AI SME Platform** ตามขั้นตอนใน `botnoi/SETUP_GUIDE.md`

---

## ขั้นตอนที่ 4: Smoke Test หลังติดตั้ง (Post-Deployment Verification)

รันการตรวจสอบต่อไปนี้ให้ครบก่อนเปิดให้ผู้ทดสอบใช้งาน:

- [ ] เปิด `https://<GAS_URL>?action=health` ในเบราว์เซอร์ ได้ `{ "ok": true, "service": "DormContractGAS", ... }`
- [ ] เปิด `https://<GAS_URL>?action=listAvailableRooms` ได้รายการห้องว่างตรงกับแท็บ `Rooms`
- [ ] เข้าหน้า `/#/admin` โดยไม่ล็อกอิน -> ต้องถูกส่งกลับไป `/#/admin/login`
- [ ] ล็อกอินด้วยรหัสผิด -> ปฏิเสธ `401`; ล็อกอินด้วยรหัสถูก -> เห็นรายการสัญญาและเลขบัตรประชาชนถูกปิดบังเป็น `1-XXXX-XXXXX-12-3`
- [ ] ส่งข้อมูลทดสอบ 1 รอบผ่าน Botnoi (หรือ Chatbot Simulator ที่เชื่อม Live GAS) -> เห็นแถวใหม่สถานะ `pending_tenant_sign` ในแท็บ `Contracts` และไฟล์รูปบัตรแบบ `PRIVATE` ใน Google Drive
- [ ] เปิดลิงก์ `/#/contract/<token>` บนสมาร์ตโฟน (และภายใน **LINE In-app Browser**) -> ลงนามผู้เช่าสำเร็จ
- [ ] ผู้ดูแลเปิดดูรูปบัตรประชาชน -> ตรวจแท็บ `AuditLogs` ว่ามี `VIEW_ID_CARD` -> ลงนามตอบรับ -> สถานะเป็น `completed` และมี `integrity_hash`
- [ ] ดาวน์โหลดไฟล์ PDF สัญญาเช่า 2 หน้า -> ตรวจสอบวรรณยุกต์ภาษาไทยและการตัดหน้า A4

---

## ขั้นตอนที่ 5: การแก้ไขปัญหาที่พบบ่อย (Troubleshooting)

| อาการที่พบ | สาเหตุที่เป็นไปได้ | วิธีแก้ไข |
| :--- | :--- | :--- |
| **CORS Error หรือ Failed to fetch ตอนเรียก GAS** | 1. ส่ง header `Content-Type: application/json` จากเบราว์เซอร์ ทำให้เกิด Preflight `OPTIONS` (ซึ่ง GAS ไม่รองรับ)<br>2. Deployment ตั้งค่า Access ไม่ใช่ `Anyone` | 1. ฝั่งเว็บแอป (`gasApi.ts`) ใช้ `POST` พร้อม `Content-Type: text/plain;charset=utf-8` และ `redirect: 'follow'` เท่านั้น<br>2. ตรวจ Deployment ให้เป็น `Who has access: Anyone` และ deploy เป็น **New version** |
| **Botnoi v6.46.0 ขึ้น error ตอน Test `Objects -> API`** | 1. ไม่ได้ต่อท้าย `&fmt=json` ใน URL<br>2. ใช้ชื่อพารามิเตอร์ผิดหรือไม่วางคีย์ `"contract_history": "<<contract_hist>>"` (`Type: JSON · Can Overwrite`, initial `{"init":true}`) เป็น key สุดท้ายของ POST Body หรือไม่ได้กด `Beautify` ก่อน `RUN API`<br>3. `mp_image` รีเซ็ตประวัติผิดพลาดหรือ `AI_Contract` ใส่ Markdown `**` ในสรุปข้อมูล<br>4. ลืมใส่ `action: "botnoiCreateContract"` หรือเลขบัตรทดสอบไม่ผ่าน mod-11 checksum | 1. ต่อท้าย `&fmt=json` ทุก Endpoint (`API_List_Rooms`, `API_Check_Status`, `API_Create_Contract`) เพื่อรับ Pure UTF-8 JSON<br>2. คัดลอก Body จาก `botnoi/webhook-contract.json` (วาง `"contract_history": "<<contract_hist>>"` ท้ายสุด) แล้วกด **`Beautify`** ก่อนทดสอบ `RUN API`<br>3. ตั้ง `mp_image` ส่งตรงเข้า `AI_Contract` (ไม่รีเซ็ตประวัติ) ใช้ `<<p_image_url>>` jump-to-step-13 และสรุปข้อมูลแบบ plain-text (ไม่มี `**`)<br>4. ตรวจว่า Response Status = `200` และ `Result == "Added"` |
| **ฟอนต์ภาษาไทยใน PDF เพี้ยน / เป็นสี่เหลี่ยม / สระลอย** | 1. `html2canvas` ทำงานก่อน Google Font `Sarabun` โหลดเสร็จ<br>2. เครือข่ายบล็อก Google Fonts | รอ `document.fonts.ready` ก่อนจับภาพ และตรวจสอบว่าเบราว์เซอร์เข้าถึง `fonts.googleapis.com` ได้ (แนะนำใช้ Chrome/Safari เวอร์ชันล่าสุด) |
| **ดาวน์โหลด PDF ใน LINE In-app Browser ไม่ได้** | ข้อจำกัดของ WebView ในแอป LINE บน iOS/Android บางรุ่น | เพิ่มพารามิเตอร์ `?openExternalBrowser=1` ท้ายลิงก์ (เช่น `https://host/?openExternalBrowser=1/#/contract/<token>`) หรือแนะนำผู้ใช้กดปุ่มจุดสามจุดมุมขวาบนแล้วเลือก **"เปิดในเบราว์เซอร์อื่น" (Safari / Chrome)** |
| **รูปบัตร ปชช. จาก LINE ไม่ปรากฏใน Google Drive** | ยังไม่ได้ตั้งค่า `LINE_CHANNEL_ACCESS_TOKEN` ใน Script Properties ของ GAS | รันฟังก์ชัน `setLineChannelAccessToken("<TOKEN>")` ใน `Setup.gs` และตรวจสอบว่า Channel Access Token เป็นแบบ Long-lived และยังไม่ถูก Revoke |
| **เข้า URL หน้า `/contract/:token` โดยตรงแล้วขึ้น 404** | โฮสต์ไม่รองรับ SPA History Fallback | ระบบนี้ใช้ `HashRouter` ดังนั้นลิงก์ต้องมี `/#/` เสมอ เช่น `https://<HOST>/#/contract/<token>` |
