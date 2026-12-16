import { Delete } from 'lucide-react';

interface BigKeypadProps {
  onDigit: (digit: string) => void;
  onBackspace: () => void;
  onClear: () => void;
  onNext?: () => void;
  nextLabel?: string;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function BigKeypad({
  onDigit,
  onBackspace,
  onClear,
  onNext,
  nextLabel = '下一项',
}: BigKeypadProps) {
  return (
    <div className="grid grid-cols-3 gap-2.5 select-none">
      {KEYS.map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => onDigit(k)}
          className="h-15 rounded-2xl bg-white border border-slate-200 text-3xl font-bold text-slate-900 shadow-xs active:scale-95 active:bg-teal-50 transition"
        >
          {k}
        </button>
      ))}
      <button
        type="button"
        onClick={onClear}
        className="h-15 rounded-2xl bg-slate-100 border border-slate-200 text-lg font-semibold text-slate-600 active:scale-95 active:bg-slate-200 transition"
      >
        清空
      </button>
      <button
        type="button"
        onClick={() => onDigit('0')}
        className="h-15 rounded-2xl bg-white border border-slate-200 text-3xl font-bold text-slate-900 shadow-xs active:scale-95 active:bg-teal-50 transition"
      >
        0
      </button>
      <button
        type="button"
        onClick={onBackspace}
        aria-label="删除一位"
        className="h-15 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 active:scale-95 active:bg-slate-200 transition"
      >
        <Delete className="w-7 h-7" />
      </button>
      {onNext && (
        <button
          type="button"
          onClick={onNext}
          className="col-span-3 h-13 rounded-2xl bg-teal-50 border border-teal-200 text-teal-800 text-lg font-bold active:scale-[0.99] transition"
        >
          {nextLabel}
        </button>
      )}
    </div>
  );
}
