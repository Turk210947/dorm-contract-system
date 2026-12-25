# Google Apps Script Backend — ระบบออกสัญญาเช่าหอพักอัตโนมัติ (IS 662110063)

คู่มือการติดตั้งและ Deploy **Google Apps Script (GAS) Web API Middleware** สำหรับเชื่อมโยงระหว่าง **Botnoi SME Platform (`console.botnoi.ai`) / เว็บแอปพลิเคชัน React** กับฐานข้อมูล **Google Sheets (5 แท็บ)** และพื้นที่จัดเก็บแบบส่วนตัว **Private Google Drive Vault**

---

## โครงสร้างไฟล์ในโฟลเดอร์ `gas/`

| ไฟล์ | หน้าที่หลัก |
|---|---|
| `appsscript.json` | Manifest กำหนด Runtime V8, TimeZone `Asia/Bangkok`, Web App (`executeAs: USER_DEPLOYING`, `access: ANYONE_ANONYMOUS`), และ OAuth Scopes |
| `Setup.gs` | ฟังก์ชัน `setupSystem()` สร้าง 5 แท็บอัตโนมัติ Seed ข้อมูลหอพักและ 8 ห้องพัก สร้าง Private Drive Folders และตั้งค่า Script Properties |
| `Auth.gs` | Salted SHA-256 + Constant-time equality และ HMAC-SHA256 Session Token (อายุ 8 ชั่วโมง) สำหรับระบบ Admin |
| `SheetsRepo.gs` | จัดการอ่าน/เขียน Google Sheets ทั้ง 5 แท็บ พร้อมจัดรูปแบบ Text (`@`) ป้องกันเลขศูนย์นำหน้าหาย |
| `DriveService.gs` | ดาวน์โหลดและบันทึกรูปบัตรประชาชนจาก Botnoi URL / LINE Content API / Base64 ลง Private Drive (`Access.PRIVATE`, `Permission.NONE`) |
| `PdpaService.gs` | ตรวจเลขบัตร ปชช. mod-11, Masking (`1-XXXX-XXXXX-12-3`), Audit Log, SHA-256 Integrity Hash และระบบลบข้อมูลทดสอบ (`purgeTestData`) |
| `BotnoiWebhook.gs` | Endpoint รับข้อมูลจาก Botnoi (`Result: "Added"`) ดึงราคาห้องจากแท็บ `Rooms` เสมอ และเช็คสถานะสัญญา |
| `Code.gs` | Web App Router (`doGet` / `doPost`) ป้องกันทุก Admin Action ด้วย `requireAdmin(sessionToken)` -> `401` |
| `tests/gasLogic.test.mjs` | ชุดทดสอบ Unit/Integration ด้วย Node.js 22 (`node:test`) พร้อม Mock Services |

---

## ขั้นตอนที่ 1: สร้าง Google Sheets และวางโค้ดใน Apps Script

