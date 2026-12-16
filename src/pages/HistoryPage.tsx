import { useMemo, useState } from 'react';
import { Heart, Pencil, Share2, Trash2 } from 'lucide-react';
import type { BpRecord } from '../types/bp';
import {
  classifyBp,
  computeStats,
  formatDateTimeCn,
  PERIOD_LABEL_MAP,
} from '../lib/bpClassifier';
import { filterRecordsByDays } from '../lib/db';
import { TrendChartSvg } from '../components/TrendChartSvg';

interface HistoryPageProps {
  records: BpRecord[];
  onEdit: (record: BpRecord) => void;
  onDelete: (id: string) => void;
  onOpenShare: () => void;
}

type RangeKey = 7 | 30 | 90 | 'all';

const RANGES: Array<{ key: RangeKey; label: string }> = [
  { key: 7, label: '7天' },
  { key: 30, label: '30天' },
  { key: 90, label: '90天' },
  { key: 'all', label: '全部' },
];

export function HistoryPage({
  records,
  onEdit,
  onDelete,
  onOpenShare,
}: HistoryPageProps) {
  const [range, setRange] = useState<RangeKey>(30);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => filterRecordsByDays(records, range), [records, range]);
  const stats = useMemo(() => computeStats(filtered), [filtered]);

  const grouped = useMemo(() => {
    const map = new Map<string, BpRecord[]>();
    for (const r of filtered) {
      const { dateStr } = formatDateTimeCn(r.measuredAt);
      const list = map.get(dateStr) ?? [];
      list.push(r);
      map.set(dateStr, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-center justify-between pt-1 px-0.5">
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">历史趋势</h1>
        <button
          type="button"
          onClick={onOpenShare}
          className="h-9 px-3.5 rounded-full bg-teal-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-teal-700/20 active:scale-95 transition"
        >
          <Share2 className="w-3.5 h-3.5" />
          <span>分享 / 报告</span>
        </button>
      </div>

      {/* 苹果风格分段切换条 */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-slate-200/70">
        {RANGES.map((opt) => (
          <button
            key={String(opt.key)}
            type="button"
            onClick={() => setRange(opt.key)}
            className={`h-9 rounded-xl text-sm font-bold transition ${
              range === opt.key
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-500'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* 汇总 KPI 条（无硬边框轻阴影） */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="health-card rounded-[20px] p-3.5 text-center">
          <div className="text-xs font-semibold text-slate-400">平均血压</div>
          <div className="text-xl font-extrabold tabular-nums-bp text-slate-900 mt-1">
            {stats.count > 0 ? `${stats.avgSys}/${stats.avgDia}` : '--'}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">共 {stats.count} 次</div>
        </div>
        <div className="health-card rounded-[20px] p-3.5 text-center">
          <div className="text-xs font-semibold text-slate-400">未超标率</div>
          <div
            className={`text-xl font-extrabold tabular-nums-bp mt-1 ${
              stats.normalRate >= 80 ? 'text-emerald-600' : 'text-amber-600'
            }`}
          >
            {stats.count > 0 ? `${stats.normalRate}%` : '--'}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">偏高 {stats.highCount} 次</div>
        </div>
        <div className="health-card rounded-[20px] p-3.5 text-center">
          <div className="text-xs font-semibold text-slate-400">平均心率</div>
          <div className="text-xl font-extrabold tabular-nums-bp text-rose-500 mt-1">
            {stats.avgPulse !== null ? stats.avgPulse : '--'}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">次/分</div>
        </div>
      </div>

      {/* 交互趋势折线图 */}
      <TrendChartSvg records={filtered} />

      {/* 按日期分组明细 */}
      <div className="space-y-4">
        {grouped.map(([dateStr, items]) => (
          <div key={dateStr} className="space-y-2">
            <div className="text-xs font-bold text-slate-400 px-1.5 tracking-wide">
              {dateStr}
            </div>
            <div className="health-card rounded-[22px] divide-y divide-slate-100 overflow-hidden">
              {items.map((r) => {
                const meta = classifyBp(r.systolic, r.diastolic);
                const { timeStr } = formatDateTimeCn(r.measuredAt);
                const isConfirming = confirmDeleteId === r.id;
                return (
                  <div key={r.id} className="p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-sm font-bold text-slate-700 tabular-nums-bp">
                          {timeStr}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold">
                          {PERIOD_LABEL_MAP[r.period]}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {r.source === 'manual' ? '手动' : '拍照'}
                        </span>
                      </div>
                      <span
                        className="px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0"
                        style={{ backgroundColor: meta.badgeBg, color: meta.badgeText }}
                      >
                        {meta.shortLabel}
                      </span>
                    </div>

                    <div className="flex items-end justify-between mt-2">
                      <div className="flex items-baseline gap-3">
                        <div>
                          <span
                            className={`text-3xl font-extrabold tabular-nums-bp ${
                              r.systolic >= 140 ? 'text-rose-600' : 'text-slate-900'
                            }`}
                          >
                            {r.systolic}
                          </span>
                          <span className="text-lg text-slate-300 mx-1">/</span>
                          <span
                            className={`text-3xl font-extrabold tabular-nums-bp ${
                              r.diastolic >= 90 ? 'text-rose-600' : 'text-slate-900'
                            }`}
                          >
                            {r.diastolic}
                          </span>
                          <span className="text-[11px] text-slate-400 ml-1">mmHg</span>
                        </div>
                        {r.pulse !== null && (
                          <div className="flex items-center gap-1 text-sm font-semibold text-slate-500">
                            <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500" />
                            <span className="text-slate-800 font-bold tabular-nums-bp">
                              {r.pulse}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {isConfirming ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                onDelete(r.id);
                                setConfirmDeleteId(null);
                              }}
                              className="px-3 py-1.5 rounded-full bg-rose-600 text-white text-xs font-bold"
                            >
                              确认删
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1.5 rounded-full bg-slate-100 text-slate-600 text-xs font-bold"
                            >
                              取消
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              aria-label="修改记录"
                              onClick={() => onEdit(r)}
                              className="w-8 h-8 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center active:scale-95"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="删除记录"
                              onClick={() => setConfirmDeleteId(r.id)}
                              className="w-8 h-8 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center active:scale-95"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {r.note && (
                      <div className="mt-2 text-xs text-slate-500 bg-slate-50 rounded-xl px-3 py-1.5">
                        备注：{r.note}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
