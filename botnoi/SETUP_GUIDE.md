# คู่มือการตั้งค่า LINE OA และ Botnoi.AI SME Platform (`console.botnoi.ai`, `v6.46.0`)

เอกสารนี้เป็นคู่มือปฏิบัติการสำหรับผู้ดูแลระบบในการตั้งค่า **หอพักบ้านพุทธรักษา เชียงใหม่** บน **Botnoi.AI SME Platform (`v6.46.0`)** ด้วยสถาปัตยกรรม **Unified `AI_*` Architecture (Omnichannel-First)** เชื่อมต่อ **Google Apps Script (GAS) Web App Middleware** และเว็บแอปลงนามอิเล็กทรอนิกส์บน **GitHub Pages** (`https://turk210947.github.io/dorm-contract-system`)

> **ทำไมจึงอัปเกรดเป็น Unified `AI_*` (แทน `DL_*` slot capture)?**
> - บน Botnoi `v6.46.0` คำสั่ง `<!<<var>>|<<keyword>>!>` ภายในโหนด `Agent Flow` (`DL_*`) ไม่บันทึกค่าลงตัวแปร Runtime สำหรับ `API_*`
> - สถาปัตยกรรมใหม่ใช้ **Unified `AI_*` Agent** (`AI_Contract`) ร่วมกับ **`Collect Historical Messages To Parameter`** (`contract_hist`, `Type: JSON · Can Overwrite`), Reset-before-entry (`<!<<var>>|null!>`), `&fmt=json` pure JSON, `<<customer_id>>` และ `<<p_image_url>>` เพื่อความแม่นยำ 100% ข้ามทุกช่องทาง (LINE OA, WebChat, Messenger, IG, WhatsApp)
> - ไฟล์ Blueprint โฟลว์ 5 ชั้น: [ban-phuttharaksa-dorm-workflow.mmd](../assets/workflow/ban-phuttharaksa-dorm-workflow.mmd)

---

## ส่วนที่ 1: เตรียมข้อมูลก่อนเริ่มตั้งค่า

1. **GAS Web App URL** ที่ Deploy แล้ว (ลงท้ายด้วย `/exec`):
   `https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec`
2. **ตั้งค่า Script Properties ใน GAS (`Setup.gs`)**:
   - `setWebAppBaseUrl('https://turk210947.github.io/dorm-contract-system')` (ค่าเริ่มต้นใหม่ใน `Setup.gs`)
   - `setGasWebAppUrl('https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec')` (เพื่อให้ลิงก์ลงนามแนบ `?gas=<encoded>` เปิดใช้งานได้ทันทีจากทุกอุปกรณ์โดยไม่ต้องตั้งค่า `localStorage` เอง)
   - `setLineChannelAccessToken('<LINE_CHANNEL_ACCESS_TOKEN>')` (สำหรับดาวน์โหลดรูปบัตรประชาชนผ่าน LINE Content API หากส่ง `message_id`)
3. **LINE Official Account** และสิทธิ์บน `https://console.botnoi.ai` (`v6.46.0`)
4. **ปกป้องเครดิตและช่องทางจริง**:
   - ห้ามกด `Test bot` / `Test 5 Credits` (`5 credits / 1 message set`) หรือ `RUN API` แบบเขียนข้อมูลจริงโดยไม่ได้รับอนุมัติ
   - ห้ามตัดการเชื่อมต่อ `/channels` ของบอทจริง

---

## ส่วนที่ 2: การตั้งค่า Global Parameters (`Train Bot -> Parameters`)

| Parameter Name (`<= 20` chars) | Mode | คำอธิบาย |
| :--- | :--- | :--- |
| `Dorm_info` | `Fixed · JSON` | ข้อมูลหอพัก 8 ห้อง อัตราค่าน้ำ/ไฟ กฎระเบียบ ช่องทางติดต่อ (อ้างอิงจาก `DormSettings` และ `Rooms`) |
| `contract_hist` | `Can Overwrite · JSON` | เก็บประวัติการสนทนาแบบ JSON Array จาก `AI_Contract > Advance Setting > Collect Historical Messages To Parameter` (ค่าเริ่มต้น `{"init":true}` — หลีกเลี่ยง `Type: String` ที่แปลง Object เป็น `[object Object]`) |
| `last_image_url` | `Can Overwrite` | URL รูปบัตรประชาชนล่าสุด (fallback ร่วมกับ `<<p_image_url>>`) |
| `handoff_reason` | `Can Overwrite` | เหตุผลที่ผู้เช่าขอติดต่อผู้ดูแลใน `AI_Handoff_Admin` |

