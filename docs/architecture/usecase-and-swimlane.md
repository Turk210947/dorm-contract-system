# แบบจำลอง Use-Case และ Activity Diagram with Swimlanes

เอกสารนี้จัดทำขึ้นเพื่อตอบสนองข้อเสนอแนะของ **อาจารย์ ดร.พชร ตินะมาส** (อาจารย์ที่ปรึกษาหลัก) จากการสอบโครงร่างการค้นคว้าอิสระ (หัวข้อขอบเขตโครงการ ข้อ 4: *"เพิ่ม Use-Case และ Activity + Swim Lane"*) สำหรับประกอบรายงานการค้นคว้าอิสระบทที่ 3 (การวิเคราะห์และออกแบบระบบ)

> **หัวข้อการค้นคว้าอิสระ:** การพัฒนาระบบรวบรวมข้อมูลผู้เช่าและออกสัญญาอัตโนมัติผ่านแชทบอทและเว็บแอปพลิเคชันสำหรับธุรกิจหอพัก  
> **กรณีศึกษา:** หอพักบ้านพุทธรักษา เชียงใหม่  
> **ผู้จัดทำ:** นาย นัฏฐวัฒน์ ถาดทอง (รหัสนักศึกษา 662110063)  
> **หลักสูตร:** ปริญญาวิทยาศาสตรบัณฑิต (วท.บ.) สาขาวิชาการจัดการสมัยใหม่และเทคโนโลยีสารสนเทศ (MMIT)  
> **สังกัด:** วิทยาลัยศิลปะ สื่อ และเทคโนโลยี (CAMT) มหาวิทยาลัยเชียงใหม่  
> **อาจารย์ที่ปรึกษาหลัก:** อาจารย์ ดร.พชร ตินะมาส  
> **พี่เลี้ยงสหกิจ:** นาย ศุภกร เด่นเวสสะ

---

## สารบัญไฟล์แผนภาพ (High-Resolution Deliverables)

แผนภาพทั้งหมดถูกส่งออกเป็น 3 รูปแบบ (`.mmd`, `.svg`, และ `.png` ความละเอียดสูง ≥ 2,400 px) ในโฟลเดอร์ `deliverables/diagrams/`:

| # | ชื่อแผนภาพ | Mermaid | Vector (SVG) | Raster (PNG) |
|---|---|---|---|---|
| 1 | UML Use-Case Diagram (UC-01..UC-10) | [use-case-diagram.mmd](../../deliverables/diagrams/use-case-diagram.mmd) | [use-case-diagram.svg](../../deliverables/diagrams/use-case-diagram.svg) | [use-case-diagram.png](../../deliverables/diagrams/use-case-diagram.png) |
| 2 | Activity + Swimlane 1 (Chatbot PDPA → Draft Contract) | [swimlane-chatbot-contract.mmd](../../deliverables/diagrams/swimlane-chatbot-contract.mmd) | [swimlane-chatbot-contract.svg](../../deliverables/diagrams/swimlane-chatbot-contract.svg) | [swimlane-chatbot-contract.png](../../deliverables/diagrams/swimlane-chatbot-contract.png) |
| 3 | Activity + Swimlane 2 (E-Sign 2 ฝ่าย → PDF & PDPA Purge 30 วัน) | [swimlane-esign-pdpa.mmd](../../deliverables/diagrams/swimlane-esign-pdpa.mmd) | [swimlane-esign-pdpa.svg](../../deliverables/diagrams/swimlane-esign-pdpa.svg) | [swimlane-esign-pdpa.png](../../deliverables/diagrams/swimlane-esign-pdpa.png) |
| 4 | สถาปัตยกรรมแชทบอท 5 ชั้น Botnoi SME v6.46.0 | [botnoi-5layer-architecture.mmd](../../deliverables/diagrams/botnoi-5layer-architecture.mmd) | [botnoi-5layer-architecture.svg](../../deliverables/diagrams/botnoi-5layer-architecture.svg) | [botnoi-5layer-architecture.png](../../deliverables/diagrams/botnoi-5layer-architecture.png) |
| 5 | สถาปัตยกรรมระบบโดยรวม (System Architecture) | [system-architecture.mmd](../../deliverables/diagrams/system-architecture.mmd) | [system-architecture.svg](../../deliverables/diagrams/system-architecture.svg) | [system-architecture.png](../../deliverables/diagrams/system-architecture.png) |
| 6 | ER Diagram ฐานข้อมูล Google Sheets 5 แท็บ | [er-diagram-5tabs.mmd](../../deliverables/diagrams/er-diagram-5tabs.mmd) | [er-diagram-5tabs.svg](../../deliverables/diagrams/er-diagram-5tabs.svg) | [er-diagram-5tabs.png](../../deliverables/diagrams/er-diagram-5tabs.png) |

---

## 1. UML Use-Case Diagram (UC-01 ถึง UC-10)

### 1.1 ภาพรวมผู้เกี่ยวข้อง (Actors)

