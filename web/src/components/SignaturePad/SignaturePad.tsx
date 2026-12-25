import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Eraser, Undo2 } from 'lucide-react';
import './SignaturePad.css';

export interface SignaturePadProps {
  label: string;
  signerName?: string;
  disabled?: boolean;
  onConfirm: (dataUrl: string) => void;
  onCancel?: () => void;
  confirmButtonText?: string;
}

interface Point {
  x: number;
  y: number;
}

type Stroke = Point[];

const MIN_TOTAL_INK_LENGTH = 36;
const LOGICAL_HEIGHT = 200;
const STROKE_COLOR = '#0f2537';
const STROKE_WIDTH = 2.4;

function computeStrokeLength(stroke: Stroke): number {
  let len = 0;
  for (let i = 1; i < stroke.length; i += 1) {
    const dx = stroke[i].x - stroke[i - 1].x;
    const dy = stroke[i].y - stroke[i - 1].y;
    len += Math.hypot(dx, dy);
  }
  return len;
}

function totalInkLength(strokes: Stroke[]): number {
  return strokes.reduce((acc, s) => acc + computeStrokeLength(s), 0);
}

export const SignaturePad: React.FC<SignaturePadProps> = ({
  label,
  signerName,
  disabled = false,
  onConfirm,
  onCancel,
  confirmButtonText = 'ยืนยันลายมือชื่อ',
}) => {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const isDrawingRef = useRef(false);

  const [strokeCount, setStrokeCount] = useState(0);
  const [errorMessage, setErrorMessage] = useState('');

  const drawAllStrokes = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = typeof window !== 'undefined' ? Math.max(window.devicePixelRatio || 1, 1) : 1;
    const logicalWidth = canvas.width / dpr;
    const logicalHeight = canvas.height / dpr;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(dpr, dpr);

    // Clear with transparent background so PNG overlays cleanly onto the signature line
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = STROKE_COLOR;
    ctx.fillStyle = STROKE_COLOR;
    ctx.lineWidth = STROKE_WIDTH;

    const renderStroke = (stroke: Stroke) => {
      if (stroke.length === 0) return;
      if (stroke.length === 1) {
        ctx.beginPath();
        ctx.arc(stroke[0].x, stroke[0].y, STROKE_WIDTH * 0.55, 0, Math.PI * 2);
        ctx.fill();
        return;
      }

      ctx.beginPath();
      ctx.moveTo(stroke[0].x, stroke[0].y);
      for (let i = 1; i < stroke.length - 1; i += 1) {
        const midX = (stroke[i].x + stroke[i + 1].x) / 2;
        const midY = (stroke[i].y + stroke[i + 1].y) / 2;
        ctx.quadraticCurveTo(stroke[i].x, stroke[i].y, midX, midY);
      }
      const last = stroke[stroke.length - 1];
      ctx.lineTo(last.x, last.y);
      ctx.stroke();
    };

    for (const s of strokesRef.current) {
      renderStroke(s);
    }
    if (activeStrokeRef.current) {
      renderStroke(activeStrokeRef.current);
    }

    // Keep unused variables safe while avoiding lint issues
    void logicalWidth;
    void logicalHeight;
    ctx.restore();
  }, []);

  const syncCanvasSize = useCallback(() => {
    const canvas = canvasRef.current;
    const wrapper = wrapperRef.current;
    if (!canvas || !wrapper) return;

    const dpr = typeof window !== 'undefined' ? Math.max(window.devicePixelRatio || 1, 1) : 1;
    const rectWidth = Math.floor(wrapper.getBoundingClientRect().width);
    const logicalWidth = rectWidth > 40 ? rectWidth : 520;

    canvas.width = Math.round(logicalWidth * dpr);
    canvas.height = Math.round(LOGICAL_HEIGHT * dpr);
    canvas.style.width = `${logicalWidth}px`;
    canvas.style.height = `${LOGICAL_HEIGHT}px`;

    drawAllStrokes();
  }, [drawAllStrokes]);

  useEffect(() => {
    syncCanvasSize();
    const handleResize = () => syncCanvasSize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [syncCanvasSize]);

  const getRelativePoint = (clientX: number, clientY: number): Point | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const width = rect.width || 520;
    const height = rect.height || LOGICAL_HEIGHT;
    const dpr = typeof window !== 'undefined' ? Math.max(window.devicePixelRatio || 1, 1) : 1;
    const logicalWidth = canvas.width / dpr || width;
    const logicalHeight = canvas.height / dpr || height;

    return {
      x: ((clientX - rect.left) / width) * logicalWidth,
      y: ((clientY - rect.top) / height) * logicalHeight,
    };
  };

  const startStroke = (clientX: number, clientY: number) => {
    if (disabled) return;
    const point = getRelativePoint(clientX, clientY);
    if (!point) return;

    isDrawingRef.current = true;
    activeStrokeRef.current = [point];
    setErrorMessage('');
    drawAllStrokes();
  };

  const moveStroke = (clientX: number, clientY: number) => {
    if (!isDrawingRef.current || disabled || !activeStrokeRef.current) return;
    const point = getRelativePoint(clientX, clientY);
    if (!point) return;

    activeStrokeRef.current.push(point);
    drawAllStrokes();
  };

  const endStroke = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    if (activeStrokeRef.current && activeStrokeRef.current.length > 0) {
      strokesRef.current = [...strokesRef.current, activeStrokeRef.current];
      setStrokeCount(strokesRef.current.length);
    }
    activeStrokeRef.current = null;
    drawAllStrokes();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // jsdom or older browsers may not support pointer capture
    }
    startStroke(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    e.preventDefault();
    moveStroke(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    e.preventDefault();
    endStroke();
  };

  const handleUndo = () => {
    if (disabled || strokesRef.current.length === 0) return;
    strokesRef.current = strokesRef.current.slice(0, -1);
    setStrokeCount(strokesRef.current.length);
    setErrorMessage('');
    drawAllStrokes();
  };

  const handleClear = () => {
    if (disabled) return;
    strokesRef.current = [];
    activeStrokeRef.current = null;
    isDrawingRef.current = false;
    setStrokeCount(0);
    setErrorMessage('');
    drawAllStrokes();
  };

  const handleConfirm = () => {
    if (disabled) return;
    const inkLen = totalInkLength(strokesRef.current);
    if (strokesRef.current.length === 0 || inkLen < MIN_TOTAL_INK_LENGTH) {
      setErrorMessage('กรุณาลงลายมือชื่อในกรอบให้ชัดเจนก่อนกดยืนยัน');
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      setErrorMessage('กรุณาลงลายมือชื่อในกรอบให้ชัดเจนก่อนกดยืนยัน');
      return;
    }

    setErrorMessage('');
    const dataUrl = canvas.toDataURL('image/png');
    onConfirm(dataUrl);
  };

  return (
    <div className={`sig-pad ${disabled ? 'sig-pad--disabled' : ''}`}>
      <div className="sig-pad__header">
        <div>
          <h4 className="sig-pad__label">{label}</h4>
          {signerName ? (
            <p className="sig-pad__signer">ผู้ลงนาม: {signerName}</p>
          ) : (
            <p className="sig-pad__hint">ใช้นิ้วมือ ปากกา หรือเมาส์เซ็นชื่อลงในกรอบด้านล่าง</p>
          )}
        </div>
        <div className="sig-pad__tools">
          <button
            type="button"
            className="sig-pad__tool-btn"
            onClick={handleUndo}
            disabled={disabled || strokeCount === 0}
            aria-label="ย้อนกลับหนึ่งเส้น"
          >
            <Undo2 size={15} />
            <span>ย้อนกลับ</span>
          </button>
          <button
            type="button"
            className="sig-pad__tool-btn"
            onClick={handleClear}
            disabled={disabled || strokeCount === 0}
            aria-label="ล้างลายมือชื่อ"
          >
            <Eraser size={15} />
            <span>ล้าง</span>
          </button>
        </div>
      </div>

      <div ref={wrapperRef} className="sig-pad__canvas-wrap">
        <canvas
          ref={canvasRef}
          className="sig-pad__canvas"
          aria-label={label}
          data-testid="signature-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerUp}
        />
        <div className="sig-pad__baseline" aria-hidden="true">
          <span className="sig-pad__baseline-mark">×</span>
          <span className="sig-pad__baseline-line" />
        </div>
        {strokeCount === 0 && (
          <div className="sig-pad__placeholder" aria-hidden="true">
            เซ็นชื่อที่นี่
          </div>
        )}
      </div>

      {errorMessage && (
        <p className="sig-pad__error" role="alert">
          {errorMessage}
        </p>
      )}

      <div className="sig-pad__actions">
        {onCancel && (
          <button
            type="button"
            className="sig-pad__btn sig-pad__btn--secondary"
            onClick={onCancel}
            disabled={disabled}
          >
            ยกเลิก
          </button>
        )}
        <button
          type="button"
          className="sig-pad__btn sig-pad__btn--primary"
          onClick={handleConfirm}
          disabled={disabled}
        >
          <Check size={16} />
          <span>{confirmButtonText}</span>
        </button>
      </div>
    </div>
  );
};