> **System Parameters ที่ใช้งานจริงบน `v6.46.0`**:
> - ใช้ **`<<customer_id>>`** (แทน `<<p_user_id>>` ในเอกสารเก่า)
> - ใช้ **`<<p_image_url>>`** สำหรับ URL รูปภาพล่าสุดจากผู้ใช้
> - ใช้ **`<<p_channel>>`** สำหรับตรวจสอบช่องทาง (`line`, `webchat`, `facebook`, ฯลฯ)
> - **หมายเหตุ:** ลบพารามิเตอร์เดิม `contract_history` (`Type: String`) ออกแล้ว คงเหลือเฉพาะ Global Parameters 4 ตัวด้านบน (`Dorm_info`, `contract_hist` `JSON`, `last_image_url`, `handoff_reason`) ส่วนคีย์ `"contract_history": "<<contract_hist>>"` ใน JSON POST body ของ `API_Create_Contract` ยังคงอยู่เป็น Key สุดท้ายเพื่อส่งให้ GAS

---

## ส่วนที่ 3: การตั้งค่า API Objects (`Objects -> API`) — `&fmt=json`

ทุก Endpoint ต้องต่อท้ายด้วย **`&fmt=json`** เพื่อให้ GAS คืนค่า pure UTF-8 JSON (ไม่มี `line_payload` หรือ `response_type: "object"`).

### 3.1 `API_List_Rooms` (`GET`, ASCII-only)
- **URL**: `https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec?action=listAvailableRooms&fmt=json`
- **Header**: `Accept: application/json`

### 3.2 `API_Check_Status` (`GET`, ASCII-only)
- **URL**: `https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec?action=checkContractStatus&customer_id=<<customer_id>>&fmt=json`
- **Header**: `Accept: application/json`

### 3.3 `API_Create_Contract` (`POST`, Flat UTF-8 JSON — `contract_history` อยู่ท้ายสุด!)
- **URL**: `https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec?fmt=json`
- **Header**: `Content-Type: application/json`
- **Body (JSON)** — **ต้องวาง `contract_history` เป็น Key สุดท้ายเสมอ** เพื่อให้ `parseLooseJsonBody_()` แปลง raw newline/quote ได้อย่างปลอดภัย:
```json
{
  "action": "botnoiCreateContract",
  "webhook_secret": "<BOTNOI_WEBHOOK_SECRET>",
  "customer_id": "<<customer_id>>",
  "p_image_url": "<<p_image_url>>",
  "last_image_url": "<<last_image_url>>",
  "is_test_data": true,
  "contract_history": "<<contract_hist>>"
}
```
> **ความเข้ากันได้ย้อนหลัง (100% Backwards Compatible)**: GAS ยังคงรองรับ Payload แบบเดิมที่มี `payload: { pdpa_consent, full_name, national_id, ... }` ครบทุกฟิลด์
> เมื่อเปิดใช้งานจริงหลังจบการประเมิน IS ให้เปลี่ยน `"is_test_data": false`

---

## ส่วนที่ 4: Objects (Base Layer + LINE Enhancement)

### 4.1 Quick Reply (`QRP_*`, ปุ่ม `<= 20` ตัวอักษร, วางเป็น Block สุดท้ายเสมอ — Single-Bubble Titles)
1. `QRP_Main_Menu` — Title: `หอพักบ้านพุทธรักษา เชียงใหม่ — เลือกบริการที่ต้องการครับ / Choose a service` | ปุ่ม: `เริ่มทำสัญญาเช่า` | `เช็คห้องว่าง` | `ตรวจสอบสถานะสัญญา` | `ติดต่อผู้ดูแล`
2. `QRP_PDPA_Consent` — Title: `ขอความยินยอมตาม พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA): หอพักบ้านพุทธรักษา เชียงใหม่ ขอรวบรวมข้อมูลส่วนตัวและรูปถ่ายบัตรประชาชนเพื่อจัดทำสัญญาเช่าที่พักอาศัยเท่านั้น โดยปิดบังเลขบัตรประชาชนในหน้ารายการ (1-XXXX-XXXXX-12-3) เก็บรูปบัตรใน Private Drive พร้อม Audit Log และลบข้อมูลทดสอบภายใน 30 วันหลังเสร็จสิ้นการประเมิน ท่านยินยอมให้เก็บและใช้ข้อมูลดังกล่าวหรือไม่ครับ?` | ปุ่ม: `ยินยอม` | `ไม่ยินยอม`
3. `QRP_Prefix` — Title: `กรุณาเลือกคำนำหน้าชื่อครับ` | ปุ่ม: `นาย` | `นาง` | `นางสาว`
4. `QRP_Lease_Months` — Title: `กรุณาเลือกระยะเวลาเช่าครับ` | ปุ่ม: `6 เดือน` | `12 เดือน`
5. `QRP_Confirm_Contract` — Title: `ตรวจสอบข้อมูลด้านบนถูกต้องหรือไม่ครับ?` | ปุ่ม: `ยืนยันข้อมูล` | `แก้ไขข้อมูล`