1. เปิด [Google Sheets](https://sheets.google.com) และสร้างสเปรดชีตใหม่ ตั้งชื่อเช่น `DormContract_Database_IS662110063`
2. ไปที่เมนู **Extensions (ส่วนขยาย) -> Apps Script**
3. ในหน้าต่าง Apps Script Editor:
   - เปิด **Project Settings (การตั้งค่าโปรเจกต์)** -> ติ๊กเลือก **Show "appsscript.json" manifest file in editor**
   - กลับไปที่ **Editor** แล้วคัดลอกเนื้อหาจากไฟล์ `gas/appsscript.json` ทับไฟล์ `appsscript.json`
4. สร้างไฟล์ Script (`.gs`) ทั้ง 7 ไฟล์ในโปรเจกต์และวางโค้ดให้ตรงชื่อ:
   - `Setup.gs`
   - `Auth.gs`
   - `SheetsRepo.gs`
   - `DriveService.gs`
   - `PdpaService.gs`
   - `BotnoiWebhook.gs`
   - `Code.gs`
   *(ลบไฟล์ `Code.gs` เดิมก่อนวางโค้ดใหม่)*
5. กด **Save (Ctrl+S / Cmd+S)**

---

## ขั้นตอนที่ 2: รันฟังก์ชัน `setupSystem()` ครั้งแรก

1. เลือกไฟล์ `Setup.gs` และเลือกฟังก์ชัน **`setupSystem`** จากดรอปดาวน์ด้านบน
2. กด **Run**
3. เมื่อระบบขอสิทธิ์ OAuth (Google Sheets, Google Drive, External Request) ให้กด **Review permissions -> เลือกบัญชี Google ของผู้ดูแล -> Advanced -> Go to project -> Allow**
4. ตรวจสอบผลลัพธ์:
   - ใน Google Sheets จะมี **5 แท็บ** ถูกสร้างขึ้นอัตโนมัติ:
     1. `DormSettings` (ข้อมูลหอพักบ้านพุทธรักษา เชียงใหม่)
     2. `Rooms` (ห้องพัก 8 ห้อง: `101`, `102`, `201`, `202`, `203`, `301`, `302`, `303`)
     3. `Contracts` (ตารางเก็บสัญญาเช่า 35 คอลัมน์)
     4. `AuditLogs` (บันทึกเหตุการณ์การใช้งานและการเข้าดูรูปบัตร ปชช.)
     5. `TestPurgeLog` (หลักฐานการลบข้อมูลทดสอบตามนโยบาย PDPA)
   - ใน Google Drive จะมีโฟลเดอร์ส่วนตัว:
     - `DormContract_Private_Vault/ID_Cards_Private`
     - `DormContract_Private_Vault/Signed_PDFs_Private`
     - ทุกโฟลเดอร์และไฟล์ตั้งค่าเป็น **Private (เฉพาะเจ้าของบัญชีเท่านั้น)**
   - บัญชีผู้ดูแลเริ่มต้น (สำหรับทดสอบ):
     - Username: `admin`
     - Password: `Admin@662110063` *(เก็บเป็น Salted SHA-256 hash ใน Script Properties)*

> **สำคัญ (ก่อนใช้งานจริง):** แนะนำให้เปลี่ยนรหัสผ่าน Admin ทันที โดยเรียกฟังก์ชัน `setAdminPassword("รหัสผ่านใหม่ที่แข็งแรง")` จาก Editor และลบข้อความรหัสผ่านออกจากโค้ดหลังรันเสร็จ

---

## ขั้นตอนที่ 3: Deploy เป็น Web App

1. กดปุ่ม **Deploy -> New deployment**
2. เลือกประเภทเป็น **Web app**
3. ตั้งค่าดังนี้:
   - **Description:** `DormContractGAS v1.0.0`
   - **Execute as:** `Me` (`USER_DEPLOYING` — เพื่อให้สคริปต์เข้าถึง Private Drive Vault และ Google Sheets แทนผู้เช่าได้โดยไม่ต้องเปิดแชร์ไฟล์)
   - **Who has access:** `Anyone` (`ANYONE_ANONYMOUS` — เพื่อให้เว็บแอปและ Botnoi เรียก Webhook ได้โดยไม่ติดหน้า Login ของ Google)
4. กด **Deploy** แล้วคัดลอก **Web app URL** (`https://script.google.com/macros/s/.../exec`)
5. ทดสอบเปิด URL ในเบราว์เซอร์โดยต่อท้าย `?action=health` จะต้องเห็น:
   ```json
   { "ok": true, "service": "DormContractGAS", "version": "1.0.0", "timestamp": "..." }
   ```

> **หมายเหตุเมื่อแก้ไขโค้ดภายหลัง:** ทุกครั้งที่แก้โค้ด ต้องกด **Deploy -> Manage deployments -> Edit (ดินสอ) -> Version: New version -> Deploy** URL เดิมจึงจะใช้โค้ดเวอร์ชันใหม่

---

## ขั้นตอนที่ 4: ตั้งค่าเชื่อมโยง Web App และ LINE OA / Botnoi

### 4.1 ตั้งค่า URL หน้าเว็บลงนาม (`WEB_APP_BASE_URL`)
รันฟังก์ชันใน `Setup.gs` (หรือแก้ใน Project Settings -> Script Properties):
```javascript
setWebAppBaseUrl("https://your-username.github.io/dorm-contract-system");
```
*(หากใช้ Vercel ให้ใส่ URL Vercel แทน)* ลิงก์ลงนามที่ส่งกลับไป Botnoi จะอยู่ในรูปแบบ:
`https://.../dorm-contract-system/#/contract/<contract_token>`

### 4.2 ตั้งค่า LINE Channel Access Token (กรณีรับรูปบัตรจาก LINE Content API)
```javascript
setLineChannelAccessToken("YOUR_LINE_CHANNEL_ACCESS_TOKEN");
```

### 4.3 ตั้งค่า Webhook Secret (ตัวเลือกเสริมด้านความปลอดภัย)
ระบบจะสร้าง `BOTNOI_WEBHOOK_SECRET` ให้อัตโนมัติใน **Project Settings -> Script Properties**:
- หาก Botnoi ส่งฟิลด์ `webhook_secret` ใน JSON body หรือ query string `?webhook_secret=...` ระบบจะตรวจสอบแบบ Constant-time
- หากต้องการ **บังคับ** ให้ทุกคำขอสร้างสัญญาจาก Webhook ต้องมี `webhook_secret` ให้เพิ่ม Script Property ชื่อ `REQUIRE_WEBHOOK_SECRET` ค่า `true`

### 4.4 เชื่อมต่อกับหน้าเว็บ React
1. เปิดหน้า **Admin Dashboard -> แท็บ "การเชื่อมต่อ GAS"**
2. สลับโหมดเป็น **Live GAS Backend**
3. วาง **Web app URL** แล้วกด **ทดสอบการเชื่อมต่อ** (หน้าเว็บส่ง `POST` แบบ `Content-Type: text/plain;charset=utf-8` เพื่อเลี่ยง CORS preflight)

### 4.5 เชื่อมต่อกับ Botnoi SME Platform (`console.botnoi.ai`)
- `Api_เช็คห้องว่าง` (GET): `https://script.google.com/macros/s/.../exec?action=listAvailableRooms`
- `Api_เช็คสถานะสัญญา` (GET): `https://script.google.com/macros/s/.../exec?action=checkContractStatus&line_user_id=<<user_id>>`
- `Api_สร้างสัญญาเช่า` (POST): `https://script.google.com/macros/s/.../exec` (ส่ง JSON body ตามคู่มือ `botnoi/SETUP_GUIDE.md`)
  - Response จะเป็น **Flat top-level JSON** ที่มี `"Result": "Added"`, `"contract_id"`, `"contract_url"`, `"room_number"`, `"monthly_rent"`, `"security_deposit"`, `"start_date"`, `"end_date"`, `"reply_text"` สามารถอ้างอิงใน Botnoi Flex Message ด้วย `<<Api_สร้างสัญญาเช่า.contract_url>>` ได้ทันที

---

## ขั้นตอนที่ 5 (ทางเลือก): ตั้งเวลาลบข้อมูลทดสอบอัตโนมัติ (PDPA 30-Day Trigger)

1. ใน Apps Script Editor ไปที่เมนู **Triggers (ไอคอนนาฬิกา)** -> **Add Trigger**
2. เลือกฟังก์ชัน **`runScheduledPurgeTestData`**
3. Event source: **Time-driven** -> **Day timer** -> เลือกช่วงเวลาเช่น `02:00 - 03:00`
4. กด **Save** ระบบจะตรวจสอบแถวที่ `is_test_data = TRUE` และมีอายุเกิน 30 วัน ย้ายไฟล์ใน Private Drive ลงถังขยะ ลบแถวข้อมูล และบันทึกหลักฐานในแท็บ `TestPurgeLog` กับ `AuditLogs` อัตโนมัติ

---

## ขั้นตอนที่ 6 (ทางเลือก): การจัดการด้วย `clasp` CLI

```bash
npm install -g @google/clasp
clasp login
clasp create --type sheets --title "DormContract_Database_IS662110063" --rootDir ./gas
clasp push
```

---

## การรันชุดทดสอบอัตโนมัติ (Local Verification)

ทดสอบโค้ด `.gs` ทั้งหมดด้วย Node.js 22 (ไม่ต้องติดตั้งแพ็กเกจเพิ่ม):

```bash
node --test gas/tests/gasLogic.test.mjs
```
