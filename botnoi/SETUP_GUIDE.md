# คู่มือการตั้งค่า LINE OA และ Botnoi.AI SME Platform (`console.botnoi.ai`)

เอกสารนี้เป็นคู่มือปฏิบัติการสำหรับผู้ดูแลระบบในการเชื่อมต่อ **LINE Official Account (LINE OA)** เข้ากับ **Botnoi.AI SME Platform** และ **Google Apps Script (GAS) Web App Middleware** ของโครงงาน IS 662110063: *การพัฒนาระบบรวบรวมข้อมูลผู้เช่าและออกสัญญาอัตโนมัติผ่านแชทบอทและเว็บแอปพลิเคชันสำหรับธุรกิจหอพัก*

> **หมายเหตุสำคัญเรื่องแพ็กเกจ Botnoi.AI**
> - แพ็กเกจ **Free** ของ Botnoi.AI รองรับการสร้าง Intent, Parameter, Quick Reply, Flex Message, Rich Menu และ Dialogue เบื้องต้นสำหรับการออกแบบและทดสอบโฟลว์สนทนา
> - ฟีเจอร์ **`Objects -> API` (External API Integration)** สำหรับยิง `GET`/`POST` ไปยัง GAS Web App จริง ต้องใช้งานบน **แพ็กเกจ SME (999 บาท/เดือน)** หรือแพ็กเกจที่เปิดสิทธิ์เรียกใช้ API ภายนอกบน `https://console.botnoi.ai` (หากอยู่ในระหว่างพัฒนาโดยยังไม่สมัครแพ็กเกจ สามารถใช้หน้า **Chatbot Simulator** บนเว็บแอปพลิเคชันซึ่งทำงานตามโฟลว์ `DL_ทำสัญญาเช่าหอพัก` แบบเดียวกันได้ทันที)

---

## ส่วนที่ 1: เตรียมข้อมูลที่ต้องใช้ก่อนเริ่มตั้งค่า

1. **GAS Web App URL** ที่ Deploy แล้วจากคู่มือ `gas/README.md` (ลงท้ายด้วย `/exec`):
   `https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec`
2. **Web App Base URL** ที่ Deploy แล้ว (GitHub Pages หรือ Vercel เป็น `https://...`):
   `https://<YOUR_DOMAIN>` (ต้องตั้งค่าใน Script Property `WEB_APP_BASE_URL` ของ GAS ให้ตรงกัน)
3. **LINE Official Account** และสิทธิ์แอดมินบน LINE OA Manager / LINE Developers Console
4. บัญชีผู้ใช้งานบน **`https://console.botnoi.ai`**
5. ไฟล์อ้างอิงในโฟลเดอร์นี้:
   - `botnoi/botnoi-project-blueprint.json` — พิมพ์เขียว Intent, Parameter, Rich Menu และ Dialogue 14 โหนด
   - `botnoi/line-flex-templates.json` — โค้ด JSON สำหรับ LINE Flex Message ทั้ง 3 การ์ด
   - `botnoi/webhook-contract.json` — สเปก URL, Method, Headers, Body และตัวอย่าง JSON Response

---

## ส่วนที่ 2: การตั้งค่า LINE OA Manager และ LINE Developers Console

1. เข้าสู่ **LINE OA Manager** (`https://manager.line.biz`) เลือกบัญชีหอพัก (เช่น *หอพักบ้านพุทธรักษา เชียงใหม่*)
2. ไปที่ **Settings -> Messaging API** แล้วกด **Enable Messaging API** (ผูกกับ Provider ที่สร้างไว้)
3. ไปที่ **Settings -> Response settings**:
   - **Response mode**: เลือก `Bot`
   - **Auto-response messages**: เลือก `Disabled` (ปิดเพื่อไม่ให้ข้อความอัตโนมัติซ้อนกับ Botnoi)
   - **Greeting messages**: เลือก `Disabled` (ให้ Intent `In_ทักทาย` หรือ Rich Menu ของ Botnoi เป็นผู้ต้อนรับแทน)
   - **Webhooks**: เลือก `Enabled`