### 4.2 Flex Messages (`FX_*`, LINE only, `<= 30 KB` ต่อ bubble)
ดูเทมเพลตใน `botnoi/line-flex-templates.json` (`FX_PDPA_Consent`, `FX_Contract_Link`). หมายเหตุ: บน WebChat Simulator ปุ่ม Flex carousel ไม่สามารถคลิกได้ ให้ทดสอบด้วย `QRP_*` หรือพิมพ์ข้อความตาม Payload จริง

### 4.3 Rich Menu (`RM_dorm_main`, LINE only)
- ขนาดภาพ **`2500 × 1686` พิกเซล**, `<= 1 MB` (Menu bar text `<= 14` chars เช่น `เมนูหลักหอพัก`)
- ตาราง 2×2 ส่ง Natural Text ตรงกับ `String Matching`:
  - ซ้ายบน: `เริ่มทำสัญญาเช่า`
  - ขวาบน: `เช็คห้องว่าง`
  - ซ้ายล่าง: `ตรวจสอบสถานะสัญญา`
  - ขวาล่าง: `ติดต่อผู้ดูแล`

---

## ส่วนที่ 5: Shared Personality & 4 Unified `AI_*` Agents

- **ตั้งค่าทั่วไปทุก `AI_*` Agent**:
  - `Greetings Message = OFF`
  - `Auto-match user language (TH/EN)` + กฎ **Anti-Greeting Mid-Flow** (ห้ามทักทาย `"สวัสดี"`, `"ยินดีต้อนรับ"`, `"Hello"`, `"Hi"`, `"Welcome"` กลางโฟลว์)
  - `Exit Event = ON` (อนุญาตเฉพาะคำสั่ง `{{start}}` ห้ามออกจากโฟลว์เมื่อผู้ใช้พิมพ์คำตอบสั้น เช่น `ใช่`, `ไม่`, `ยินยอม`, `ไม่ยินยอม`, `นาย`, `6`, `12`, เบอร์โทร, วันที่)
  - **กฎข้อ #5 Single-Bubble Anti-Duplicate (Shared Personality):** ตอบกลับเป็น **1 บับเบิลกระชับเท่านั้น** (ห้ามทวนประโยคซ้ำ ห้ามเว้นบรรทัดว่างแยกบับเบิล), เรียกใช้แต่ละ `API_*` ได้ **ไม่เกิน 1 ครั้งต่อรอบ (turn)**; หาก API ตอบกลับ Error ให้แจ้งข้อความ `reply_text` เพียงครั้งเดียวแล้วรอคำตอบผู้ใช้
- **4 Agent หลัก** (รายละเอียด Prompt พร้อมคัดลอกวางอยู่ใน `browser_sandbox/references/botnoi_v646_spec.md`):
  1. `AI_Dorm_Info` — ตอบคำถามหอพัก/ราคา/กฎระเบียบจาก `<<Dorm_info>>` และเรียก `API_List_Rooms`
  2. `AI_Contract` — ตั้งค่า `Advance Setting > Collect Historical Messages To Parameter = contract_hist` (`Type: JSON`); ขอความยินยอม PDPA -> เก็บ 12 ฟิลด์ + รูปบัตรประชาชน -> สรุปตามรูปแบบข้อความธรรมดา Labeled lines (ห้ามใช้ `**` Markdown ตัวหนา) -> หากผู้ใช้ส่งรูปบัตรกลางโฟลว์ (`<<p_image_url>>`) ให้ข้ามไปขั้นตอนที่ 13 ทันทีโดยไม่ถาม PDPA ซ้ำ -> เรียก `API_Create_Contract`
  3. `AI_Contract_Status` — เรียก `API_Check_Status` ด้วย `<<customer_id>>` และแจ้งลิงก์ลงนาม
  4. `AI_Handoff_Admin` — เก็บ `handoff_reason` และแจ้งช่องทางติดต่อ/เวลาทำการของผู้ดูแล

