import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Minus,
  Plus,
  Volume2,
  X,
  ZoomIn,
} from 'lucide-react';
import type { BpRecord, PeriodTag, RecordSource } from '../types/bp';
import {
  buildTtsSpeechText,
  classifyBp,
  getPeriodTag,
  validateBpValues,
} from '../lib/bpClassifier';
import { speakChinese, stopSpeaking } from '../lib/nativeBridge';
import { BigKeypad } from './BigKeypad';

export interface ConfirmDraft {
  id?: string;
  systolic?: number;
  diastolic?: number;
  pulse?: number | null;
  measuredAt: string;
  period?: PeriodTag;
  source: RecordSource;
  note?: string;
  imageDataUrl?: string;
  pendingTaskId?: string;
  timeSourceHint?: string;
  duplicateHint?: string;
  aiHint?: string;
}

interface ConfirmBpModalProps {
  draft: ConfirmDraft;
  ttsEnabled: boolean;
  ttsRate: number;
  onCancel: () => void;
  onSave: (
    data: Omit<BpRecord, 'id' | 'createdAt'> & { id?: string; pendingTaskId?: string }
  ) => void;
}

type ActiveField = 'systolic' | 'diastolic' | 'pulse';

export function ConfirmBpModal({
  draft,
  ttsEnabled,
  ttsRate,
  onCancel,
  onSave,
}: ConfirmBpModalProps) {
  const [sysText, setSysText] = useState(
    draft.systolic !== undefined ? String(draft.systolic) : ''
  );
  const [diaText, setDiaText] = useState(
    draft.diastolic !== undefined ? String(draft.diastolic) : ''
  );
  const [pulseText, setPulseText] = useState(
    draft.pulse !== undefined && draft.pulse !== null ? String(draft.pulse) : ''
  );
  const [note, setNote] = useState(draft.note ?? '');
  const [measuredAt, setMeasuredAt] = useState(draft.measuredAt);
  const [period, setPeriod] = useState<PeriodTag>(
    draft.period ?? getPeriodTag(draft.measuredAt)
  );
  const [activeField, setActiveField] = useState<ActiveField>(
    draft.systolic === undefined ? 'systolic' : 'systolic'
  );
  const [showKeypad, setShowKeypad] = useState(draft.source === 'manual' && !draft.id);
  const [zoomPhoto, setZoomPhoto] = useState(false);
  const [triedSave, setTriedSave] = useState(false);

  const sysNum = sysText.trim() === '' ? NaN : Number(sysText);
  const diaNum = diaText.trim() === '' ? NaN : Number(diaText);
  const pulseNum = pulseText.trim() === '' ? null : Number(pulseText);

  const validation = validateBpValues(sysNum, diaNum, pulseNum);
  const meta = validation.valid ? classifyBp(sysNum, diaNum) : null;

  // 手动输入过程中不提前弹出红框打断；仅在 AI 识别异常、点击保存、或高低压都输完且收起键盘时才显示错误
  const bothEntered = sysText.length >= 2 && diaText.length >= 2;
  const shouldShowErrors =
    validation.errors.length > 0 &&
    (triedSave ||
      draft.source === 'camera_ai' ||
      draft.source === 'queue_ai' ||
      (bothEntered && !showKeypad));

  // 拍照识别打开时自动语音播报
  useEffect(() => {
    if (
      ttsEnabled &&
      (draft.source === 'camera_ai' || draft.source === 'queue_ai') &&
      draft.systolic !== undefined &&
      draft.diastolic !== undefined
    ) {
      const check = validateBpValues(draft.systolic, draft.diastolic, draft.pulse ?? null);
      if (check.valid) {
        const speech = buildTtsSpeechText(draft.systolic, draft.diastolic, draft.pulse ?? null);
        speakChinese(speech, ttsRate);
      } else {
        speakChinese('数值可能有误，请对照照片核对后再保存', ttsRate);
      }
    }
    return () => {
      stopSpeaking();
    };
  }, [draft.source, draft.systolic, draft.diastolic, draft.pulse, ttsEnabled, ttsRate]);

  const handleReplaySpeech = () => {
    if (validation.valid) {
      speakChinese(buildTtsSpeechText(sysNum, diaNum, pulseNum), ttsRate);
    } else {
      speakChinese('请先填写正确的高压和低压数字', ttsRate);
    }
  };

  const adjustValue = (field: ActiveField, delta: number) => {
    const getSetter = () => {
      if (field === 'systolic') return [sysText, setSysText, 120] as const;
      if (field === 'diastolic') return [diaText, setDiaText, 80] as const;
      return [pulseText, setPulseText, 72] as const;
    };
    const [val, setter, fallback] = getSetter();
    const cur = val.trim() === '' ? fallback : Number(val);
    const next = Math.max(0, Math.min(300, (Number.isFinite(cur) ? cur : fallback) + delta));
    setter(String(next));
  };

  const handleDigit = (d: string) => {
    const apply = (cur: string, setter: (v: string) => void, nextField?: ActiveField) => {
      if (cur.length >= 3) return;
      const next = cur === '0' ? d : cur + d;
      setter(next);
      // 输入满 3 位且合理时自动跳下一格（如高压 128、低压 105）
      if (nextField && next.length === 3) {
        setActiveField(nextField);
      }
    };
    if (activeField === 'systolic') apply(sysText, setSysText, 'diastolic');
    else if (activeField === 'diastolic') apply(diaText, setDiaText, 'pulse');
    else apply(pulseText, setPulseText);
  };

  const handleBackspace = () => {
    if (activeField === 'systolic') setSysText((s) => s.slice(0, -1));
    else if (activeField === 'diastolic') setDiaText((s) => s.slice(0, -1));
    else setPulseText((s) => s.slice(0, -1));
  };

  const handleClear = () => {
    if (activeField === 'systolic') setSysText('');
    else if (activeField === 'diastolic') setDiaText('');
    else setPulseText('');
  };

  const stepNextField = () => {
    if (activeField === 'systolic') setActiveField('diastolic');
    else if (activeField === 'diastolic') setActiveField('pulse');
    else setShowKeypad(false);
  };

  const handleConfirm = () => {
    if (!validation.valid) {
      setTriedSave(true);
      return;
    }
    stopSpeaking();
    onSave({
      id: draft.id,
      systolic: sysNum,
      diastolic: diaNum,
      pulse: pulseNum,
      measuredAt,
      period,
      source: draft.source,
      note: note.trim() || undefined,
      pendingTaskId: draft.pendingTaskId,
    });
  };

  const toLocalDateTimeInput = (iso: string) => {
    const d = new Date(iso);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center">
      <div className="w-full max-w-md max-h-[94vh] overflow-y-auto bg-[#F3F5F8] rounded-t-[28px] sm:rounded-[28px] shadow-2xl flex flex-col">
        {/* 顶栏 */}
        <div className="sticky top-0 z-10 bg-[#F3F5F8]/95 backdrop-blur px-5 pt-4 pb-3 border-b border-slate-200/70 flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">
              {draft.id
                ? '修改血压记录'
                : draft.source === 'manual'
                  ? '手动记血压'
                  : '请核对识别结果'}
            </h2>
            {draft.aiHint && (
              <p className="text-sm text-teal-700 mt-0.5">{draft.aiHint}</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {validation.valid && (
              <button
                type="button"
                onClick={handleReplaySpeech}
                className="h-11 px-3 rounded-xl bg-teal-50 border border-teal-200 text-teal-800 flex items-center gap-1.5 font-semibold text-base active:scale-95"
              >
                <Volume2 className="w-5 h-5" />
                <span>播报</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                onCancel();
              }}
              aria-label="关闭"
              className="w-11 h-11 rounded-xl bg-slate-200/80 text-slate-700 flex items-center justify-center active:scale-95"
            >
              <X className="w-6 h-6" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {/* 血压计实拍图缩略预览 */}
          {draft.imageDataUrl && (
            <button
              type="button"
              onClick={() => setZoomPhoto(true)}
              className="w-full relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-900 group"
            >
              <img
                src={draft.imageDataUrl}
                alt="血压计照片"
                className="w-full max-h-44 object-contain mx-auto"
              />
              <span className="absolute bottom-2 right-2 px-3 py-1 rounded-full bg-black/65 text-white text-sm flex items-center gap-1">
                <ZoomIn className="w-4 h-4" />
                点图放大核对
              </span>
            </button>
          )}

          {/* 三大核心数值行：高压 / 低压 / 心率（固定靠上，避免输入时被提示框顶跳） */}
          <div className="space-y-3">
            {(
              [
                {
                  key: 'systolic' as const,
                  title: '高压（收缩压）',
                  unit: 'mmHg',
                  value: sysText,
                  highlight: sysNum >= 140,
                },
                {
                  key: 'diastolic' as const,
                  title: '低压（舒张压）',
                  unit: 'mmHg',
                  value: diaText,
                  highlight: diaNum >= 90,
                },
                {
                  key: 'pulse' as const,
                  title: '心率（脉搏 · 可选）',
                  unit: '次/分',
                  value: pulseText,
                  highlight: false,
                },
              ] as const
            ).map((item) => {
              const isActive = showKeypad && activeField === item.key;
              return (
                <div
                  key={item.key}
                  className={`rounded-2xl bg-white p-3.5 border-2 shadow-xs transition ${
                    isActive
                      ? 'border-teal-600 ring-2 ring-teal-100'
                      : 'border-transparent'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveField(item.key);
                        setShowKeypad(true);
                      }}
                      className="flex-1 text-left"
                    >
                      <div className="text-base font-semibold text-slate-600">
                        {item.title}
                      </div>
                      <div className="flex items-baseline gap-2 mt-0.5">
                        <span
                          className={`text-4xl font-extrabold tabular-nums-bp ${
                            item.value === ''
                              ? 'text-slate-300'
                              : item.highlight
                                ? 'text-red-600'
                                : 'text-slate-900'
                          }`}
                        >
                          {item.value === '' ? '---' : item.value}
                        </span>
                        <span className="text-sm text-slate-500">{item.unit}</span>
                      </div>
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={`${item.title}减一`}
                        onClick={() => adjustValue(item.key, -1)}
                        className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-800 active:scale-95"
                      >
                        <Minus className="w-6 h-6" />
                      </button>
                      <button
                        type="button"
                        aria-label={`${item.title}加一`}
                        onClick={() => adjustValue(item.key, 1)}
                        className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-800 active:scale-95"
                      >
                        <Plus className="w-6 h-6" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 展开式超大号数字键盘（紧贴数值下方，零跳动） */}
          {showKeypad && (
            <div className="pt-1">
              <div className="flex items-center justify-between mb-2 px-1">
                <span className="text-base font-bold text-teal-800">
                  正在输入：
                  {activeField === 'systolic'
                    ? '高压（收缩压）'
                    : activeField === 'diastolic'
                      ? '低压（舒张压）'
                      : '心率（脉搏）'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowKeypad(false)}
                  className="text-sm font-semibold text-slate-500 px-2 py-1"
                >
                  收起键盘
                </button>
              </div>
              <BigKeypad
                onDigit={handleDigit}
                onBackspace={handleBackspace}
                onClear={handleClear}
                onNext={stepNextField}
                nextLabel={activeField === 'pulse' ? '完成输入' : '输入下一项'}
              />
            </div>
          )}

          {/* 医学分级结论与异常告警（放在键盘下方，绝不顶跳键盘） */}
          {meta && (
            <div
              className="rounded-2xl px-4 py-3 border flex items-center justify-between gap-2"
              style={{
                backgroundColor: meta.badgeBg,
                borderColor: meta.borderColor,
                color: meta.badgeText,
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-3 h-3 rounded-full shrink-0"
                  style={{ backgroundColor: meta.dotColor }}
                />
                <span className="text-lg font-bold whitespace-nowrap truncate">
                  {meta.label}
                </span>
              </div>
              <span className="text-sm font-bold opacity-90 whitespace-nowrap shrink-0 tabular-nums-bp">
                {sysNum}/{diaNum} mmHg
              </span>
            </div>
          )}

          {shouldShowErrors && (
            <div className="rounded-2xl bg-red-50 border border-red-200 p-3.5 flex items-start gap-2.5 text-red-800">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-red-600" />
              <div className="text-sm font-medium space-y-1">
                {validation.errors.map((e) => (
                  <p key={e}>{e}</p>
                ))}
              </div>
            </div>
          )}

          {draft.duplicateHint && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 flex items-start gap-2.5 text-amber-900">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
              <div className="text-sm font-medium">{draft.duplicateHint}</div>
            </div>
          )}

          {validation.warnings.length > 0 && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 flex items-start gap-2.5 text-amber-900">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
              <div className="text-sm font-medium space-y-1">
                {validation.warnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
              </div>
            </div>
          )}

          {/* 时段切换（早 / 中 / 晚）与测量时间 */}
          <div className="grid grid-cols-1 gap-3 pt-1">
            <div className="health-card rounded-2xl px-4 py-3 space-y-2">
              <span className="text-sm font-semibold text-slate-500 block">
                测量时段（已按时间自动选好，可点选微调）
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { key: 'morning' as const, label: '🌅 早上' },
                    { key: 'noon' as const, label: '☀️ 中午' },
                    { key: 'evening' as const, label: '🌙 晚上' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setPeriod(item.key)}
                    className={`h-11 rounded-xl text-base font-bold transition ${
                      period === item.key
                        ? 'bg-teal-600 text-white shadow-xs'
                        : 'bg-[#F3F5F8] text-slate-600'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="block health-card rounded-2xl px-4 py-3 overflow-hidden">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-sm font-semibold text-slate-500">测量时间</span>
                {draft.timeSourceHint && (
                  <span className="text-xs font-bold text-teal-700 bg-teal-50 px-2 py-0.5 rounded-full whitespace-nowrap">
                    {draft.timeSourceHint}
                  </span>
                )}
              </div>
              <input
                type="datetime-local"
                value={toLocalDateTimeInput(measuredAt)}
                onChange={(e) => {
                  if (e.target.value) {
                    const nextIso = new Date(e.target.value).toISOString();
                    setMeasuredAt(nextIso);
                    setPeriod(getPeriodTag(nextIso));
                  }
                }}
                className="w-full max-w-full min-w-0 text-lg font-semibold text-slate-900 bg-transparent outline-none"
              />
            </label>

            <label className="block health-card rounded-2xl px-4 py-3">
              <span className="text-sm font-semibold text-slate-500 block mb-1">
                备注（可不填，如：服药前、刚散步回来）
              </span>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="可留空"
                className="w-full text-lg text-slate-900 bg-transparent outline-none placeholder:text-slate-400"
              />
            </label>
          </div>
        </div>

        {/* 底部固定超大确认按钮 */}
        <div className="sticky bottom-0 bg-[#F3F5F8]/95 backdrop-blur px-5 py-4 border-t border-slate-200/70 flex gap-3">
          <button
            type="button"
            onClick={() => {
              stopSpeaking();
              onCancel();
            }}
            className="h-14 px-5 rounded-2xl bg-white text-slate-700 text-lg font-bold shadow-xs active:scale-95"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className={`flex-1 h-14 rounded-2xl text-xl font-bold flex items-center justify-center gap-2 shadow-md transition active:scale-[0.98] ${
              validation.valid
                ? 'bg-gradient-to-r from-teal-600 to-teal-700 text-white'
                : 'bg-slate-300 text-slate-500'
            }`}
          >
            <Check className="w-6 h-6 stroke-[2.5]" />
            <span>确认保存</span>
          </button>
        </div>
      </div>

      {/* 全屏放大照片浮层 */}
      {zoomPhoto && draft.imageDataUrl && (
        <div
          className="fixed inset-0 z-[60] bg-black/95 flex flex-col items-center justify-center p-4"
          onClick={() => setZoomPhoto(false)}
        >
          <img
            src={draft.imageDataUrl}
            alt="放大血压计照片"
            className="max-w-full max-h-[82vh] object-contain rounded-xl"
          />
          <button
            type="button"
            onClick={() => setZoomPhoto(false)}
            className="mt-5 px-8 py-3 rounded-full bg-white text-slate-900 text-lg font-bold"
          >
            关闭放大
          </button>
        </div>
      )}
    </div>
  );
}