| Actor | บทบาท (UML Stereotype) | ความรับผิดชอบหลัก |
|---|---|---|
| **ผู้เช่า (Tenant)** | `«primary actor»` | สอบถามข้อมูล/เช็คห้องว่าง ยินยอม PDPA กรอกข้อมูลส่วนบุคคล อัปโหลดรูปบัตร ปชช. ตรวจสอบสถานะสัญญา และลงนามอิเล็กทรอนิกส์ผ่านสมาร์ตโฟน |
| **ผู้ดูแลหอพัก (Dormitory Admin / Landlord)** | `«primary actor»` | เข้าสู่ระบบ Admin Dashboard ตรวจสอบสัญญา (แบบปิดบังเลขบัตร) ดูรูปบัตรผ่าน GAS Proxy ส่งกลับแก้ไข หรือลงนามตอบรับผู้ให้เช่า จัดการห้องพัก ตั้งค่าหอพัก และสั่งลบข้อมูลทดสอบครบ 30 วัน |
| **LINE OA & Botnoi Platform** | `«secondary actor»` | ระบบภายนอกที่ทำหน้าที่รับ-ส่งข้อความ Flex Message / Rich Menu คัดกรองเจตนา (Wake Word 70% และ Unified `AI_*` Agents) และส่งต่อคำขอ API (`&fmt=json`) ไปยัง Google Apps Script |

### 1.2 แผนภาพ Use-Case (Mermaid Source)

```mermaid
flowchart LR
    Tenant(["ผู้เช่า<br/>(Tenant)"])
    Botnoi(["LINE OA &amp; Botnoi Platform<br/>(Secondary Actor)"])
    Admin(["ผู้ดูแลหอพัก<br/>(Dormitory Admin / Landlord)"])

    subgraph SYS["ระบบรวบรวมข้อมูลผู้เช่าและออกสัญญาอัตโนมัติ (หอพักบ้านพุทธรักษา เชียงใหม่)"]
        direction TB
        subgraph M1["โมดูล 1: แชทบอทรับข้อมูลและ PDPA"]
            UC01(["UC-01: สอบถามข้อมูล/กฎหอพักและเช็คห้องว่าง"])
            UC02(["UC-02: ขอความยินยอม PDPA"])
            UC03(["UC-03: กรอกข้อมูลผู้เช่าและอัปโหลดรูปบัตร ปชช."])
        end
        subgraph M2["โมดูล 2: GAS Middleware และฐานข้อมูล"]
            UC04(["UC-04: สร้างร่างสัญญาเช่าและลิงก์ลงนามอัตโนมัติ"])
            UC05(["UC-05: ตรวจสอบสถานะสัญญา"])
        end
        subgraph M3["โมดูล 3: เว็บแอปสัญญาและ E-Signature"]
            UC06(["UC-06: ตรวจสอบสัญญาและลงนามอิเล็กทรอนิกส์ (ผู้เช่า)"])
        end
        subgraph M4["โมดูล 4: Admin Dashboard &amp; PDPA Purge"]
            UC07(["UC-07: เข้าสู่ระบบและยืนยันสิทธิ์ผู้ดูแล<br/>(Salted SHA-256 + HMAC 8h)"])
            UC08(["UC-08: ตรวจสอบรายการสัญญา (ปิดบังเลขบัตร)<br/>และดูรูปบัตรผ่าน GAS Proxy"])
            UC09(["UC-09: อนุมัติและลงนามผู้ให้เช่า /<br/>ออก PDF 2 หน้า (SHA-256)"])
            UC09A(["UC-09a: ส่งกลับแก้ไขสัญญา (revision_note)"])
            UC10(["UC-10: จัดการห้องพัก ตั้งค่าหอพัก<br/>และลบข้อมูลทดสอบ 30 วัน (PDPA Purge)"])
        end
    end

    Tenant --- UC01
    Tenant --- UC03
    Tenant --- UC05
    Tenant --- UC06

    UC01 --- Botnoi
    UC03 --- Botnoi
    UC04 --- Botnoi
    UC05 --- Botnoi

    UC03 -. "<<include>>" .-> UC02
    UC03 -. "<<include>>" .-> UC04

    Admin --- UC07
    Admin --- UC08
    Admin --- UC09
    Admin --- UC10

    UC08 -. "<<include>>" .-> UC07
    UC09 -. "<<include>>" .-> UC07
    UC10 -. "<<include>>" .-> UC07
    UC09A -. "<<extend>>" .-> UC09
```

---

## 2. ตารางข้อกำหนด Use-Case (Use-Case Specifications: UC-01 ถึง UC-10)

### โมดูล 1: แชทบอทรับข้อมูลและขอความยินยอม PDPA

