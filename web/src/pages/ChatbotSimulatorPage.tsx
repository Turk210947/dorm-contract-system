import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Building2,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  FileCheck2,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  BotnoiCreateContractResult,
  DormSettings,
  RoomRecord,
} from '../types/contract';
import { apiClient } from '../services/apiClient';
import { calculateLeaseEndDate, formatThaiDate } from '../utils/date';
import { maskNationalId, validateThaiNationalId } from '../utils/pdpa';
import { validateEmail, validateIsoDate, validatePhone } from '../utils/validation';
import './ChatbotSimulatorPage.css';

type FlowStep =
  | 'welcome'
  | 'pdpa'
  | 'pdpa_declined'
  | 'prefix'
  | 'full_name'
  | 'national_id'
  | 'phone'
  | 'email'
  | 'registered_address'
  | 'emergency_name'
  | 'emergency_phone'
  | 'room_number'
  | 'lease_months'
  | 'start_date'
  | 'id_card_image'
  | 'summary'
  | 'submitting'
  | 'completed';

interface DraftData {
  pdpa_consent: boolean;
  prefix: string;
  full_name: string;
  national_id: string;
  phone: string;
  email: string;
  registered_address: string;
  emergency_name: string;
  emergency_phone: string;
  room_number: string;
  lease_months: number;
  start_date: string;
  id_card_base64: string;
}

type MessageKind =
  | 'text'
  | 'pdpa_card'
  | 'rooms_card'
  | 'contact_card'
  | 'image_preview'
  | 'summary_card'
  | 'contract_link_card';

interface ChatMessage {
  id: string;
  sender: 'bot' | 'user';
  kind: MessageKind;
  text?: string;
  imageUrl?: string;
  time: string;
  contractResult?: BotnoiCreateContractResult;
  roomsSnapshot?: RoomRecord[];
  dormSnapshot?: DormSettings;
}

const EMPTY_DRAFT: DraftData = {
  pdpa_consent: false,
  prefix: '',
  full_name: '',
  national_id: '',
  phone: '',
  email: '',
  registered_address: '',
  emergency_name: '',
  emergency_phone: '',
  room_number: '',
  lease_months: 12,
  start_date: '',
  id_card_base64: '',
};

const STEP_LIST: { key: FlowStep; label: string }[] = [
  { key: 'pdpa', label: '1. ความยินยอม PDPA' },
  { key: 'prefix', label: '2. คำนำหน้าชื่อ' },
  { key: 'full_name', label: '3. ชื่อ-นามสกุล' },
  { key: 'national_id', label: '4. เลขบัตรประชาชน 13 หลัก' },
  { key: 'phone', label: '5. เบอร์โทรศัพท์' },
  { key: 'email', label: '6. อีเมล' },
  { key: 'registered_address', label: '7. ที่อยู่ตามทะเบียนบ้าน' },
  { key: 'emergency_name', label: '8. ชื่อผู้ติดต่อฉุกเฉิน' },
  { key: 'emergency_phone', label: '9. เบอร์ติดต่อฉุกเฉิน' },
  { key: 'room_number', label: '10. เลือกห้องพักว่าง' },
  { key: 'lease_months', label: '11. ระยะเวลาสัญญาเช่า' },
  { key: 'start_date', label: '12. วันเริ่มสัญญาเช่า' },
  { key: 'id_card_image', label: '13. แนบรูปบัตรประชาชน' },
  { key: 'summary', label: '14. สรุป & ยืนยันสร้างสัญญา' },
];

function nowTimeStr(): string {
  const now = new Date();
  const hh = String((now.getUTCHours() + 7) % 24).padStart(2, '0');
  const mm = String(now.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function getNextMonthFirstIso(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + 1;
  const nextY = m >= 12 ? y + 1 : y;
  const nextM = m >= 12 ? 1 : m + 1;
  return `${nextY}-${String(nextM).padStart(2, '0')}-01`;
}

function getTodayPlusDaysIso(days: number): string {
  const d = new Date(Date.now() + days * 86400000);
  const bkk = new Date(d.getTime() + 7 * 3600000);
  return `${bkk.getUTCFullYear()}-${String(bkk.getUTCMonth() + 1).padStart(2, '0')}-${String(
    bkk.getUTCDate()
  ).padStart(2, '0')}`;
}

function generateSampleIdCardPng(fullName: string, nationalId: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 400;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    // Minimal SVG fallback for jsdom or non-canvas environments
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect width="640" height="400" rx="18" fill="#eef5f8" stroke="#15654e" stroke-width="6"/><text x="320" y="180" text-anchor="middle" font-size="24" font-family="sans-serif" fill="#991b1b">SAMPLE / สำหรับทดสอบระบบ IS 662110063 เท่านั้น</text><text x="320" y="230" text-anchor="middle" font-size="20" font-family="sans-serif" fill="#1e293b">${fullName || 'ผู้เช่าตัวอย่าง'}</text></svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, 640, 400);
  grad.addColorStop(0, '#eef5fa');
  grad.addColorStop(1, '#dcebf3');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 640, 400);

  // Outer border
  ctx.strokeStyle = '#15654e';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 620, 380);

  // Header strip
  ctx.fillStyle = '#164e63';
  ctx.fillRect(18, 18, 604, 56);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('บัตรประจำตัวประชาชนจำลอง (SIMULATED ID CARD)', 36, 53);

  // Photo box placeholder
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(460, 120, 130, 165);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2;
  ctx.strokeRect(460, 120, 130, 165);
  ctx.fillStyle = '#475569';
  ctx.font = '14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MOCK PHOTO', 525, 208);
  ctx.textAlign = 'left';

  // Sample fields
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText(`เลขประจำตัว: ${maskNationalId(nationalId)}`, 36, 130);
  ctx.font = '16px sans-serif';
  ctx.fillText(`ชื่อ-สกุล: ${fullName || 'ผู้เช่าตัวอย่าง ระบบทดสอบ'}`, 36, 175);
  ctx.fillText('ที่อยู่: 99 หมู่ 4 ต.สุเทพ อ.เมืองเชียงใหม่ จ.เชียงใหม่', 36, 215);
  ctx.fillText('วันออกบัตร: 1 ม.ค. 2568  |  บัตรหมดอายุ: 1 ม.ค. 2576', 36, 255);

  // Diagonal red watermark banner
  ctx.save();
  ctx.translate(320, 210);
  ctx.rotate(-0.22);
  ctx.fillStyle = 'rgba(185, 28, 28, 0.14)';
  ctx.fillRect(-300, -34, 600, 68);
  ctx.fillStyle = '#b91c1c';
  ctx.font = 'bold 21px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SAMPLE / สำหรับทดสอบระบบ IS 662110063 เท่านั้น', 0, 8);
  ctx.restore();

  // Bottom notice
  ctx.fillStyle = '#7f1d1d';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SAMPLE / สำหรับทดสอบระบบ IS 662110063 เท่านั้น — ห้ามใช้เป็นเอกสารทางราชการ', 320, 360);

  return canvas.toDataURL('image/png');
}