4. เปิด **LINE Developers Console** (`https://developers.line.biz/console`) เลือก Messaging API Channel ของหอพัก:
   - แท็บ **Basic settings**: คัดลอก **Channel secret**
   - แท็บ **Messaging API**: กด **Issue** ที่หัวข้อ **Channel access token (long-lived)** และคัดลอกเก็บไว้
   - นำ **Channel access token** ไปบันทึกไว้ใน GAS ด้วยฟังก์ชัน `setLineChannelAccessToken("<TOKEN>")` ใน `Setup.gs` (จำเป็นสำหรับการดาวน์โหลดรูปถ่ายบัตรประชาชนจาก LINE Content API ไปเก็บใน Private Google Drive)
5. ในแพลตฟอร์ม **Botnoi.AI** (`https://console.botnoi.ai`) สร้างบอทใหม่ -> เมนู **Channels / Integrations -> LINE** -> กรอก **Channel secret** และ **Channel access token** เพื่อผูกบัญชี
6. คัดลอก **Webhook URL** ที่ Botnoi สร้างให้ กลับไปวางใน LINE Developers Console -> แท็บ **Messaging API -> Webhook settings -> Webhook URL** แล้วกด **Verify** และเปิดสวิตช์ **Use webhook** เป็น ON

---

## ส่วนที่ 3: การตั้งค่า API Objects (`Objects -> API`)

ตั้งค่า API เป็นลำดับแรก เพื่อให้สามารถนำไปเลือกใช้ใน Intent และ Dialogue ได้ทันที

### 3.1 `Api_เช็คห้องว่าง`
- **Name**: `Api_เช็คห้องว่าง`
- **Method**: `GET`
- **URL**: `https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec?action=listAvailableRooms`
- **Header**: `Accept: application/json`
- กดปุ่ม **Test / Verify** และตรวจว่า **Status Code = `200`** และเห็นฟิลด์ `reply_text` ในผลลัพธ์ JSON

### 3.2 `Api_สร้างสัญญาเช่า`
- **Name**: `Api_สร้างสัญญาเช่า`
- **Method**: `POST`
- **URL**: `https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec`
- **Header**: `Content-Type: application/json`
- **Body (JSON)** — คัดลอกวางได้ทันที (แทนที่ `<BOTNOI_WEBHOOK_SECRET>` หากเปิดใช้งาน):
```json
{
  "action": "botnoiCreateContract",
  "webhook_secret": "<BOTNOI_WEBHOOK_SECRET>",
  "payload": {
    "pdpa_consent": "<<p_pdpa_consent>>",
    "line_user_id": "<<user_id>>",
    "prefix": "<<p_prefix>>",
    "full_name": "<<p_full_name>>",
    "national_id": "<<p_national_id>>",
    "phone": "<<p_phone>>",
    "email": "<<p_email>>",
    "registered_address": "<<p_registered_address>>",
    "emergency_name": "<<p_emergency_name>>",
    "emergency_phone": "<<p_emergency_phone>>",
    "room_number": "<<p_room_number>>",
    "lease_months": "<<p_lease_months>>",
    "start_date": "<<p_start_date>>",
    "id_card_image_url": "<<p_id_card_image>>",
    "is_test_data": true
  }
}
```
- **หมายเหตุการตรวจสอบ API**:
  - ใช้ข้อมูลทดสอบที่มีเลขบัตรประชาชนผ่าน **mod-11 checksum** (ดูตัวอย่างจาก `docs/is-evaluation/integration-test-dataset.json`)
  - ตรวจว่า **Status Code = `200`** และ JSON ระดับบนสุดมี `Result: "Added"`, `ok: true`, `contract_id`, `contract_token`, `contract_url`, `room_number`, `monthly_rent`, `security_deposit`, `start_date`, `end_date`, `reply_text`
  - **ห้าม** ส่งค่าเช่าหรือเงินประกันจากฝั่งบอท เนื่องจาก GAS ดึงอัตราจากแท็บ `Rooms` โดยตรงเพื่อป้องกันการปลอมแปลงราคา
  - เมื่อเปิดใช้งานจริงหลังจบการประเมิน IS ให้เปลี่ยน `"is_test_data": false`

### 3.3 `Api_เช็คสถานะสัญญา`
- **Name**: `Api_เช็คสถานะสัญญา`
- **Method**: `GET`
- **URL**: `https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec?action=checkContractStatus&line_user_id=<<user_id>>`
- **Header**: `Accept: application/json`
- ตรวจว่า **Status Code = `200`** และเห็นฟิลด์ `reply_text`

