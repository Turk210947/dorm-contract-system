# แผนภาพสถาปัตยกรรมและแบบจำลองระบบ (System Architecture & Diagrams)

เอกสารนี้รวบรวมแผนภาพ **Mermaid** สำหรับนำไปประกอบรายงานการค้นคว้าอิสระ (IS 662110063) บทที่ 3 (การวิเคราะห์และออกแบบระบบ) และบทที่ 4 (ผลการพัฒนาระบบ) หัวข้อ: *การพัฒนาระบบรวบรวมข้อมูลผู้เช่าและออกสัญญาอัตโนมัติผ่านแชทบอทและเว็บแอปพลิเคชันสำหรับธุรกิจหอพัก*

> ผู้จัดทำ: นาย นัฏฐวัฒน์ ถาดทอง (รหัสนักศึกษา 662110063)  
> หลักสูตร: ปริญญาวิทยาศาสตรบัณฑิต (วท.บ.) สาขาวิชาการจัดการสมัยใหม่และเทคโนโลยีสารสนเทศ (MMIT)  
> วิทยาลัยศิลปะ สื่อ และเทคโนโลยี (CAMT) มหาวิทยาลัยเชียงใหม่ (CMU)

---

## 1. สถาปัตยกรรมระบบโดยรวม (System Architecture Overview)

```mermaid
flowchart TB
    subgraph ClientLayer["ชั้นผู้ใช้งาน (Client Layer)"]
        T_LINE["ผู้เช่าผ่าน LINE OA (Mobile App)"]
        T_WEB["ผู้เช่าเปิดลิงก์สัญญาผ่านเบราว์เซอร์ (React Mobile-First)"]
        A_WEB["ผู้ดูแลหอพักผ่าน Admin Dashboard (React Web App)"]
    end

    subgraph BotLayer["ชั้นแชทบอท (Conversational Layer)"]
        LINE_API["LINE Messaging API และ Content API"]
        BOTNOI["Botnoi.AI SME Platform (console.botnoi.ai)"]
    end

    subgraph WebLayer["ชั้นเว็บแอปพลิเคชัน (Presentation Layer - GitHub Pages / Vercel)"]
        SPA["React + Vite + TypeScript SPA (Vanilla CSS)"]
        SIG["HTML5 Canvas Signature Pad และ PDF Generator (jsPDF + html2canvas)"]
    end

    subgraph ApiLayer["ชั้นเชื่อมต่อข้อมูล (Middleware Layer)"]
        GAS["Google Apps Script Web App (doGet / doPost, LockService, Auth HMAC)"]
    end

    subgraph StorageLayer["ชั้นจัดเก็บข้อมูล (Data & Vault Layer)"]
        SHEETS[("Google Sheets (5 แท็บฐานข้อมูล)")]
        DRIVE_ID[("Private Google Drive (ID_Cards_Private - Restricted)")]
        DRIVE_PDF[("Private Google Drive (Signed_PDFs_Private - Restricted)")]
    end

    T_LINE --> LINE_API
    LINE_API --> BOTNOI
    BOTNOI -->|"HTTPS GET/POST (Objects -> API)"| GAS
    BOTNOI -->|"ส่ง Flex Message พร้อมลิงก์ Token"| T_LINE
    T_WEB --> SPA
    A_WEB --> SPA
    SPA --> SIG
    SPA -->|"POST text/plain (No CORS Preflight)"| GAS
    GAS -->|"ดึงรูปบัตรด้วย LINE Channel Access Token"| LINE_API
    GAS --> SHEETS
    GAS --> DRIVE_ID
    GAS --> DRIVE_PDF
```

---

## 2. แผนภาพบริบท (Context Diagram / DFD Level 0)