#### UC-01: สอบถามข้อมูล/กฎหอพักและเช็คห้องว่าง
| หัวข้อ | รายละเอียด |
|---|---|
| **Actor** | ผู้เช่า (Primary), LINE OA & Botnoi Platform (Secondary) |
| **Module** | โมดูล 1 — Chatbot Data Collection |
| **Preconditions** | ผู้เช่าเพิ่มเพื่อน LINE OA หอพักบ้านพุทธรักษา เชียงใหม่ และระบบเปิดใช้งาน `AI_Dorm_Info` กับ `API_List_Rooms` |
| **Main Flow** | 1. ผู้เช่ากดปุ่ม "เช็คห้องว่าง" บน Rich Menu (`RM_dorm_main`) หรือพิมพ์คำถามเป็นภาษาไทย/อังกฤษ<br/>2. Wake Word (Threshold 70%) จับเจตนาไปยัง `AI_Dorm_Info`<br/>3. กรณีถามกฎหอพัก/ที่อยู่/ค่าน้ำ-ไฟ บอทตอบจากพารามิเตอร์ `Dorm_info` (Fixed JSON)<br/>4. กรณีถามห้องว่าง บอทเรียก `GET ?action=listAvailableRooms&fmt=json` ไปยัง GAS<br/>5. GAS อ่านแท็บ `Rooms` เฉพาะ `status = available` และคืน Flat UTF-8 JSON พร้อม `reply_text`<br/>6. แชทบอทแสดงรายการห้องว่าง ราคาค่าเช่า และเงินประกันแบบเรียลไทม์ |
| **Alternative / Exception Flow** | - หากไม่มีห้องว่าง (`count = 0`): แชทบอทแจ้งให้ติดต่อผู้ดูแลผ่าน `AI_Handoff_Admin`<br/>- หาก GAS ตอบช้า/ล้มเหลว: Default Fallback แจ้งข้อผิดพลาดอย่างสุภาพและแนะนำเมนูหลัก |
| **Postconditions** | ผู้เช่าได้รับข้อมูลกฎหอพักหรือรายการห้องว่างที่เป็นปัจจุบันตรงตามฐานข้อมูล |
| **PDPA / Security Notes** | ไม่มีการเก็บข้อมูลส่วนบุคคลใดๆ (Zero PII Collected) และคืนเฉพาะข้อมูลสาธารณะของหอพัก |

#### UC-02: ขอความยินยอม PDPA (`«include»` โดย UC-03)
| หัวข้อ | รายละเอียด |
|---|---|
| **Actor** | ผู้เช่า (Primary) — ถูกเรียกใช้บังคับก่อนเก็บข้อมูลทุกครั้งใน UC-03 |
| **Module** | โมดูล 1 — Chatbot Data Collection & PDPA Safeguard #1 |
| **Preconditions** | ผู้เช่าเลือกเมนู "เริ่มทำสัญญาเช่า" และแชทบอทรีเซ็ต `contract_hist` (`Type: JSON · Can Overwrite`, initial `{"init":true}`), `last_image_url`, `handoff_reason` |
| **Main Flow** | 1. ระบบแสดงประกาศวัตถุประสงค์การเก็บข้อมูลส่วนบุคคล (`FX_ขอความยินยอม_PDPA`) พร้อมระบุสิทธิเจ้าของข้อมูลและระยะเวลาเก็บรักษา<br/>2. ผู้เช่ากดปุ่ม "ยินยอม" (Accept)<br/>3. ระบบบันทึกเจตนา `pdpa_consent = true` ในประวัติสนทนาและส่งต่อไปยังขั้นตอนเก็บข้อมูลใน UC-03 |
| **Alternative / Exception Flow** | - ผู้เช่ากด **"ไม่ยินยอม" (Decline)**: แชทบอทแจ้งยุติกระบวนการ ล้างค่าชั่วคราว และจบการสนทนาทันทีโดย **ไม่มีการเขียนข้อมูลลง Google Sheets หรือ Private Drive (0 rows)**<br/>- หากมีค่าความยินยอมล่าสุดใน `contract_hist` / `contract_history` เป็น "ไม่ยินยอม" ฝั่ง GAS จะปฏิเสธคำขอด้วย HTTP 400 |
| **Postconditions** | ระบบได้รับความยินยอมโดยชัดแจ้ง (Explicit Consent) ก่อนเริ่มรวบรวมข้อมูลส่วนบุคคล |
| **PDPA / Security Notes** | สอดคล้องกับ พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 มาตรา 19 (Consent Basis) |