---

## ส่วนที่ 4: การสร้าง Parameters (`Train Bot -> Parameters`)

สร้าง Parameter ทั้ง 14 ตัวให้ชื่อตรงกันทุกตัวอักษร:

| Parameter Name | ประเภท | ตัวอย่าง | หมายเหตุ |
| :--- | :--- | :--- | :--- |
| `p_pdpa_consent` | Text | `ยินยอม` | ค่าที่รับ: `ยินยอม` / `ไม่ยินยอม` |
| `p_prefix` | Text | `นาย` | ค่าที่รับ: `นาย` / `นาง` / `นางสาว` |
| `p_full_name` | Text | `กิตติพงศ์ ใจดี` | ชื่อ-นามสกุลจริงไม่มีคำนำหน้า |
| `p_national_id` | Text | `1100700123455` | ตรวจสอบ mod-11 ซ้ำที่ GAS |
| `p_phone` | Text | `0812345678` | เบอร์ 9-10 หลักขึ้นต้น `0` |
| `p_email` | Text | `user@example.com` | อีเมลหรือ `-` |
| `p_registered_address` | Text | `123/4 ต.สุเทพ...` | ที่อยู่ตามทะเบียนบ้าน |
| `p_emergency_name` | Text | `สมศักดิ์ ใจดี` | ผู้ติดต่อฉุกเฉิน |
| `p_emergency_phone` | Text | `0898765432` | เบอร์ผู้ติดต่อฉุกเฉิน |
| `p_room_number` | Text | `201` | หมายเลขห้องว่าง 3 หลัก |
| `p_lease_months` | Number | `12` | `6` หรือ `12` เดือน |
| `p_start_date` | Text | `2027-01-01` | รูปแบบ `YYYY-MM-DD` (ค.ศ.) |
| `p_id_card_image` | Image / URL | URL หรือ message_id | บันทึกลง Private Drive เท่านั้น |
| `p_confirm_submit` | Text | `ยืนยันข้อมูล` | ค่าที่รับ: `ยืนยันข้อมูล` / `แก้ไขข้อมูล` |

---

## ส่วนที่ 5: การสร้าง Objects (Quick Reply, Flex Message, Rich Menu)

### 5.1 Quick Reply (`Objects -> Quick Reply`)
สร้างทั้ง 4 ชุด:
1. `QR_ความยินยอม_PDPA` -> ปุ่ม `ยินยอม`, `ไม่ยินยอม`
2. `QR_คำนำหน้าชื่อ` -> ปุ่ม `นาย`, `นาง`, `นางสาว`
3. `QR_ระยะเวลาเช่า` -> ปุ่ม `6 เดือน` (ส่งค่า `6`), `12 เดือน` (ส่งค่า `12`)
4. `QR_ยืนยันข้อมูล` -> ปุ่ม `ยืนยันข้อมูล`, `แก้ไขข้อมูล`

### 5.2 Flex Message (`Objects -> Flex Message`)
เปิดไฟล์ `botnoi/line-flex-templates.json` แล้วคัดลอกเฉพาะส่วน `"contents": { "type": "bubble", ... }` ของแต่ละออบเจกต์ไปวางในตัวแก้ไข Flex Message บน `console.botnoi.ai`:
1. `FM_ขอความยินยอม_PDPA` — แสดงวัตถุประสงค์และมาตรการคุ้มครอง PDPA 4 ด้าน พร้อมปุ่ม `ไม่ยินยอม` / `ยินยอม`
2. `FM_สรุปข้อมูลก่อนสร้างสัญญา` — แสดงค่า `<<p_*>>` ให้ผู้เช่าตรวจสอบก่อนกดยืนยัน
3. `FM_ลิงก์ลงนามสัญญาเช่า` — แสดง `<<Api_สร้างสัญญาเช่า.contract_id>>`, `room_number`, `monthly_rent`, `security_deposit`, `start_date`, `end_date` และปุ่มเปิด URI `<<Api_สร้างสัญญาเช่า.contract_url>>`