```mermaid
flowchart LR
    TENANT["ผู้เช่าหอพัก (Tenant)"]
    ADMIN["ผู้ดูแล/เจ้าของหอพัก (Landlord / Admin)"]
    LINE_BOT["LINE OA และ Botnoi.AI (External Platform)"]
    SYS(("ระบบรวบรวมข้อมูลผู้เช่าและออกสัญญาอัตโนมัติ (Dorm Contract System)"))

    TENANT -->|"ข้อความ, ความยินยอม PDPA, ข้อมูลส่วนบุคคล, รูปบัตร ปชช."| LINE_BOT
    LINE_BOT -->|"JSON Payload ผู้เช่า และ line_user_id"| SYS
    SYS -->|"รายการห้องว่าง, สถานะสัญญา, ลิงก์ลงนาม (contract_url)"| LINE_BOT
    LINE_BOT -->|"Flex Message และคำแนะนำ"| TENANT

    TENANT -->|"ตรวจสอบสัญญา, ยืนยันเจตนา, ลายมือชื่อผู้เช่า"| SYS
    SYS -->|"เอกสารสัญญา 2 หน้า (PDF) และสถานะสัญญา"| TENANT

    ADMIN -->|"ข้อมูลเข้าสู่ระบบ, การตั้งค่าห้องพัก/หอพัก, ลายมือชื่อผู้ให้เช่า, คำสั่งส่งกลับแก้ไข, คำสั่งลบข้อมูลทดสอบ"| SYS
    SYS -->|"รายการสัญญา (ปิดบังเลขบัตร ปชช.), รูปบัตร ปชช. ผ่าน Proxy, Audit Log, PDF 2 หน้า, รายงาน TestPurgeLog"| ADMIN
```

---

## 3. แผนภาพกระแสข้อมูลระดับที่ 1 (DFD Level 1 — 4 โมดูลหลัก)

```mermaid
flowchart TB
    TENANT["ผู้เช่าหอพัก"]
    ADMIN["ผู้ดูแลหอพัก"]

    P1(("1.0 โมดูลแชทบอทและรับข้อมูล PDPA"))
    P2(("2.0 โมดูลสร้างร่างสัญญาและจัดเก็บข้อมูล"))
    P3(("3.0 โมดูลลงนามอิเล็กทรอนิกส์และสร้าง PDF"))
    P4(("4.0 โมดูลผู้ดูแลระบบ, Audit Log และลบข้อมูลทดสอบ"))

    D1[("D1: DormSettings")]
    D2[("D2: Rooms")]
    D3[("D3: Contracts")]
    D4[("D4: AuditLogs")]
    D5[("D5: TestPurgeLog")]
    D6[("D6: Private Google Drive (ID Cards & PDFs)")]

    TENANT -->|"ความยินยอม PDPA, ข้อมูล 12 ช่อง, รูปบัตร ปชช."| P1
    P1 -->|"ข้อมูลที่ผ่านการกรอง RegEx และ Match"| P2
    D2 -->|"อัตราค่าเช่า, เงินประกัน, ค่าน้ำ-ค่าไฟ"| P2
    D1 -->|"ข้อมูลหอพักและระเบียบหอพัก"| P2
    P2 -->|"บันทึกรูปบัตร ปชช. (Access.PRIVATE)"| D6
    P2 -->|"บันทึกสัญญา (pending_tenant_sign)"| D3
    P2 -->|"บันทึก CREATE_CONTRACT_CHATBOT"| D4
    P2 -->|"คืนค่า contract_url และ summary"| P1
    P1 -->|"ส่งการ์ด Flex ลิงก์ลงนาม"| TENANT

    TENANT -->|"เปิด /contract/:token และลงนามผู้เช่า"| P3
    D3 -->|"ดึงร่างสัญญาตาม Token"| P3
    D1 -->|"ดึงชื่อผู้ให้เช่าและระเบียบหอพัก"| P3
    P3 -->|"อัปเดตลายเซ็นผู้เช่า (pending_admin_sign)"| D3
    P3 -->|"ส่งออกไฟล์ PDF 2 หน้า"| TENANT

    ADMIN -->|"เข้าสู่ระบบ, ดูสัญญา (Masked ID), ดูรูปบัตร, ลงนามตอบรับ"| P4
    P4 -->|"ตรวจสอบ Session HMAC (401 หากไม่ผ่าน)"| D3
    D6 -->|"ดึงรูปบัตรผ่าน GAS Proxy (Base64)"| P4
    P4 -->|"บันทึก VIEW_ID_CARD และ LANDLORD_SIGN"| D4
    P4 -->|"ส่งลายเซ็นผู้ให้เช่า + SHA-256 Integrity Hash"| P3
    P4 -->|"อัปเดตห้องพักและตั้งค่าหอพัก"| D2
    P4 -->|"อัปเดตตั้งค่าหอพัก"| D1
    P4 -->|"ลบไฟล์รูปบัตรและแถวข้อมูลทดสอบ (30 วัน)"| D6
    P4 -->|"ลบแถว is_test_data=true"| D3
    P4 -->|"บันทึกหลักฐานการลบ"| D5
    P4 -->|"รายงานผลและไฟล์ PDF"| ADMIN
```