#### UC-03: กรอกข้อมูลผู้เช่าและอัปโหลดรูปบัตรประชาชน
| หัวข้อ | รายละเอียด |
|---|---|
| **Actor** | ผู้เช่า (Primary), LINE OA & Botnoi Platform (Secondary) |
| **Module** | โมดูล 1 — Chatbot Data Collection |
| **Preconditions** | ผ่าน UC-02 (ผู้เช่ายินยอม PDPA แล้ว) |
| **Main Flow** | 1. `AI_Contract` สอบถามข้อมูล 12 ฟิลด์ทีละ 1–2 คำถาม (Auto-match TH/EN + Anti-Greeting Mid-Flow): คำนำหน้า, ชื่อ-นามสกุล, เลขบัตร ปชช. 13 หลัก, เบอร์โทร, อีเมล (หรือ `-`), ที่อยู่ตามทะเบียนบ้าน, ผู้ติดต่อฉุกเฉิน, เบอร์ฉุกเฉิน, ห้องพัก (อิงรายการจริง), ระยะเวลาเช่า (6/12 เดือน), วันเริ่มสัญญา (รองรับแปลง พ.ศ.→ค.ศ.), และรูปถ่ายบัตร ปชช.<br/>2. เมื่อผู้เช่าอัปโหลดรูปบัตร ปชช. ผ่านแชท `mp_image` จะส่งตรงเข้า `AI_Contract` (ไม่รีเซ็ตประวัติ) โดยใช้ `<<p_image_url>>` และกฎ **jump-to-step-13**<br/>3. บอทแสดงการ์ดสรุปข้อมูลทั้งหมดแบบ **plain-text (ไม่มี Markdown `**`)** ให้ผู้เช่าตรวจสอบ<br/>4. ผู้เช่ากด "ยืนยันข้อมูล" เพื่อเรียกใช้ UC-04 |
| **Alternative / Exception Flow** | - ผู้เช่าเลือก **"แก้ไขข้อมูล"**: บอทวนถามเฉพาะฟิลด์ที่ต้องการแก้และแสดงการ์ดสรุปใหม่<br/>- เลขบัตรไม่ผ่าน Mod-11 หรือเบอร์โทรผิดรูปแบบ: บอท/GAS แจ้งให้กรอกใหม่<br/>- กรณีเริ่มทำสัญญาฉบับที่ 2 ในแชทเดิม: ระบบใช้ Turn-Boundary Slicing ตัดข้อความหลัง `DC-YYYY-NNNN` ล่าสุดเพื่อกันข้อมูลเก่าปน |
| **Postconditions** | ข้อมูลครบ 12 ฟิลด์ + รูปบัตรพร้อมส่งต่อไปสร้างร่างสัญญาใน UC-04 |
| **PDPA / Security Notes** | ล้างค่า placeholder (`null`, `undefined`, `<<...>>`) และใช้ข้อมูลเฉพาะเพื่อการจัดทำสัญญาเช่าที่ผู้เช่ายินยอมเท่านั้น |

---

### โมดูล 2: GAS Middleware และฐานข้อมูลคลาวด์

#### UC-04: สร้างร่างสัญญาเช่าและลิงก์ลงนามอัตโนมัติ
| หัวข้อ | รายละเอียด |
|---|---|
| **Actor** | LINE OA & Botnoi Platform (Secondary — เรียกแทนผู้เช่าหลังจากยืนยันข้อมูลใน UC-03) |
| **Module** | โมดูล 2 — Database & Middleware (GAS) |
| **Preconditions** | ผู้เช่ากดยืนยันข้อมูลใน UC-03 และ `pdpa_consent = true` |
| **Main Flow** | 1. Botnoi เรียก `POST botnoiCreateContract` (`API_Create_Contract`, `&fmt=json`, วางคีย์ `"contract_history": "<<contract_hist>>"` เป็นคีย์ท้ายสุด)<br/>2. `Code.gs` ถอดรหัส JSON อย่างปลอดภัยด้วย `parseLooseJsonBody_` (รองรับ `Type: JSON` message arrays, newline/quotes)<br/>3. `BotnoiWebhook.gs` ล้างค่าด้วย `cleanBotnoiParam_` ดึงค่าสำรองจากประวัติสนทนาหลัง turn boundary (รองรับ labeled lines, comma-separated prose และ standalone `นาย`/`นาง`/`นางสาว` หรือ `ชื่อ / เบอร์โทร`)<br/>4. ตรวจสอบ `pdpa_consent`, เลขบัตร ปชช. Mod-11, และดึงค่าเช่า/เงินประกัน/ค่าน้ำ-ไฟ **จริงจากแท็บ `Rooms`** (Authoritative Pricing)<br/>5. ขอ `LockService.getScriptLock()` เพื่อป้องกัน race condition<br/>6. บันทึกรูปบัตร ปชช. ลง Private Google Drive (`ID_Cards_Private`, `Access.PRIVATE`, `Permission.NONE`)<br/>7. เพิ่มแถวลงแท็บ `Contracts` (`status = pending_tenant_sign`) และ `AuditLogs` (`CREATE_CONTRACT_CHATBOT`)<br/>8. คืน Flat UTF-8 JSON (`Result: "Added"`, `contract_id`, `contract_url` พร้อม `?gas=...#/contract/:token`)<br/>9. บอทส่งการ์ด Flex ลิงก์ลงนามให้ผู้เช่า |
| **Alternative / Exception Flow** | - ข้อมูลไม่ครบ / Mod-11 ผิด / ห้องไม่ว่าง / ไม่มี PDPA consent: คืน HTTP 400 (`Result: "Error"`) และไม่เขียนข้อมูล<br/>- `BOTNOI_WEBHOOK_SECRET` ไม่ตรง (เมื่อเปิดใช้ strict mode): คืน HTTP 401 |
| **Postconditions** | มีร่างสัญญาใหม่สถานะ `pending_tenant_sign` พร้อมไฟล์รูปบัตรที่เก็บแบบส่วนตัวและลิงก์ลงนามพร้อมใช้งาน |
| **PDPA / Security Notes** | รูปบัตรถูกแยกเก็บใน Private Drive ไม่มีลิงก์สาธารณะ และตรวจสอบราคาจากฐานข้อมูลฝั่งเซิร์ฟเวอร์เสมอ |