> **เคล็ดลับ**: บน LINE Messaging API ปุ่ม `uri` ต้องได้รับ URL รูปแบบ `https://...` หลัง Botnoi แทนค่าตัวแปร หากตัวแก้ไข Flex แจ้งเตือนตอนบันทึกเกี่ยวกับ `<<Api_สร้างสัญญาเช่า.contract_url>>` ให้ตรวจสอบว่ากรอกเป็นตัวแปร API ที่สร้างไว้ในส่วนที่ 3 แล้ว

### 5.3 Rich Menu (`Objects -> Rich Menu`)
- ชื่อ: `RM_เมนูหลักหอพัก`
- ขนาดภาพพื้นหลัง: **`2500 × 1686` พิกเซล** (PNG หรือ JPG ขนาดไม่เกิน 1 MB)
- โครงสร้างตาราง **2×2**:
  - **ซ้ายบน** `(0, 0, 1250×843)`: **เริ่มทำสัญญาเช่า** -> Message Text: `เริ่มทำสัญญาเช่า`
  - **ขวาบน** `(1250, 0, 1250×843)`: **เช็คห้องว่าง** -> Message Text: `เช็คห้องว่าง`
  - **ซ้ายล่าง** `(0, 843, 1250×843)`: **ตรวจสอบสถานะสัญญา** -> Message Text: `ตรวจสอบสถานะสัญญา`
  - **ขวาล่าง** `(1250, 843, 1250×843)`: **ติดต่อผู้ดูแล** -> Message Text: `ติดต่อผู้ดูแล`
- ตั้งค่าเป็น Default Rich Menu สำหรับผู้ใช้ทุกคน

---

## ส่วนที่ 6: การสร้าง Intents (`Train Bot -> Intent`)

เลือกโหมด **Rulebase -> String Matching** แล้วเพิ่ม Expected Phrases (Sentences และ Keywords) ตามตารางด้านล่าง (ดูรายการประโยคฉบับเต็มใน `botnoi/botnoi-project-blueprint.json`):

| Intent Name | ตัวอย่าง Keywords | การตอบกลับ (Response) |
| :--- | :--- | :--- |
| `In_ทักทาย` | `สวัสดี`, `หวัดดี`, `เมนู`, `hello` | ข้อความต้อนรับ + แสดง `RM_เมนูหลักหอพัก` |
| `In_เริ่มทำสัญญาเช่า` | `ทำสัญญา`, `สัญญาเช่า`, `เช่าห้อง`, `เริ่มทำสัญญา` | เรียก Dialogue `DL_ทำสัญญาเช่าหอพัก` |
| `In_เช็คห้องว่าง` | `ห้องว่าง`, `ว่างไหม`, `ราคาห้อง`, `ค่าเช่า` | เรียก `Api_เช็คห้องว่าง` -> ตอบ `<<Api_เช็คห้องว่าง.reply_text>>` |
| `In_เช็คสถานะสัญญา` | `เช็คสถานะ`, `สถานะสัญญา`, `ลิงก์สัญญา` | เรียก `Api_เช็คสถานะสัญญา` -> ตอบ `<<Api_เช็คสถานะสัญญา.reply_text>>` |
| `In_ติดต่อผู้ดูแล` | `ติดต่อผู้ดูแล`, `แอดมิน`, `เบอร์โทร`, `เจ้าของหอ` | แสดงเบอร์โทร เวลาทำการ และที่อยู่หอพัก |

---

## ส่วนที่ 7: การสร้าง Dialogue (`Objects -> Dialogue -> DL_ทำสัญญาเช่าหอพัก`)

สร้าง 14 โหนดเรียงตามลำดับใน `botnoi/botnoi-project-blueprint.json` โดยตั้งค่า **ขั้นตอนถัดไป -> เพิ่มเงื่อนไขใหม่** ด้วยเงื่อนไข `Match`, `RegEx` และ `Entities`:

1. `N01_ขอความยินยอม_PDPA` -> ส่ง `FM_ขอความยินยอม_PDPA` + `QR_ความยินยอม_PDPA` (`p_pdpa_consent`)
   - `Match`: `ยินยอม` -> ไป `N02_คำนำหน้าชื่อ`
   - `Match`: `ไม่ยินยอม` -> จบบทสนทนาทันทีโดย **ไม่บันทึกข้อมูล**
