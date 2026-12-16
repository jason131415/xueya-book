import { useState } from 'react';
import type { BpRecord } from '../types/bp';
import { classifyBp, formatDateTimeCn, PERIOD_LABEL_MAP } from '../lib/bpClassifier';

interface TrendChartSvgProps {
  records: BpRecord[];
}

export function TrendChartSvg({ records }: TrendChartSvgProps) {
  const chronological = [...records]
    .sort((a, b) => a.measuredAt.localeCompare(b.measuredAt))
    .slice(-30);

  const [selectedId, setSelectedId] = useState<string | null>(null);

  if (chronological.length === 0) {
    return (
      <div className="health-card rounded-[24px] p-8 text-center text-slate-400 text-base">
        这段时间还没有血压记录，拍张照记下第一笔吧
      </div>
    );
  }

  const width = 360;
  const height = 220;
  const padL = 36;
  const padR = 16;
  const padT = 22;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allVals = chronological.flatMap((r) => [r.systolic, r.diastolic]);
  const minVal = Math.max(40, Math.floor((Math.min(...allVals, 60) - 10) / 10) * 10);
  const maxVal = Math.min(240, Math.ceil((Math.max(...allVals, 150) + 15) / 10) * 10);
  const range = Math.max(40, maxVal - minVal);

  const xOf = (i: number) =>
    chronological.length === 1
      ? padL + plotW / 2
      : padL + (i / (chronological.length - 1)) * plotW;
  const yOf = (v: number) => padT + plotH - ((v - minVal) / range) * plotH;

  const sysPoints = chronological.map((r, i) => `${xOf(i)},${yOf(r.systolic)}`).join(' ');
  const diaPoints = chronological.map((r, i) => `${xOf(i)},${yOf(r.diastolic)}`).join(' ');

  const ticks: number[] = [];
  const step = range > 120 ? 30 : 20;
  for (let v = minVal; v <= maxVal; v += step) {
    ticks.push(v);
  }

  const activeRecord =
    chronological.find((r) => r.id === selectedId) ??
    chronological[chronological.length - 1];
  const activeMeta = classifyBp(activeRecord.systolic, activeRecord.diastolic);
  const activeTime = formatDateTimeCn(activeRecord.measuredAt);

  const uniqueDates = new Set(
    chronological.map((r) => formatDateTimeCn(r.measuredAt).dateStr)
  );
  const allSameDay = uniqueDates.size === 1;

  // 智能 X 轴刻度：同日显示 HH:MM，跨日对相同 MM/DD 去重并保证最小像素间距
  const xTicks: Array<{ id: string; x: number; label: string }> = [];
  let lastTickX = -Infinity;
  let lastLabel = '';
  const minGapPx = 44;
  chronological.forEach((r, i) => {
    const x = xOf(i);
    const { shortDate, timeStr } = formatDateTimeCn(r.measuredAt);
    const label = allSameDay ? timeStr : shortDate;
    const isFirst = i === 0;
    const isLast = i === chronological.length - 1;
    if (isFirst) {
      xTicks.push({ id: r.id, x, label });
      lastTickX = x;
      lastLabel = label;
    } else if (isLast) {
      if (label === lastLabel && xTicks.length > 0) {
        return;
      }
      if (x - lastTickX < minGapPx && xTicks.length > 1) {
        xTicks.pop();
      }
      xTicks.push({ id: r.id, x, label });
    } else if (x - lastTickX >= minGapPx && label !== lastLabel) {
      xTicks.push({ id: r.id, x, label });
      lastTickX = x;
      lastLabel = label;
    }
  });

  return (
    <div className="health-card rounded-[24px] p-4">
      {/* 图例与选中点详情 */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 px-1">
        <div className="flex items-center gap-3 text-sm font-semibold">
          <span className="flex items-center gap-1.5 text-teal-700">
            <span className="w-3 h-3 rounded-full bg-teal-700" />
            高压
          </span>
          <span className="flex items-center gap-1.5 text-sky-700">
            <span className="w-3 h-3 rounded-full bg-sky-600" />
            低压
          </span>
          <span className="flex items-center gap-1.5 text-red-600">
            <span className="w-2.5 h-2.5 rounded-full bg-red-600" />
            超标
          </span>
        </div>
        <span className="text-xs text-slate-500">点击圆点看具体数值</span>
      </div>

      {/* 选中数据气泡条 */}
      <div className="rounded-2xl bg-[#F3F5F8] px-3.5 py-2.5 mb-2 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm text-slate-600 whitespace-nowrap truncate">
            <span className="font-semibold text-slate-900">
              {activeTime.shortDate} {activeTime.timeStr}
            </span>
            <span className="ml-1.5">· {PERIOD_LABEL_MAP[activeRecord.period]}</span>
          </div>
          <span
            className="px-2.5 py-0.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0"
            style={{ backgroundColor: activeMeta.badgeBg, color: activeMeta.badgeText }}
          >
            {activeMeta.shortLabel}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-1">
            <span className="text-xl font-extrabold tabular-nums-bp text-slate-900">
              {activeRecord.systolic}/{activeRecord.diastolic}
            </span>
            <span className="text-xs text-slate-400">mmHg</span>
          </div>
          {activeRecord.pulse !== null && (
            <span className="text-sm font-semibold text-slate-600 whitespace-nowrap shrink-0">
              心率 <span className="text-slate-900 font-bold">{activeRecord.pulse}</span> 次/分
            </span>
          )}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label="血压趋势折线图"
      >
        {/* 高压 140 以上浅红背景 */}
        {maxVal > 140 && (
          <rect
            x={padL}
            y={padT}
            width={plotW}
            height={Math.max(0, yOf(140) - padT)}
            fill="rgba(239, 68, 68, 0.05)"
          />
        )}

        {/* 横向网格线 */}
        {ticks.map((v) => (
          <g key={v}>
            <line
              x1={padL}
              y1={yOf(v)}
              x2={padL + plotW}
              y2={yOf(v)}
              stroke="#F1F5F9"
              strokeWidth={1}
            />
            <text
              x={padL - 6}
              y={yOf(v) + 4}
              textAnchor="end"
              fontSize="10"
              fill="#64748B"
            >
              {v}
            </text>
          </g>
        ))}

        {/* 140 / 90 警戒虚线 */}
        {140 >= minVal && 140 <= maxVal && (
          <g>
            <line
              x1={padL}
              y1={yOf(140)}
              x2={padL + plotW}
              y2={yOf(140)}
              stroke="#EA580C"
              strokeWidth={1.2}
              strokeDasharray="4 4"
            />
            <text
              x={padL + plotW}
              y={yOf(140) - 4}
              textAnchor="end"
              fontSize="9"
              fontWeight="bold"
              fill="#EA580C"
            >
              140
            </text>
          </g>
        )}
        {90 >= minVal && 90 <= maxVal && (
          <g>
            <line
              x1={padL}
              y1={yOf(90)}
              x2={padL + plotW}
              y2={yOf(90)}
              stroke="#0284C7"
              strokeWidth={1.2}
              strokeDasharray="4 4"
            />
            <text
              x={padL + plotW}
              y={yOf(90) - 4}
              textAnchor="end"
              fontSize="9"
              fontWeight="bold"
              fill="#0284C7"
            >
              90
            </text>
          </g>
        )}

        {/* 折线 */}
        {chronological.length > 1 && (
          <>
            <polyline
              fill="none"
              stroke="#0F766E"
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              points={sysPoints}
            />
            <polyline
              fill="none"
              stroke="#0284C7"
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              points={diaPoints}
            />
          </>
        )}

        {/* 数据圆点 */}
        {chronological.map((r, i) => {
          const cx = xOf(i);
          const ys = yOf(r.systolic);
          const yd = yOf(r.diastolic);
          const isSelected = r.id === activeRecord.id;
          return (
            <g
              key={r.id}
              onClick={() => setSelectedId(r.id)}
              className="cursor-pointer"
            >
              {isSelected && (
                <line
                  x1={cx}
                  y1={padT}
                  x2={cx}
                  y2={padT + plotH}
                  stroke="#CBD5E1"
                  strokeWidth={1.2}
                  strokeDasharray="3 3"
                />
              )}
              <circle
                cx={cx}
                cy={ys}
                r={isSelected ? 6 : 4.2}
                fill={r.systolic >= 140 ? '#DC2626' : '#0F766E'}
                stroke="#FFFFFF"
                strokeWidth={1.8}
              />
              <circle
                cx={cx}
                cy={yd}
                r={isSelected ? 5.5 : 3.8}
                fill={r.diastolic >= 90 ? '#EA580C' : '#0284C7'}
                stroke="#FFFFFF"
                strokeWidth={1.6}
              />
              {/* 扩大点击热区 */}
              <rect
                x={cx - 10}
                y={padT}
                width={20}
                height={plotH}
                fill="transparent"
              />
            </g>
          );
        })}

        {/* X 轴日期/时间刻度（自动去重防挤叠） */}
        {xTicks.map((tick) => (
          <text
            key={`x-${tick.id}`}
            x={tick.x}
            y={height - 8}
            textAnchor="middle"
            fontSize="10"
            fill="#64748B"
          >
            {tick.label}
          </text>
        ))}
      </svg>
    </div>
  );
}