---

## 4. โครงสร้างฐานข้อมูล Google Sheets 5 แท็บ (ER Diagram)

```mermaid
erDiagram
    DormSettings {
        string key PK
        string value
        string updated_at
    }

    Rooms {
        string room_number PK
        number floor
        string room_type
        number monthly_rent
        number security_deposit
        number advance_rent
        number water_rate
        number electric_rate
        string status "available | occupied | maintenance"
    }

    Contracts {
        string contract_id PK
        string contract_token UK
        string status "pending_tenant_sign | pending_admin_sign | completed | purged"
        boolean is_test_data
        boolean pdpa_consent
        string pdpa_consent_at
        string line_user_id
        string prefix
        string full_name
        string national_id "Full 13 digits (masked in list endpoints)"
        string phone
        string email
        string registered_address
        string emergency_name
        string emergency_phone
        string room_number FK
        number monthly_rent
        number security_deposit
        number advance_rent
        number water_rate
        number electric_rate
        number lease_months
        string start_date
        string end_date
        string id_card_drive_file_id
        string tenant_signature_base64
        string tenant_signed_at
        string landlord_name
        string landlord_signature_base64
        string landlord_signed_at
        string pdf_drive_file_id
        string integrity_hash
        string revision_note
        string created_at
        string updated_at
    }

    AuditLogs {
        string log_id PK
        string timestamp
        string actor_role "tenant | admin | botnoi | system"
        string actor_id
        string action
        string contract_id FK
        string details
    }

    TestPurgeLog {
        string purge_id PK
        string purged_at
        string actor_id
        number contracts_deleted
        number drive_files_deleted
        string reason
    }

    Rooms ||--o{ Contracts : "assigned_to_room"
    Contracts ||--o{ AuditLogs : "records_events"
    DormSettings ||--o{ Contracts : "provides_dorm_terms"
    TestPurgeLog ||--o{ AuditLogs : "logs_purge_action"
```

---

## 5. แผนภาพลำดับขั้นตอนการทำสัญญาและลงนาม (End-to-End Signing Sequence Diagram)