#### UC-05: ตรวจสอบสถานะสัญญา
| หัวข้อ | รายละเอียด |
|---|---|
| **Actor** | ผู้เช่า (Primary), LINE OA & Botnoi Platform (Secondary) |
| **Module** | โมดูล 2 — Database & Middleware (GAS) |
| **Preconditions** | มีสัญญาในระบบอย่างน้อย 1 ฉบับ |
| **Main Flow** | 1. ผู้เช่าเลือกเมนู "ตรวจสอบสถานะสัญญา" บน Rich Menu หรือพิมพ์ถาม<br/>2. `AI_Contract_Status` ขอเลขที่สัญญา (`DC-YYYY-NNNN`) หรือเบอร์โทรศัพท์<br/>3. บอทเรียก `GET ?action=checkContractStatus&fmt=json`<br/>4. GAS ค้นหาและคืนสถานะภาษาไทย (`รอผู้เช่าลงนาม` / `รอผู้ดูแลลงนาม` / `เสร็จสมบูรณ์` / `ลบข้อมูลตามนโยบาย PDPA แล้ว`) พร้อมลิงก์ลงนามหากยังไม่เสร็จสมบูรณ์ |
| **Alternative / Exception Flow** | - ไม่พบข้อมูล: แจ้งตรวจสอบเลขที่สัญญา/เบอร์โทร หรือเลือกติดต่อผู้ดูแลผ่าน `AI_Handoff_Admin` |
| **Postconditions** | ผู้เช่าทราบความคืบหน้าของสัญญาเช่าโดยไม่ต้องรอติดต่อผู้ดูแลด้วยตนเอง |
| **PDPA / Security Notes** | ไม่เปิดเผยเลขบัตร ปชช., ที่อยู่, หรือรูปบัตร ปชช. ในผลลัพธ์แชทบอท |

---

### โมดูล 3: เว็บแอปสร้างสัญญาและลงนามอิเล็กทรอนิกส์

#### UC-06: ตรวจสอบสัญญาและลงนามอิเล็กทรอนิกส์ (ผู้เช่า)
| หัวข้อ | รายละเอียด |
|---|---|
| **Actor** | ผู้เช่า (Primary) |
| **Module** | โมดูล 3 — Contract Generation & E-Signature (React Web App) |
| **Preconditions** | ผู้เช่าได้รับ `contract_url` (`/#/contract/:token?gas=...`) และสัญญามีสถานะ `pending_tenant_sign` |
| **Main Flow** | 1. ผู้เช่าเปิดลิงก์ผ่านเบราว์เซอร์สมาร์ตโฟน React SPA อ่าน `?gas=` อัตโนมัติและเรียก `POST getContractByToken`<br/>2. เว็บแอปจับคู่ข้อมูลลงเทมเพลตสัญญาเช่า 2 หน้า A4 (Dynamic Template Mapping)<br/>3. ผู้เช่าตรวจสอบข้อมูลส่วนตัว ค่าเช่า เงินประกัน และกฎหอพัก<br/>4. ผู้เช่าติ๊กช่องยืนยันอ่านและแสดงเจตนาทำสัญญา (พ.ร.บ.ว่าด้วยธุรกรรมทางอิเล็กทรอนิกส์ พ.ศ. 2544 ม.9)<br/>5. ผู้เช่าวาดลายมือชื่อบน HTML5 Canvas (แปลงเป็น Base64 Data URL)<br/>6. ระบบเรียก `POST submitTenantSignature` (ใช้ `Content-Type: text/plain` เลี่ยง CORS preflight)<br/>7. GAS เปลี่ยนสถานะเป็น `pending_admin_sign`, บันทึก `tenant_signed_at`, และ `AuditLogs (TENANT_SIGN_CONTRACT)` |
| **Alternative / Exception Flow** | - ไม่ติ๊กช่องยืนยันเจตนา หรือลายเซ็นว่างเกินไป (`length < 100`): แจ้งเตือนและไม่อนุญาตให้ส่ง<br/>- เปิดลิงก์เมื่อสถานะไม่ใช่ `pending_tenant_sign`: แสดงสถานะปัจจุบัน (หรือปุ่มดาวน์โหลด PDF หาก `completed`)<br/>- Token ไม่ถูกต้อง: แสดง HTTP 404 |
| **Postconditions** | สัญญาเปลี่ยนเป็น `pending_admin_sign` พร้อมลายเซ็นและประทับเวลาของผู้เช่า |
| **PDPA / Security Notes** | ลิงก์ใช้ `contract_token` เฉพาะฉบับ และบังคับลำดับผู้เช่าลงนามก่อนผู้ให้เช่าเสมอ (Tenant-First Signing Order) |