2. `N02_คำนำหน้าชื่อ` -> `QR_คำนำหน้าชื่อ` (`p_prefix`, `Match`: `นาย` / `นาง` / `นางสาว`)
3. `N03_ชื่อนามสกุล` -> `p_full_name` (`RegEx`: `^[ก-๙a-zA-Z\s]{3,100}$`)
4. `N04_เลขบัตรประชาชน` -> `p_national_id` (`RegEx`: `^(\d{13}|\d{1}-\d{4}-\d{5}-\d{2}-\d{1})$`)
5. `N05_เบอร์โทรศัพท์` -> `p_phone` (`RegEx`: `^0[2-9][0-9]{7,8}$`)
6. `N06_อีเมล` -> `p_email` (`RegEx`: `^(-|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})$`)
7. `N07_ที่อยู่ตามทะเบียนบ้าน` -> `p_registered_address` (`RegEx`: `^.{10,300}$`)
8. `N08_ชื่อผู้ติดต่อฉุกเฉิน` -> `p_emergency_name` (`RegEx`: `^[ก-๙a-zA-Z\s\(\)]{2,100}$`)
9. `N09_เบอร์ผู้ติดต่อฉุกเฉิน` -> `p_emergency_phone` (`RegEx`: `^0[2-9][0-9]{7,8}$`)
10. `N10_เลือกหมายเลขห้อง` -> เรียก `Api_เช็คห้องว่าง` แสดง `<<Api_เช็คห้องว่าง.reply_text>>` -> รับ `p_room_number` (`RegEx`: `^[1-3]0[1-9]$`)
11. `N11_ระยะเวลาเช่า` -> `QR_ระยะเวลาเช่า` (`p_lease_months`, `Match`: `6` / `12` หรือ `Entities`: `sys_number`)
12. `N12_วันเริ่มสัญญา` -> `p_start_date` (`RegEx`: `^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$`)
13. `N13_อัปโหลดรูปบัตรประชาชน` -> `p_id_card_image` (`Entities`: `image`)
14. `N14_สรุปยืนยันและเรียก_API` -> ส่ง `FM_สรุปข้อมูลก่อนสร้างสัญญา` + `QR_ยืนยันข้อมูล` (`p_confirm_submit`)
    - `Match`: `ยืนยันข้อมูล` -> ต่อโหนด **`Object -> API: Api_สร้างสัญญาเช่า`**
      - กรณี Status `200` และ `Result == "Added"` -> ส่ง **`FM_ลิงก์ลงนามสัญญาเช่า`**
      - กรณี Error -> แจ้งข้อความผิดพลาด `<<Api_สร้างสัญญาเช่า.error>>` และแนะนำติดต่อผู้ดูแล
    - `Match`: `แก้ไขข้อมูล` -> วนกลับไป `N02_คำนำหน้าชื่อ`

---

## ส่วนที่ 8: เช็กลิสต์การทดสอบหลังตั้งค่า (Smoke Test)

- [ ] กด **เช็คห้องว่าง** ใน Rich Menu -> แสดงรายการห้องจากแท็บ `Rooms` (เฉพาะ `status = available`)
- [ ] กด **เริ่มทำสัญญาเช่า** -> ทดลองกด **ไม่ยินยอม** -> บอทหยุดทำงานและไม่มีแถวใหม่ในแท็บ `Contracts`
- [ ] เริ่มทำสัญญาใหม่ -> กด **ยินยอม** -> กรอกครบ 12 ขั้นตอน -> ส่งรูปบัตรประชาชนตัวอย่าง (`SAMPLE`)
- [ ] ตรวจที่ Google Sheets แท็บ `Contracts`: มีแถวใหม่สถานะ `pending_tenant_sign`, ค่าเช่าตรงกับแท็บ `Rooms`, `end_date` ถูกต้อง
- [ ] ตรวจที่ Google Drive โฟลเดอร์ `ID_Cards_Private`: ไฟล์รูปบัตรตั้งค่าสิทธิ์เป็น **Private (Restricted)** เท่านั้น
- [ ] กดปุ่ม **ตรวจสอบและลงนามสัญญา** บนการ์ด `FM_ลิงก์ลงนามสัญญาเช่า` -> เปิดเว็บแอปพลิเคชันหน้า `/#/contract/<token>` บน LINE In-app Browser ได้สำเร็จ
- [ ] ทดลองกด **ตรวจสอบสถานะสัญญา** -> แสดงสถานะล่าสุดพร้อมลิงก์สัญญา