export const ChatbotSimulatorPage: React.FC = () => {
  const navigate = useNavigate();
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const msgSeqRef = useRef(0);

  const [step, setStep] = useState<FlowStep>('welcome');
  const [draft, setDraft] = useState<DraftData>(EMPTY_DRAFT);
  const [rooms, setRooms] = useState<RoomRecord[]>([]);
  const [dorm, setDorm] = useState<DormSettings | null>(null);
  const [inputText, setInputText] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoadingRooms, setIsLoadingRooms] = useState(false);
  const [lastResult, setLastResult] = useState<BotnoiCreateContractResult | null>(null);
  const [editReturnMode, setEditReturnMode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');
  const [lineUserId] = useState(
    () => `U_SIM_${Math.random().toString(36).slice(2, 10).toUpperCase()}`
  );

  const nextId = useCallback(() => {
    msgSeqRef.current += 1;
    return `msg-${msgSeqRef.current}`;
  }, []);

  const pushMessage = useCallback(
    (msg: Omit<ChatMessage, 'id' | 'time'>) => {
      setMessages((prev) => [...prev, { ...msg, id: nextId(), time: nowTimeStr() }]);
    },
    [nextId]
  );

  const loadRooms = useCallback(async (): Promise<RoomRecord[]> => {
    setIsLoadingRooms(true);
    try {
      const list = await apiClient.listAvailableRooms();
      setRooms(list);
      return list;
    } catch {
      setRooms([]);
      return [];
    } finally {
      setIsLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [roomList, dormData] = await Promise.all([
          apiClient.listAvailableRooms(),
          apiClient.getDormSettingsPublic(),
        ]);
        if (!active) return;
        setRooms(roomList);
        setDorm(dormData);
      } catch {
        // Handled when actions are invoked
      }
    })();

    setMessages([
      {
        id: 'init-1',
        sender: 'bot',
        kind: 'text',
        time: nowTimeStr(),
        text: 'สวัสดีครับ ยินดีต้อนรับสู่ระบบทำสัญญาเช่าอัตโนมัติ (LINE OA + Botnoi Rule-based Chatbot)\nกดเมนู “เริ่มทำสัญญาเช่า” ด้านล่าง หรือกด “เช็คห้องว่าง” เพื่อเริ่มต้นได้เลยครับ',
      },
    ]);

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (scrollEndRef.current && typeof scrollEndRef.current.scrollIntoView === 'function') {
      scrollEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages, step]);

  const startOnboarding = () => {
    setErrorBanner('');
    setEditReturnMode(false);
    setDraft(EMPTY_DRAFT);
    setStep('pdpa');
    pushMessage({ sender: 'user', kind: 'text', text: 'เริ่มทำสัญญาเช่า' });
    pushMessage({ sender: 'bot', kind: 'pdpa_card' });
  };

  const handleResetChat = () => {
    setErrorBanner('');
    setEditReturnMode(false);
    setDraft(EMPTY_DRAFT);
    setLastResult(null);
    setInputText('');
    setStep('welcome');
    setMessages([
      {
        id: nextId(),
        sender: 'bot',
        kind: 'text',
        time: nowTimeStr(),
        text: 'รีเซ็ตบทสนทนาเรียบร้อยแล้วครับ กดเมนู “เริ่มทำสัญญาเช่า” เพื่อเริ่มทดสอบรอบใหม่ได้เลย',
      },
    ]);
  };

  const handleCheckRooms = async () => {
    pushMessage({ sender: 'user', kind: 'text', text: 'เช็คห้องว่าง' });
    const list = await loadRooms();
    pushMessage({
      sender: 'bot',
      kind: 'rooms_card',
      roomsSnapshot: list,
    });
  };

  const handleCheckStatus = () => {
    pushMessage({ sender: 'user', kind: 'text', text: 'ตรวจสอบสถานะสัญญา' });
    if (lastResult) {
      pushMessage({
        sender: 'bot',
        kind: 'contract_link_card',
        contractResult: lastResult,
      });
    } else {
      pushMessage({
        sender: 'bot',
        kind: 'text',
        text: 'ยังไม่มีสัญญาที่สร้างในรอบสนทนานี้ครับ หากต้องการตรวจสอบสัญญาก่อนหน้า สามารถเปิดผ่านลิงก์เฉพาะ (/contract/<token>) หรือติดต่อผู้ดูแลหอพักได้เลยครับ',
      });
    }
  };

  const handleContactAdmin = async () => {
    pushMessage({ sender: 'user', kind: 'text', text: 'ติดต่อผู้ดูแล' });
    try {
      const data = dorm || (await apiClient.getDormSettingsPublic());
      setDorm(data);
      pushMessage({ sender: 'bot', kind: 'contact_card', dormSnapshot: data });
    } catch {
      pushMessage({
        sender: 'bot',
        kind: 'text',
        text: 'ไม่สามารถดึงข้อมูลผู้ดูแลได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง',
      });
    }
  };

  const promptForStep = useCallback(
    (targetStep: FlowStep, currentRooms: RoomRecord[]) => {
      switch (targetStep) {
        case 'prefix':
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: 'กรุณาเลือกคำนำหน้าชื่อของคุณครับ (กดปุ่มด้านล่างหรือพิมพ์เอง)',
          });
          break;
        case 'full_name':
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: 'กรุณาพิมพ์ “ชื่อ-นามสกุล” ตามบัตรประชาชนครับ (เช่น ณัฐพล วงศ์สว่าง)',
          });
          break;
        case 'national_id':
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: 'กรุณาพิมพ์เลขประจำตัวประชาชน 13 หลักครับ (ระบบตรวจสอบ Checksum mod-11 อัตโนมัติ)',
          });
          break;
        case 'phone':
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: 'กรุณาพิมพ์เบอร์โทรศัพท์ที่ติดต่อได้ครับ (เช่น 0891234567)',
          });
          break;
        case 'email':
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: 'กรุณาพิมพ์อีเมลของคุณครับ (หากไม่มี กดปุ่ม “-” ด้านล่าง)',
          });
          break;
        case 'registered_address':
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: 'กรุณาพิมพ์ที่อยู่ตามทะเบียนบ้านครับ',
          });
          break;
        case 'emergency_name':
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: 'กรุณาพิมพ์ชื่อผู้ติดต่อกรณีฉุกเฉินครับ (เช่น นางสมพร วงศ์สว่าง มารดา)',
          });
          break;
        case 'emergency_phone':
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: 'กรุณาพิมพ์เบอร์โทรศัพท์ผู้ติดต่อกรณีฉุกเฉินครับ',
          });
          break;
        case 'room_number':
          if (currentRooms.length === 0) {
            pushMessage({
              sender: 'bot',
              kind: 'text',
              text: 'ขออภัยครับ ขณะนี้ไม่พบห้องพักว่าง กรุณาติดต่อผู้ดูแลหอพัก',
            });
          } else {
            pushMessage({
              sender: 'bot',
              kind: 'text',
              text: 'กรุณาเลือกห้องพักที่ต้องการเช่าครับ (แสดงราคาค่าเช่าและเงินประกันจริงจากระบบ)',
            });
          }
          break;
        case 'lease_months':
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: 'กรุณาเลือกระยะเวลาสัญญาเช่าครับ (6 เดือน หรือ 12 เดือน)',
          });
          break;
        case 'start_date':
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: 'กรุณาระบุวันเริ่มสัญญาเช่าในรูปแบบ YYYY-MM-DD ครับ (หรือกดตัวเลือกด้านล่าง)',
          });
          break;
        case 'id_card_image':
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: 'ขั้นตอนสุดท้าย: กรุณาอัปโหลดรูปภาพบัตรประจำตัวประชาชน (เก็บไว้ใน Private Drive เท่านั้น)\nหรือกดปุ่ม “สร้างรูปบัตรประชาชนจำลองสำหรับทดสอบ” ด้านล่างได้เลยครับ',
          });
          break;
        case 'summary':
          pushMessage({ sender: 'bot', kind: 'summary_card' });
          break;
        default:
          break;
      }
    },
    [pushMessage]
  );

  const advanceAfterUpdate = useCallback(
    async (nextDraft: DraftData, currentStep: FlowStep) => {
      setDraft(nextDraft);
      if (editReturnMode && currentStep !== 'pdpa') {
        setEditReturnMode(false);
        setStep('summary');
        pushMessage({ sender: 'bot', kind: 'summary_card' });
        return;
      }

      const order: FlowStep[] = [
        'pdpa',
        'prefix',
        'full_name',
        'national_id',
        'phone',
        'email',
        'registered_address',
        'emergency_name',
        'emergency_phone',
        'room_number',
        'lease_months',
        'start_date',
        'id_card_image',
        'summary',
      ];
      const idx = order.indexOf(currentStep);
      const nextStep = idx >= 0 && idx < order.length - 1 ? order[idx + 1] : 'summary';

      let latestRooms = rooms;
      if (nextStep === 'room_number') {
        latestRooms = await loadRooms();
      }
      setStep(nextStep);
      promptForStep(nextStep, latestRooms);
    },
    [editReturnMode, loadRooms, promptForStep, pushMessage, rooms]
  );

  const handlePdpaChoice = async (consent: boolean) => {
    pushMessage({ sender: 'user', kind: 'text', text: consent ? 'ยินยอม' : 'ไม่ยินยอม' });
    if (!consent) {
      setDraft(EMPTY_DRAFT);
      setStep('pdpa_declined');
      pushMessage({
        sender: 'bot',
        kind: 'text',
        text: 'รับทราบครับ ระบบขอเคารพการตัดสินใจของคุณ และจะไม่จัดเก็บข้อมูลส่วนบุคคลใด ๆ ทั้งสิ้น\nหากเปลี่ยนใจในภายหลัง สามารถกดเมนู “เริ่มทำสัญญาเช่า” ได้ทุกเมื่อครับ',
      });
      return;
    }

    pushMessage({
      sender: 'bot',
      kind: 'text',
      text: 'ขอบคุณครับ บันทึกความยินยอม PDPA เรียบร้อยแล้ว เริ่มเก็บข้อมูลผู้เช่าตามขั้นตอนกันเลยครับ',
    });
    await advanceAfterUpdate({ ...draft, pdpa_consent: true }, 'pdpa');
  };

  const handleUserValue = async (rawVal: string) => {
    const val = rawVal.trim();
    if (!val) return;
    setInputText('');

    if (step === 'welcome' || step === 'pdpa_declined' || step === 'completed') {
      if (val.includes('เริ่ม') || val.includes('สัญญา')) {
        startOnboarding();
      } else if (val.includes('ห้อง')) {
        await handleCheckRooms();
      } else if (val.includes('สถานะ')) {
        handleCheckStatus();
      } else if (val.includes('ติดต่อ')) {
        await handleContactAdmin();
      } else {
        pushMessage({ sender: 'user', kind: 'text', text: val });
        pushMessage({
          sender: 'bot',
          kind: 'text',
          text: 'กรุณาเลือกเมนูด้านล่าง (เริ่มทำสัญญาเช่า / เช็คห้องว่าง / ตรวจสอบสถานะสัญญา / ติดต่อผู้ดูแล) ครับ',
        });
      }
      return;
    }

    if (step === 'pdpa') {
      if (val === 'ยินยอม') {
        await handlePdpaChoice(true);
      } else if (val === 'ไม่ยินยอม') {
        await handlePdpaChoice(false);
      } else {
        pushMessage({ sender: 'user', kind: 'text', text: val });
        pushMessage({
          sender: 'bot',
          kind: 'text',
          text: 'กรุณากดปุ่ม “ยินยอม” หรือ “ไม่ยินยอม” บนการ์ดด้านบนครับ',
        });
      }
      return;
    }

    pushMessage({ sender: 'user', kind: 'text', text: val });

    switch (step) {
      case 'prefix': {
        await advanceAfterUpdate({ ...draft, prefix: val }, 'prefix');
        break;
      }
      case 'full_name': {
        if (val.length < 3 || !val.includes(' ')) {
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: 'กรุณากรอกทั้งชื่อและนามสกุลคั่นด้วยเว้นวรรคครับ (เช่น ธนาวุฒิ ใจดี)',
          });
          return;
        }
        await advanceAfterUpdate({ ...draft, full_name: val }, 'full_name');
        break;
      }
      case 'national_id': {
        const digits = val.replace(/\D/g, '');
        if (!validateThaiNationalId(digits)) {
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: 'เลขประจำตัวประชาชนไม่ถูกต้องครับ (ต้องมี 13 หลักและผ่านการตรวจสอบ Checksum mod-11) กรุณาพิมพ์ใหม่อีกครั้ง',
          });
          return;
        }
        await advanceAfterUpdate({ ...draft, national_id: digits }, 'national_id');
        break;
      }
      case 'phone': {
        if (!validatePhone(val)) {
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: 'รูปแบบเบอร์โทรศัพท์ไม่ถูกต้องครับ กรุณากรอกเบอร์ไทย 9–10 หลักขึ้นต้นด้วย 0 เช่น 0891234567',
          });
          return;
        }
        await advanceAfterUpdate({ ...draft, phone: val.replace(/\D/g, '') }, 'phone');
        break;
      }
      case 'email': {
        if (!validateEmail(val)) {
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: 'รูปแบบอีเมลไม่ถูกต้องครับ กรุณากรอกอีเมลที่ถูกต้อง หรือพิมพ์ “-” หากไม่มีอีเมล',
          });
          return;
        }
        await advanceAfterUpdate({ ...draft, email: val }, 'email');
        break;
      }
      case 'registered_address': {
        if (val.length < 8) {
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: 'กรุณากรอกที่อยู่ตามทะเบียนบ้านให้ครบถ้วนขึ้นครับ (อย่างน้อย 8 ตัวอักษร)',
          });
          return;
        }
        await advanceAfterUpdate({ ...draft, registered_address: val }, 'registered_address');
        break;
      }
      case 'emergency_name': {
        if (val.length < 2) {
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: 'กรุณากรอกชื่อผู้ติดต่อกรณีฉุกเฉินครับ',
          });
          return;
        }
        await advanceAfterUpdate({ ...draft, emergency_name: val }, 'emergency_name');
        break;
      }
      case 'emergency_phone': {
        if (!validatePhone(val)) {
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: 'รูปแบบเบอร์ติดต่อฉุกเฉินไม่ถูกต้องครับ กรุณากรอกเบอร์ไทย 9–10 หลักขึ้นต้นด้วย 0',
          });
          return;
        }
        await advanceAfterUpdate({ ...draft, emergency_phone: val.replace(/\D/g, '') }, 'emergency_phone');
        break;
      }
      case 'room_number': {
        const picked = rooms.find((r) => r.room_number === val);
        if (!picked) {
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: `ไม่พบห้องว่างเลขที่ ${val} ครับ กรุณาเลือกจากรายการห้องว่างด้านล่าง`,
          });
          return;
        }
        await advanceAfterUpdate({ ...draft, room_number: picked.room_number }, 'room_number');
        break;
      }
      case 'lease_months': {
        const num = Number(val.replace(/[^\d]/g, ''));
        if (num !== 6 && num !== 12) {
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: 'กรุณาเลือกระยะเวลาสัญญาเช่าเป็น 6 เดือน หรือ 12 เดือนครับ',
          });
          return;
        }
        await advanceAfterUpdate({ ...draft, lease_months: num }, 'lease_months');
        break;
      }
      case 'start_date': {
        if (!validateIsoDate(val)) {
          pushMessage({
            sender: 'bot',
            kind: 'text',
            text: 'รูปแบบวันเริ่มสัญญาไม่ถูกต้องครับ กรุณาใช้รูปแบบ YYYY-MM-DD เช่น 2027-01-01',
          });
          return;
        }
        await advanceAfterUpdate({ ...draft, start_date: val }, 'start_date');
        break;
      }
      default:
        break;
    }
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorBanner('กรุณาเลือกไฟล์รูปภาพ (JPG / PNG / WebP) เท่านั้น');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      if (!dataUrl) return;
      setErrorBanner('');
      pushMessage({
        sender: 'user',
        kind: 'image_preview',
        imageUrl: dataUrl,
        text: `อัปโหลดรูปบัตรประชาชน (${file.name})`,
      });
      await advanceAfterUpdate({ ...draft, id_card_base64: dataUrl }, 'id_card_image');
    };
    reader.readAsDataURL(file);
    event.target.value = '';
  };

  const handleGenerateMockIdCard = async () => {
    const dataUrl = generateSampleIdCardPng(
      `${draft.prefix}${draft.full_name}`.trim(),
      draft.national_id
    );
    setErrorBanner('');
    pushMessage({
      sender: 'user',
      kind: 'image_preview',
      imageUrl: dataUrl,
      text: 'สร้างรูปบัตรประชาชนจำลองสำหรับทดสอบ',
    });
    await advanceAfterUpdate({ ...draft, id_card_base64: dataUrl }, 'id_card_image');
  };

  const handleEditField = async (targetStep: FlowStep) => {
    setEditReturnMode(true);
    let latestRooms = rooms;
    if (targetStep === 'room_number') {
      latestRooms = await loadRooms();
    }
    setStep(targetStep);
    promptForStep(targetStep, latestRooms);
  };

  const handleSubmitContract = async () => {
    setErrorBanner('');
    setStep('submitting');
    pushMessage({ sender: 'user', kind: 'text', text: 'ยืนยันข้อมูล' });

    try {
      const res = await apiClient.createContractFromChatbot({
        pdpa_consent: draft.pdpa_consent,
        line_user_id: lineUserId,
        prefix: draft.prefix,
        full_name: draft.full_name,
        national_id: draft.national_id,
        phone: draft.phone,
        email: draft.email,
        registered_address: draft.registered_address,
        emergency_name: draft.emergency_name,
        emergency_phone: draft.emergency_phone,
        room_number: draft.room_number,
        lease_months: draft.lease_months,
        start_date: draft.start_date,
        id_card_base64: draft.id_card_base64,
        is_test_data: true,
      });

      if (!res.ok || res.Result !== 'Added') {
        throw new Error(res.error || 'ไม่สามารถสร้างสัญญาได้');
      }

      setLastResult(res);
      setStep('completed');
      pushMessage({
        sender: 'bot',
        kind: 'contract_link_card',
        contractResult: res,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการสร้างสัญญา';
      setErrorBanner(msg);
      setStep('summary');
      pushMessage({
        sender: 'bot',
        kind: 'text',
        text: `ขออภัยครับ เกิดข้อผิดพลาด: ${msg} กรุณาตรวจสอบข้อมูลแล้วกด “ยืนยันข้อมูล” อีกครั้ง`,
      });
    }
  };

  const handleQuickFill = async () => {
    setErrorBanner('');
    const latestRooms = await loadRooms();
    const chosenRoom = latestRooms[0];
    if (!chosenRoom) {
      setErrorBanner('ไม่พบห้องพักว่างสำหรับ Quick Fill กรุณาเพิ่มห้องว่างในหน้า Admin ก่อน');
      return;
    }

    const sampleNationalId = '1100800543219'; // Valid Thai MOI mod-11 checksum
    const sampleStartDate = getNextMonthFirstIso();
    const sampleDraft: DraftData = {
      pdpa_consent: true,
      prefix: 'นาย',
      full_name: 'ภานุวัฒน์ สุขสันต์',
      national_id: sampleNationalId,
      phone: '0894567890',
      email: 'phanuwat.demo@cmu.ac.th',
      registered_address: '128/45 ถนนสุเทพ ตำบลสุเทพ อำเภอเมืองเชียงใหม่ จังหวัดเชียงใหม่ 50200',
      emergency_name: 'นางสมหญิง สุขสันต์ (มารดา)',
      emergency_phone: '0819876543',
      room_number: chosenRoom.room_number,
      lease_months: 12,
      start_date: sampleStartDate,
      id_card_base64: generateSampleIdCardPng('นายภานุวัฒน์ สุขสันต์', sampleNationalId),
    };

    setDraft(sampleDraft);
    setEditReturnMode(false);
    setStep('summary');
    setMessages([
      {
        id: nextId(),
        sender: 'bot',
        kind: 'text',
        time: nowTimeStr(),
        text: 'กรอกข้อมูลผู้เช่าตัวอย่างอัตโนมัติเรียบร้อยแล้วครับ (PDPA ยินยอม + เลขบัตรผ่าน checksum mod-11 + รูปบัตรจำลอง)\nตรวจสอบการ์ดสรุปข้อมูลด้านล่างแล้วกด “ยืนยันข้อมูล” เพื่อสร้างสัญญาได้ทันทีครับ',
      },
      {
        id: nextId(),
        sender: 'bot',
        kind: 'image_preview',
        time: nowTimeStr(),
        imageUrl: sampleDraft.id_card_base64,
        text: 'ตัวอย่างรูปบัตรประชาชนจำลอง',
      },
      {
        id: nextId(),
        sender: 'bot',
        kind: 'summary_card',
        time: nowTimeStr(),
      },
    ]);
  };

  const selectedRoomObj = rooms.find((r) => r.room_number === draft.room_number);
  const previewEndDate =
    draft.start_date && validateIsoDate(draft.start_date)
      ? calculateLeaseEndDate(draft.start_date, draft.lease_months || 12)
      : '';

  const currentStepIdx = STEP_LIST.findIndex((s) => s.key === step);

  const handleCopyContractLink = async (token: string) => {
    const fullUrl = `${window.location.origin}${window.location.pathname}#/contract/${token}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setCopiedLink(false);
    }
  };

  return (
    <div className="sim-page">
      <div className="sim-layout page-container">
        {/* Left Info & Quick Test Controls */}
        <aside className="sim-sidebar">
          <div className="sim-sidebar-card">
            <div className="sim-eyebrow">
              <MessageSquare size={15} />
              <span>Botnoi Rule-based Simulator</span>
            </div>
            <h1 className="sim-title">จำลองแชทบอท LINE OA (DL_ทำสัญญาเช่าหอพัก)</h1>
            <p className="sim-subtitle">
              ทดสอบกระบวนการเก็บข้อมูลผู้เช่าอัตโนมัติทีละขั้นตอน ตั้งแต่ขอความยินยอม PDPA
              ตรวจสอบเลขบัตรประชาชน 13 หลัก ดึงห้องว่างจริง ไปจนถึงสร้างลิงก์ลงนามสัญญาเช่า
            </p>

            <div className="sim-helper-actions">
              <button
                type="button"
                className="btn btn-primary sim-quickfill-btn"
                onClick={handleQuickFill}
                data-testid="quick-fill-btn"
              >
                <Sparkles size={16} />
                <span>กรอกข้อมูลผู้เช่าตัวอย่างอัตโนมัติ (Quick Fill)</span>
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleResetChat}>
                <RefreshCw size={15} />
                <span>เริ่มบทสนทนาใหม่</span>
              </button>
            </div>

            {errorBanner && (
              <div className="alert-banner alert-error sim-error-box" role="alert">
                {errorBanner}
              </div>
            )}
          </div>

          <div className="sim-sidebar-card sim-steps-card">
            <h2 className="sim-steps-heading">ลำดับขั้นตอน 14 Nodes</h2>
            <ol className="sim-steps-list">
              {STEP_LIST.map((item, idx) => {
                const isDone =
                  step === 'completed' || (currentStepIdx > -1 && idx < currentStepIdx);
                const isActive = item.key === step || (step === 'submitting' && item.key === 'summary');
                return (
                  <li
                    key={item.key}
                    className={`sim-step-item ${isDone ? 'is-done' : ''} ${isActive ? 'is-active' : ''}`}
                  >
                    <span className="sim-step-dot" aria-hidden="true" />
                    <span>{item.label}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        </aside>

        {/* Right Smartphone Frame */}
        <section className="sim-phone-col" aria-label="LINE OA Chatbot Simulator">
          <div className="line-phone">
            <div className="line-phone__notch" aria-hidden="true" />

            {/* LINE OA Header */}
            <header className="line-header">
              <div className="line-header__brand">
                <div className="line-header__avatar">
                  <Building2 size={18} />
                </div>
                <div>
                  <div className="line-header__name">
                    {dorm?.dorm_name || 'หอพักบ้านพุทธรักษา เชียงใหม่'}
                  </div>
                  <div className="line-header__sub">LINE OA • Botnoi Rule-based</div>
                </div>
              </div>
              <button
                type="button"
                className="line-header__reset"
                onClick={handleResetChat}
                title="เริ่มบทสนทนาใหม่"
                aria-label="เริ่มบทสนทนาใหม่"
              >
                <RefreshCw size={15} />
              </button>
            </header>

            {/* Chat Feed */}
            <div className="line-chat-feed" data-testid="chat-feed">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`line-msg ${msg.sender === 'user' ? 'line-msg--user' : 'line-msg--bot'}`}
                >
                  {msg.sender === 'bot' && (
                    <div className="line-msg__avatar" aria-hidden="true">
                      <Building2 size={14} />
                    </div>
                  )}

                  <div className="line-msg__content">
                    {msg.kind === 'text' && (
                      <div className="line-bubble">
                        {msg.text}
                      </div>
                    )}

                    {msg.kind === 'image_preview' && (
                      <div className="line-bubble line-bubble--media">
                        {msg.imageUrl && (
                          <img
                            src={msg.imageUrl}
                            alt={msg.text || 'รูปบัตรประชาชน'}
                            className="line-id-preview"
                          />
                        )}
                        {msg.text && <p className="line-media-caption">{msg.text}</p>}
                      </div>
                    )}

                    {msg.kind === 'pdpa_card' && (
                      <div className="flex-card" data-testid="pdpa-flex-card">
                        <div className="flex-card__header flex-card__header--brand">
                          <ShieldCheck size={17} />
                          <span>ขอความยินยอมข้อมูลส่วนบุคคล (PDPA)</span>
                        </div>
                        <div className="flex-card__body">
                          <p className="flex-card__desc">
                            ตาม <strong>พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562</strong>{' '}
                            หอพักจะเก็บข้อมูลผู้เช่าและภาพบัตรประชาชนเพื่อการจัดทำสัญญาเช่าเท่านั้น
                            ภายใต้ 4 มาตรการคุ้มครอง:
                          </p>
                          <ol className="flex-pdpa-list">
                            <li>จำกัดสิทธิเข้าถึงข้อมูลเฉพาะผู้ดูแลที่ได้รับมอบหมาย</li>
                            <li>ไม่เผยแพร่ข้อมูลแก่บุคคลภายนอกโดยมิได้รับความยินยอม</li>
                            <li>ปิดบังเลขบัตรประชาชนบางส่วนในการแสดงผลทั่วไป (Masking)</li>
                            <li>ลบข้อมูลทดสอบและจัดเก็บบันทึกภายใน 30 วันหลังสิ้นสุดการทดสอบ</li>
                          </ol>
                        </div>
                        {step === 'pdpa' && (
                          <div className="flex-card__actions">
                            <button
                              type="button"
                              className="flex-btn flex-btn--primary"
                              onClick={() => handlePdpaChoice(true)}
                            >
                              ยินยอม
                            </button>
                            <button
                              type="button"
                              className="flex-btn flex-btn--danger"
                              onClick={() => handlePdpaChoice(false)}
                            >
                              ไม่ยินยอม
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {msg.kind === 'rooms_card' && (
                      <div className="flex-card">
                        <div className="flex-card__header">
                          <Building2 size={16} />
                          <span>รายการห้องพักว่างขณะนี้</span>
                        </div>
                        <div className="flex-card__body">
                          {(msg.roomsSnapshot || rooms).length === 0 ? (
                            <p className="flex-card__desc">ขณะนี้ไม่มีห้องพักว่าง</p>
                          ) : (
                            <div className="flex-room-list">
                              {(msg.roomsSnapshot || rooms).map((room) => (
                                <div key={room.room_number} className="flex-room-item">
                                  <div>
                                    <strong>ห้อง {room.room_number}</strong>
                                    <span className="flex-room-meta">
                                      {' '}• ชั้น {room.floor} ({room.room_type})
                                    </span>
                                  </div>
                                  <div className="flex-room-price">
                                    {room.monthly_rent.toLocaleString('th-TH')} ฿/เดือน
                                    <small>
                                      ประกัน {room.security_deposit.toLocaleString('th-TH')} ฿
                                    </small>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="flex-card__actions">
                          <button
                            type="button"
                            className="flex-btn flex-btn--primary"
                            onClick={startOnboarding}
                          >
                            เริ่มทำสัญญาเช่า
                          </button>
                        </div>
                      </div>
                    )}

                    {msg.kind === 'contact_card' && (
                      <div className="flex-card">
                        <div className="flex-card__header">
                          <PhoneCall size={16} />
                          <span>ติดต่อผู้ดูแลหอพัก</span>
                        </div>
                        <div className="flex-card__body">
                          <p className="flex-kv">
                            <strong>ชื่อหอพัก:</strong> {(msg.dormSnapshot || dorm)?.dorm_name}
                          </p>
                          <p className="flex-kv">
                            <strong>ผู้ดูแล:</strong> {(msg.dormSnapshot || dorm)?.landlord_title}
                            {(msg.dormSnapshot || dorm)?.landlord_name}
                          </p>
                          <p className="flex-kv">
                            <strong>โทรศัพท์:</strong> {(msg.dormSnapshot || dorm)?.landlord_phone}
                          </p>
                          <p className="flex-kv">
                            <strong>ที่อยู่:</strong> {(msg.dormSnapshot || dorm)?.dorm_address}
                          </p>
                        </div>
                      </div>
                    )}

                    {msg.kind === 'summary_card' && (
                      <div className="flex-card" data-testid="summary-flex-card">
                        <div className="flex-card__header flex-card__header--brand">
                          <FileCheck2 size={16} />
                          <span>สรุปข้อมูลก่อนสร้างสัญญาเช่า</span>
                        </div>
                        <div className="flex-card__body flex-summary-grid">
                          <div><span>ชื่อ-นามสกุล:</span> <strong>{draft.prefix}{draft.full_name}</strong></div>
                          <div><span>เลขบัตร ปชช.:</span> <strong className="mono">{maskNationalId(draft.national_id)}</strong></div>
                          <div><span>โทรศัพท์:</span> <strong className="mono">{draft.phone}</strong></div>
                          <div><span>อีเมล:</span> <strong>{draft.email}</strong></div>
                          <div><span>ที่อยู่:</span> <strong>{draft.registered_address}</strong></div>
                          <div><span>ติดต่อฉุกเฉิน:</span> <strong>{draft.emergency_name} ({draft.emergency_phone})</strong></div>
                          <div className="flex-divider" />
                          <div><span>ห้องพัก:</span> <strong>ห้อง {draft.room_number}</strong></div>
                          {selectedRoomObj && (
                            <>
                              <div><span>ค่าเช่า/เดือน:</span> <strong>{selectedRoomObj.monthly_rent.toLocaleString('th-TH')} บาท</strong></div>
                              <div><span>เงินประกัน:</span> <strong>{selectedRoomObj.security_deposit.toLocaleString('th-TH')} บาท</strong></div>
                            </>
                          )}
                          <div><span>ระยะสัญญา:</span> <strong>{draft.lease_months} เดือน</strong></div>
                          <div><span>วันเริ่มสัญญา:</span> <strong>{formatThaiDate(draft.start_date)}</strong></div>
                          {previewEndDate && (
                            <div><span>วันสิ้นสุดสัญญา:</span> <strong>{formatThaiDate(previewEndDate)}</strong></div>
                          )}
                          <div><span>รูปบัตรประชาชน:</span> <strong>{draft.id_card_base64 ? 'แนบเรียบร้อย (Private Drive)' : 'ยังไม่ได้แนบ'}</strong></div>
                        </div>

                        {step === 'summary' && (
                          <div className="flex-card__actions flex-card__actions--stack">
                            <button
                              type="button"
                              className="flex-btn flex-btn--primary"
                              onClick={handleSubmitContract}
                              data-testid="confirm-create-contract-btn"
                            >
                              ยืนยันข้อมูล
                            </button>
                            <div className="flex-edit-row">
                              <span className="flex-edit-label">แก้ไขข้อมูล:</span>
                              <button
                                type="button"
                                className="flex-mini-btn"
                                onClick={() => handleEditField('full_name')}
                              >
                                ชื่อ
                              </button>
                              <button
                                type="button"
                                className="flex-mini-btn"
                                onClick={() => handleEditField('phone')}
                              >
                                เบอร์โทร
                              </button>
                              <button
                                type="button"
                                className="flex-mini-btn"
                                onClick={() => handleEditField('room_number')}
                              >
                                ห้องพัก
                              </button>
                              <button
                                type="button"
                                className="flex-mini-btn"
                                onClick={() => handleEditField('start_date')}
                              >
                                วันเริ่ม
                              </button>
                              <button
                                type="button"
                                className="flex-mini-btn"
                                onClick={startOnboarding}
                              >
                                เริ่มใหม่
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {msg.kind === 'contract_link_card' && msg.contractResult && (
                      <div className="flex-card flex-card--success" data-testid="contract-link-card">
                        <div className="flex-card__header flex-card__header--success">
                          <CheckCircle2 size={17} />
                          <span>สร้างสัญญาเช่าเรียบร้อยแล้ว</span>
                        </div>
                        <div className="flex-card__body flex-summary-grid">
                          <div><span>เลขที่สัญญา:</span> <strong className="mono">{msg.contractResult.contract_id}</strong></div>
                          <div><span>ห้องพัก:</span> <strong>ห้อง {msg.contractResult.room_number}</strong></div>
                          <div><span>ค่าเช่า:</span> <strong>{msg.contractResult.monthly_rent.toLocaleString('th-TH')} บาท/เดือน</strong></div>
                          <div><span>เงินประกัน:</span> <strong>{msg.contractResult.security_deposit.toLocaleString('th-TH')} บาท</strong></div>
                          <div><span>ระยะเวลา:</span> <strong>{formatThaiDate(msg.contractResult.start_date)} – {formatThaiDate(msg.contractResult.end_date)}</strong></div>
                        </div>
                        <div className="flex-card__actions flex-card__actions--stack">
                          <button
                            type="button"
                            className="flex-btn flex-btn--primary"
                            onClick={() => navigate(`/contract/${msg.contractResult!.contract_token}`)}
                          >
                            <ExternalLink size={15} />
                            <span>เปิดตรวจสอบและลงนามสัญญาเช่า</span>
                          </button>
                          <div className="flex-secondary-links">
                            <Link
                              to={`/contract/${msg.contractResult.contract_token}`}
                              className="flex-inline-link"
                            >
                              /contract/{msg.contractResult.contract_token.slice(0, 10)}...
                            </Link>
                            <button
                              type="button"
                              className="flex-mini-btn"
                              onClick={() => handleCopyContractLink(msg.contractResult!.contract_token)}
                            >
                              <Copy size={12} />
                              <span>{copiedLink ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    <span className="line-msg__time">{msg.time}</span>
                  </div>
                </div>
              ))}

              {step === 'submitting' && (
                <div className="line-typing">กำลังบันทึกข้อมูลและสร้างสัญญาเช่า...</div>
              )}
              <div ref={scrollEndRef} />
            </div>

            {/* Quick Reply Chips Bar */}
            <div className="line-quick-replies">
              {step === 'prefix' &&
                ['นาย', 'นาง', 'นางสาว', 'คุณ'].map((p) => (
                  <button
                    key={p}
                    type="button"
                    className="quick-reply-chip"
                    onClick={() => handleUserValue(p)}
                  >
                    {p}
                  </button>
                ))}

              {step === 'email' && (
                <button
                  type="button"
                  className="quick-reply-chip"
                  onClick={() => handleUserValue('-')}
                >
                  ไม่มีอีเมล (-)
                </button>
              )}

              {step === 'room_number' && (
                <>
                  {isLoadingRooms && <span className="quick-reply-note">กำลังโหลดห้องว่าง...</span>}
                  {rooms.map((room) => (
                    <button
                      key={room.room_number}
                      type="button"
                      className="quick-reply-chip quick-reply-chip--room"
                      onClick={() => handleUserValue(room.room_number)}
                    >
                      ห้อง {room.room_number} • {room.monthly_rent.toLocaleString('th-TH')}฿ (ประกัน{' '}
                      {room.security_deposit.toLocaleString('th-TH')}฿)
                    </button>
                  ))}
                </>
              )}

              {step === 'lease_months' && (
                <>
                  <button
                    type="button"
                    className="quick-reply-chip"
                    onClick={() => handleUserValue('6')}
                  >
                    6 เดือน
                  </button>
                  <button
                    type="button"
                    className="quick-reply-chip"
                    onClick={() => handleUserValue('12')}
                  >
                    12 เดือน
                  </button>
                </>
              )}

              {step === 'start_date' && (
                <>
                  <button
                    type="button"
                    className="quick-reply-chip"
                    onClick={() => handleUserValue(getNextMonthFirstIso())}
                  >
                    ต้นเดือนหน้า ({getNextMonthFirstIso()})
                  </button>
                  <button
                    type="button"
                    className="quick-reply-chip"
                    onClick={() => handleUserValue(getTodayPlusDaysIso(7))}
                  >
                    อีก 7 วัน ({getTodayPlusDaysIso(7)})
                  </button>
                </>
              )}

              {step === 'id_card_image' && (
                <div className="id-upload-bar">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={handleFileUpload}
                    aria-label="อัปโหลดรูปบัตรประชาชน"
                  />
                  <button
                    type="button"
                    className="quick-reply-chip quick-reply-chip--accent"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={14} />
                    <span>อัปโหลดรูปบัตร ปชช.</span>
                  </button>
                  <button
                    type="button"
                    className="quick-reply-chip quick-reply-chip--mock"
                    onClick={handleGenerateMockIdCard}
                  >
                    <CreditCard size={14} />
                    <span>สร้างรูปบัตรประชาชนจำลองสำหรับทดสอบ</span>
                  </button>
                </div>
              )}
            </div>

            {/* Message Input Bar */}
            <form
              className="line-composer"
              onSubmit={(e) => {
                e.preventDefault();
                handleUserValue(inputText);
              }}
            >
              <input
                type="text"
                className="line-composer__input"
                placeholder={
                  step === 'start_date'
                    ? 'YYYY-MM-DD เช่น 2027-01-01'
                    : step === 'national_id'
                    ? 'กรอกเลขบัตรประชาชน 13 หลัก'
                    : step === 'id_card_image'
                    ? 'กดปุ่มอัปโหลดหรือสร้างรูปจำลองด้านบน'
                    : 'พิมพ์ข้อความ...'
                }
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                disabled={step === 'submitting' || step === 'id_card_image'}
                aria-label="ข้อความตอบกลับแชทบอท"
              />
              <button
                type="submit"
                className="line-composer__send"
                disabled={!inputText.trim() || step === 'submitting' || step === 'id_card_image'}
                aria-label="ส่งข้อความ"
              >
                <Send size={16} />
              </button>
            </form>

            {/* 2x2 LINE Rich Menu */}
            <div className="line-rich-menu" role="group" aria-label="LINE Rich Menu">
              <button type="button" className="rich-menu-tile rich-menu-tile--primary" onClick={startOnboarding}>
                <FileCheck2 size={18} />
                <span>เริ่มทำสัญญาเช่า</span>
              </button>
              <button type="button" className="rich-menu-tile" onClick={handleCheckRooms}>
                <Building2 size={18} />
                <span>เช็คห้องว่าง</span>
              </button>
              <button type="button" className="rich-menu-tile" onClick={handleCheckStatus}>
                <CheckCircle2 size={18} />
                <span>ตรวจสอบสถานะสัญญา</span>
              </button>
              <button type="button" className="rich-menu-tile" onClick={handleContactAdmin}>
                <PhoneCall size={18} />
                <span>ติดต่อผู้ดูแล</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