---

### โมดูล 4: Admin Dashboard, Audit Log และ PDPA Purge

#### UC-07: เข้าสู่ระบบและยืนยันสิทธิ์ผู้ดูแล (`«include»` โดย UC-08..UC-10)
| หัวข้อ | รายละเอียด |
|---|---|
| **Actor** | ผู้ดูแลหอพัก (Primary) |
| **Module** | โมดูล 4 — Admin Authentication & Access Control |
| **Preconditions** | ระบบได้กำหนดบัญชีผู้ดูแล (`ADMIN_USERNAME`, `ADMIN_PASSWORD_SALT`, `ADMIN_PASSWORD_HASH`) ผ่าน `setupSystem()` |
| **Main Flow** | 1. ผู้ดูแลเปิด `/#/admin/login` และกรอกชื่อผู้ใช้/รหัสผ่าน<br/>2. เว็บแอปส่ง `POST adminLogin` ไปยัง GAS<br/>3. GAS ตรวจสอบรหัสผ่านแบบ Salted SHA-256 ด้วยการเปรียบเทียบเวลาคงที่ (Constant-Time Comparison)<br/>4. หากถูกต้อง ออก HMAC-SHA256 Session Token (อายุ 8 ชั่วโมง) คืนไปยังเว็บแอป |
| **Alternative / Exception Flow** | - รหัสผ่านไม่ถูกต้องหรือ Token หมดอายุ: คืน HTTP 401 และปฏิเสธการเข้าถึง Admin routes ทั้งหมด (`requireAdmin`) |
| **Postconditions** | ผู้ดูแลมี Session Token ที่ใช้งานได้สำหรับเรียก API ฝั่งผู้ดูแลภายใน 8 ชั่วโมง |
| **PDPA / Security Notes** | ป้องกันการเข้าถึงข้อมูลส่วนบุคคลโดยไม่ได้รับอนุญาต (Access Control Safeguard) |

#### UC-08: ตรวจสอบรายการสัญญา (ปิดบังเลขบัตร) และดูรูปบัตรผ่าน Proxy
| หัวข้อ | รายละเอียด |
|---|---|
| **Actor** | ผู้ดูแลหอพัก (Primary) — `«include»` UC-07 |
| **Module** | โมดูล 4 — Admin Dashboard & PDPA Safeguards #2–#3 |
| **Preconditions** | ผู้ดูแลผ่านการยืนยันสิทธิ์ UC-07 |
| **Main Flow** | 1. เว็บแอปเรียก `POST listContractsAdmin` และแสดงรายการสัญญาเรียงตามวันหมดสัญญาใกล้สุด (Sort by Expiry Ascending)<br/>2. GAS ปิดบังเลขบัตรประชาชนในหน้ารายการเป็นรูปแบบ **`1-XXXX-XXXXX-12-3`** (Data Masking)<br/>3. ผู้ดูแลเลือกรายการสัญญาและกดปุ่ม "ดูรูปบัตร ปชช."<br/>4. เว็บแอปเรียก `POST getIdCardImageAdmin` เพื่อดึงรูปบัตรจาก Private Drive ผ่าน GAS Proxy เป็น Base64 Data URL<br/>5. GAS บันทึกเหตุการณ์ **`VIEW_ID_CARD`** ลงแท็บ `AuditLogs` ทุกครั้งก่อนคืนภาพพร้อมลายน้ำตรวจสอบ |
| **Alternative / Exception Flow** | - Session ไม่ถูกต้อง: คืน HTTP 401<br/>- สัญญาไม่มีไฟล์รูปบัตรหรือถูกลบแล้ว: คืน HTTP 404 |
| **Postconditions** | ผู้ดูแลตรวจสอบความถูกต้องของข้อมูลผู้เช่าและเอกสารยืนยันตัวตนได้โดยไม่เปิดเผยไฟล์สู่สาธารณะ |
| **PDPA / Security Notes** | ไม่สร้าง Public URL สำหรับรูปบัตร และมี Audit Trail ตรวจสอบย้อนหลังได้ทุกครั้งที่มีการเปิดดู |