```mermaid
sequenceDiagram
    actor Tenant as "ผู้เช่า (LINE OA / Browser)"
    participant Bot as "Botnoi.AI SME Platform"
    participant GAS as "Google Apps Script Middleware"
    participant Sheets as "Google Sheets (5 Tabs)"
    participant Drive as "Private Google Drive"
    participant Web as "React Web App"
    actor Admin as "ผู้ดูแลหอพัก (Admin)"

    Tenant->>Bot: เลือกเมนู "เริ่มทำสัญญาเช่า"
    Bot-->>Tenant: แสดง Flex FM_ขอความยินยอม_PDPA
    Tenant->>Bot: กดปุ่ม "ยินยอม"
    Bot->>GAS: GET ?action=listAvailableRooms
    GAS->>Sheets: อ่านแท็บ Rooms (status = available)
    GAS-->>Bot: ส่งรายการห้องว่างและอัตราค่าเช่า
    Bot-->>Tenant: ถามข้อมูล 12 ขั้นตอนและรับรูปบัตร ปชช.
    Tenant->>Bot: กด "ยืนยันข้อมูล" บน FM_สรุปข้อมูลก่อนสร้างสัญญา
    Bot->>GAS: POST botnoiCreateContract (JSON + user_id)
    GAS->>GAS: ตรวจสอบ PDPA Consent และ mod-11 checksum
    GAS->>Sheets: ดึงค่าเช่า/เงินประกันจริงจากแท็บ Rooms
    GAS->>Drive: บันทึกรูปบัตร (Access.PRIVATE, Permission.NONE)
    GAS->>Sheets: เพิ่มแถว Contracts (LockService, pending_tenant_sign)
    GAS->>Sheets: บันทึก AuditLogs (CREATE_CONTRACT_CHATBOT)
    GAS-->>Bot: 200 OK Flat JSON (Result = Added, contract_url)
    Bot-->>Tenant: ส่ง Flex FM_ลิงก์ลงนามสัญญาเช่า

    Tenant->>Web: เปิด /#/contract/:token
    Web->>GAS: POST getContractByToken
    GAS-->>Web: ส่งข้อมูลสัญญาและ DormSettings
    Tenant->>Web: ติ๊กยืนยันเจตนา และวาดลายมือชื่อบน Canvas
    Web->>GAS: POST submitTenantSignature
    GAS->>Sheets: บันทึก tenant_signature_base64 และเปลี่ยนสถานะเป็น pending_admin_sign
    GAS->>Sheets: บันทึก AuditLogs (TENANT_SIGN)
    GAS-->>Web: แสดงหน้ายืนยันรอผู้ให้เช่าลงนาม

    Admin->>Web: เข้าสู่ระบบ /#/admin/login
    Web->>GAS: POST adminLogin (Salted SHA-256 + Constant-Time)
    GAS-->>Web: ส่ง Session Token (HMAC-SHA256, 8 ชม.)
    Admin->>Web: เรียกดูรายการสัญญา (Sort by Expiry Ascending)
    Web->>GAS: POST listContractsAdmin
    GAS-->>Web: ส่งรายการสัญญา (ปิดบังเลขบัตร 1-XXXX-XXXXX-12-3)
    Admin->>Web: กดดูรูปบัตร ปชช.
    Web->>GAS: POST getIdCardImageAdmin
    GAS->>Drive: อ่านไฟล์รูปบัตรเป็น Base64 Data URL
    GAS->>Sheets: บันทึก AuditLogs (VIEW_ID_CARD)
    GAS-->>Web: แสดงรูปบัตรพร้อมลายน้ำตรวจสอบ
    Admin->>Web: ลงนามตอบรับผู้ให้เช่า
    Web->>GAS: POST submitLandlordSignatureAdmin
    GAS->>GAS: ตรวจสถานะ pending_admin_sign และคำนวณ SHA-256 Integrity Hash
    GAS->>Sheets: อัปเดตเป็น completed พร้อม landlord_signed_at และ integrity_hash
    GAS->>Sheets: บันทึก AuditLogs (LANDLORD_SIGN)
    GAS-->>Web: สัญญาเสร็จสมบูรณ์
    Admin->>Web: กดดาวน์โหลด PDF 2 หน้า
    Tenant->>Web: กดดาวน์โหลด PDF 2 หน้า (ผ่านลิงก์ Token เดิม)
```

---

## 6. แผนภาพสถานะสัญญาเช่า (Contract Lifecycle State Diagram)

```mermaid
stateDiagram-v2
    [*] --> ConsentCheck : ผู้เช่าเริ่มบทสนทนา
    ConsentCheck --> [*] : ไม่ยินยอม PDPA (ไม่เก็บข้อมูล)
    ConsentCheck --> pending_tenant_sign : ยินยอม และ API สร้างร่างสัญญาสำเร็จ

    pending_tenant_sign --> pending_admin_sign : ผู้เช่ายืนยันเจตนาและลงนามอิเล็กทรอนิกส์
    pending_admin_sign --> pending_tenant_sign : ผู้ดูแลส่งกลับแก้ไข พร้อม revision_note
    pending_admin_sign --> completed : ผู้ดูแลลงนามตอบรับ และสร้าง Integrity Hash

    completed --> purged : ลบข้อมูลทดสอบครบ 30 วัน (is_test_data = true)
    pending_tenant_sign --> purged : ลบข้อมูลทดสอบครบ 30 วัน (is_test_data = true)
    pending_admin_sign --> purged : ลบข้อมูลทดสอบครบ 30 วัน (is_test_data = true)
    purged --> [*]
```

---

## 7. วงจรมาตรการคุ้มครองข้อมูลส่วนบุคคล 4 ด้าน (PDPA 4-Safeguard Lifecycle)

```mermaid
flowchart LR
    S1["1. Explicit Consent (ขอความยินยอมชัดแจ้งก่อนเก็บข้อมูล ปฏิเสธ = หยุดทันที)"]
    S2["2. Data Minimization & Masking (ปิดบังเลขบัตรในหน้ารายการ Admin เป็น 1-XXXX-XXXXX-12-3)"]
    S3["3. Private Storage & Audit Log (รูปบัตรใน Private Drive + GAS Proxy + บันทึก VIEW_ID_CARD ทุกครั้ง)"]
    S4["4. Retention & Purge (ลบข้อมูลทดสอบและไฟล์รูปบัตรใน 30 วัน พร้อมบันทึก TestPurgeLog)"]

    S1 --> S2 --> S3 --> S4
```