---

## ส่วนที่ 6: Wake Word Routing (`AD_*` → `String Matching` + Resets)

- Global `Confidence`: **`70%`**
- **AI Detection (`AD_*`, `<= 500` chars `;`-delimited TH/EN examples)** ส่งต่อไปยัง `String Matching` ด้วย **`Objects → Intent`**:
  - `AD_dorm_info` → `AI_Dorm_Info`
  - `AD_start_contract` → Reset + `AI_Contract`
  - `AD_check_rooms` → Reset + `AI_Dorm_Info` (`API_List_Rooms`)
  - `AD_check_status` → `AI_Contract_Status`
  - `AD_handoff_admin` → Reset + `AI_Handoff_Admin`
- **`start` Wake Word Intent:** ใช้ **1 Block เท่านั้น** — `Quick reply Response: QRP_Main_Menu` (ลบ Text block ข้อความต้อนรับที่ซ้ำซ้อนออกเพื่อป้องกันบับเบิลซ้ำ)
- **Reset-Before-Entry Blocks** (ใส่ใน `Text` response ก่อนเข้า Agent ที่เก็บ state):
  - `<!<<contract_hist>>|null!>`
  - `<!<<last_image_url>>|null!>`
  - `<!<<handoff_reason>>|null!>`
- **การตั้งค่า `mp_image` (รับรูปถ่ายบัตรประชาชนกลางโฟลว์ Step 12 — ห้ามรีเซ็ต `contract_hist`!)**:
  1. `AI agent` block: `AI_Contract` (ใช้ `<<p_image_url>>` โดยตรงภายใน `AI_Contract` เนื่องจากมาโครเขียนทับ `last_image_url` แบบ nested parameter ไม่ทำงานบน `v6.46.0`)
- **Default Fallback**: ข้อความกระชับ `ขออภัยครับ ระบบยังไม่เข้าใจข้อความนี้ / Sorry, I didn't understand that.` พร้อมแนบ `QRP_Main_Menu` เป็น Block สุดท้าย

---

## ส่วนที่ 7: ลิงก์ลงนามอัตโนมัติข้ามอุปกรณ์ (`?gas=`)

เมื่อ GAS ตั้งค่า `setGasWebAppUrl('https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec')` ไว้:
- `buildContractSigningUrl_(token)` จะสร้าง URL รูปแบบ:
  `https://turk210947.github.io/dorm-contract-system/?gas=<encoded_exec_url>#/contract/<token>`
- หน้าเว็บแอป (`web/src/services/apiClient.ts`) จะตรวจจับ `?gas=` ทั้งจาก `window.location.search` และ hash query string รวมถึง `import.meta.env.VITE_DEFAULT_GAS_URL` แล้วบันทึก `{ mode: 'gas', gasUrl }` อัตโนมัติ ทำให้ผู้เช่าเปิดลิงก์จากมือถือเครื่องใดก็ได้ทันที

---

## ส่วนที่ 8: E2E Smoke Test Checklist (หลังได้รับอนุมัติเครดิต)

- [ ] ส่ง `เช็คห้องว่าง` → เรียก `API_List_Rooms` (`&fmt=json`) แสดงห้องว่างตรงกับแท็บ `Rooms`
- [ ] ส่ง `เริ่มทำสัญญาเช่า` → เลือก `ไม่ยินยอม` → ปฏิเสธทันทีและไม่มีแถวใหม่ใน `Contracts`
- [ ] ทำสัญญาใหม่ 2 ครั้งต่อเนื่องโดยไม่กด `Start over` → สัญญาที่ 2 ต้องไม่ดึงข้อมูลจาก `DC-2026-0001` (ตรวจสอบ Turn-boundary slicing)
- [ ] ส่งรูปบัตรตัวอย่าง `SAMPLE - IS 662110063 TEST ONLY` → ตรวจไฟล์ใน Private Drive (`Access.PRIVATE`, `Permission.NONE`)
- [ ] เปิดลิงก์ `?gas=...#/contract/<token>` บนอุปกรณ์ใหม่ → เชื่อมต่อ GAS และโหลดสัญญาได้อัตโนมัติ
- [ ] หลังจบการทดสอบ รัน `purgeTestDataAdmin` เพื่อลบเฉพาะแถว `is_test_data = true` และตรวจ `TestPurgeLog`