#### UC-09: อนุมัติและลงนามผู้ให้เช่า / ออก PDF 2 หน้า (และ `«extend»` UC-09a ส่งกลับแก้ไขสัญญา)
| หัวข้อ | รายละเอียด |
|---|---|
| **Actor** | ผู้ดูแลหอพัก (Primary) — `«include»` UC-07 |
| **Module** | โมดูล 4 — Admin Approval, Integrity Hash & PDF Export |
| **Preconditions** | ผ่าน UC-07 และสัญญามีสถานะ `pending_admin_sign` (ผู้เช่าลงนามแล้ว) |
| **Main Flow** | 1. ผู้ดูแลตรวจสอบความถูกต้องของข้อมูลสัญญา ลายเซ็นผู้เช่า และรูปบัตร ปชช.<br/>2. ผู้ดูแลวาดลายมือชื่อผู้ให้เช่าบน HTML5 Canvas และกดอนุมัติ<br/>3. เว็บแอปส่ง `POST submitLandlordSignatureAdmin` ไปยัง GAS<br/>4. GAS ตรวจสอบลำดับ Tenant-First, คำนวณ **SHA-256 `integrity_hash`**, ประทับเวลา `landlord_signed_at`, เปลี่ยนสถานะเป็น `completed`, และบันทึก `AuditLogs (LANDLORD_SIGN_CONTRACT)`<br/>5. ทั้งผู้ดูแลและผู้เช่า (ผ่านลิงก์ Token เดิม) สามารถกดสร้างและดาวน์โหลดไฟล์ **PDF 2 หน้า A4** ที่มีลายเซ็นทั้ง 2 ฝ่ายและค่า Hash ท้ายฉบับ |
| **Alternative / Exception Flow (`«extend»` UC-09a)** | - **กรณีข้อมูลไม่ถูกต้อง**: ผู้ดูแลเรียก `UC-09a ส่งกลับแก้ไขสัญญา` กรอก `revision_note` → เรียก `POST returnContractForRevisionAdmin` → ระบบล้างลายเซ็นเดิม เปลี่ยนสถานะกลับเป็น `pending_tenant_sign` พร้อมบันทึก `RETURN_FOR_REVISION` เพื่อให้ผู้เช่าตรวจสอบและลงนามใหม่<br/>- พยายามลงนามก่อนผู้เช่า: ระบบปฏิเสธด้วย HTTP 400 |
| **Postconditions** | สัญญาสมบูรณ์ (`completed`) มีหลักฐานลายเซ็นครบ 2 ฝ่าย + SHA-256 Hash พร้อมไฟล์ PDF 2 หน้า A4 |
| **PDPA / Security Notes** | ค่า `integrity_hash` ช่วยตรวจจับการแก้ไขเนื้อหาสัญญาภายหลังการลงนาม สอดคล้อง พ.ร.บ.ธุรกรรมทางอิเล็กทรอนิกส์ พ.ศ. 2544 |

#### UC-10: จัดการห้องพัก ตั้งค่าหอพัก และลบข้อมูลทดสอบ 30 วัน (PDPA Purge)
| หัวข้อ | รายละเอียด |
|---|---|
| **Actor** | ผู้ดูแลหอพัก (Primary) — `«include»` UC-07 |
| **Module** | โมดูล 4 — Master Data Management & PDPA Safeguard #4 |
| **Preconditions** | ผ่าน UC-07 |
| **Main Flow** | 1. **จัดการห้องพัก**: เรียก `listRoomsAdmin` / `upsertRoomAdmin` ปรับอัตราค่าเช่า เงินประกัน ค่าน้ำ-ไฟ และสถานะ (`available`/`occupied`/`maintenance`)<br/>2. **ตั้งค่าหอพัก**: เรียก `updateDormSettingsAdmin` แก้ไขชื่อหอพัก ชื่อผู้ให้เช่า กฎหอพัก และวันครบกำหนดชำระ<br/>3. **ลบข้อมูลทดสอบ 30 วัน (PDPA Purge)**: เรียก `purgeTestDataAdmin` เพื่อย้ายไฟล์รูปบัตร/PDF ที่ผูกกับ `is_test_data = true` ลงถังขยะ Drive, ลบแถวข้อมูลทดสอบออกจากแท็บ `Contracts`, และบันทึกหลักฐาน (`contracts_deleted`, `drive_files_deleted`, `reason`) ลงแท็บ **`TestPurgeLog`** |
| **Alternative / Exception Flow** | - ข้อมูลสัญญาจริง (`is_test_data = false`): ระบบ **ไม่ลบ** เพื่อป้องกันการทำลายหลักฐานสัญญาที่มีผลบังคับใช้<br/>- เรียกดูประวัติย้อนหลังได้ผ่าน `listAuditLogsAdmin` และ `listPurgeLogsAdmin` |
| **Postconditions** | ข้อมูลห้องพัก/หอพักเป็นปัจจุบัน และข้อมูลทดสอบส่วนบุคคลถูกลบอย่างมีหลักฐานตรวจสอบได้ |
| **PDPA / Security Notes** | สอดคล้องหลัก Data Retention & Erasure (พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562) |

---

## 3. คำอธิบาย Cross-Functional Activity Diagrams (Swimlanes)

### 3.1 Swimlane 1: แชทบอทรับข้อมูล PDPA → สร้างร่างสัญญาอัตโนมัติ
ไฟล์ภาพ: [swimlane-chatbot-contract.png](../../deliverables/diagrams/swimlane-chatbot-contract.png)

แบ่งออกเป็น **4 เลนแนวตั้ง (4 Swimlanes)**:
1. **ผู้เช่า (Tenant):** กดเมนู "เริ่มทำสัญญาเช่า" จาก Rich Menu → ตัดสินใจยินยอม/ไม่ยินยอม PDPA → กรอกข้อมูล 12 ช่องและอัปโหลดรูปบัตร ปชช. → ยืนยัน/แก้ไขข้อมูล → รับลิงก์ลงนามบนสมาร์ตโฟน
2. **LINE OA & Botnoi AI Chatbot (v6.46.0):** รีเซ็ตพารามิเตอร์ชั่วคราว (`contract_hist`, `last_image_url`, `handoff_reason`) → แสดงประกาศ PDPA → ยุติทันทีหากปฏิเสธ → เรียก `AI_Contract` สอบถาม 1–2 คำถาม/รอบ → รับรูปบัตรผ่าน `mp_image` ตรงเข้า `AI_Contract` (`<<p_image_url>>`, jump-to-step-13) → ดึงห้องว่างจริง (`API_List_Rooms`) → แสดงการ์ดสรุป plain-text (ไม่มี `**`) → ส่ง `POST botnoiCreateContract` (`API_Create_Contract`, `&fmt=json`, `"contract_history": "<<contract_hist>>"` LAST) → ส่งการ์ดลิงก์ลงนาม
3. **Google Apps Script Web API:** คืนห้องว่างจริงจากแท็บ `Rooms` → ทำความสะอาดข้อมูล (`cleanBotnoiParam_`) และถอด JSON (`parseLooseJsonBody_`) → ตรวจ Mod-11 + ราคาจริง → ใช้ `LockService` → คืน Flat UTF-8 JSON (`Result: "Added"`, `contract_url`)
4. **Google Sheets & Private Drive Vault:** บันทึกรูปบัตร ปชช. ลง `ID_Cards_Private` (`Access.PRIVATE`, `Permission.NONE`) → เพิ่มแถวใน `Contracts` (`pending_tenant_sign`) และ `AuditLogs` (`CREATE_CONTRACT_CHATBOT`)

### 3.2 Swimlane 2: ลงนามอิเล็กทรอนิกส์ 2 ฝ่าย → ออก PDF 2 หน้า & ลบข้อมูลทดสอบ PDPA 30 วัน
ไฟล์ภาพ: [swimlane-esign-pdpa.png](../../deliverables/diagrams/swimlane-esign-pdpa.png)

แบ่งออกเป็น **4 เลนแนวตั้ง (4 Swimlanes)**:
1. **ผู้เช่า (Smartphone Web):** เปิดลิงก์ `/#/contract/:token?gas=...` → ตรวจสอบร่างสัญญา 2 หน้า A4 → ติ๊กยืนยันเจตนา (พ.ร.บ.ธุรกรรมฯ ม.9) และวาดลายมือชื่อบน HTML5 Canvas → ดาวน์โหลด PDF 2 หน้า A4 เมื่อครบทั้ง 2 ฝ่าย (และสามารถวนกลับลงนามใหม่หากผู้ดูแลส่งกลับแก้ไข)
2. **React Web Application:** อ่าน `?gas=` อัตโนมัติ → เรียก `getContractByToken` → จัดหน้าสัญญา 2 หน้า A4 → แปลงลายเซ็นเป็น Base64 → สร้างและส่งออก PDF 2 หน้า A4 (`jsPDF + html2canvas`) พร้อม Fork ให้ทั้งผู้เช่าและผู้ดูแลดาวน์โหลด
3. **ผู้ดูแลหอพัก (Admin Dashboard):** เข้าสู่ระบบ `/#/admin/login` → ตรวจสอบรายการสัญญาแบบปิดบังเลขบัตร (เรียงตามวันหมดสัญญา) → เปิดดูรูปบัตรผ่าน Proxy → ตัดสินใจ **"ข้อมูลถูกต้อง?"** (NO = `returnContractForRevisionAdmin` พร้อม `revision_note`; YES = ลงนามตอบรับผู้ให้เช่า) → ดาวน์โหลด PDF และสั่งลบข้อมูลทดสอบครบ 30 วัน (`purgeTestDataAdmin`)
4. **GAS API & Private Storage:** ตรวจสอบ Salted SHA-256 + ออก HMAC Token (8h) → บันทึก `TENANT_SIGN_CONTRACT` → ปิดบังเลขบัตร `1-XXXX-XXXXX-12-3` → ส่งรูปบัตร Base64 พร้อมบันทึก `VIEW_ID_CARD` → คำนวณ SHA-256 `integrity_hash` และเปลี่ยนเป็น `completed` → ย้ายไฟล์ทดสอบลงถังขยะ Drive ลบแถว `is_test_data=true` และบันทึกหลักฐานลง `TestPurgeLog`
