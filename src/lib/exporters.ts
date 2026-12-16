import { jsPDF } from 'jspdf';
import type { BackupPayload, BpRecord } from '../types/bp';
import {
  classifyBp,
  computeStats,
  formatDateTimeCn,
  getPeriodTag,
  PERIOD_LABEL_MAP,
} from './bpClassifier';

const FONT_STACK =
  '"PingFang SC", "Microsoft YaHei", "Noto Sans CJK SC", "Helvetica Neue", Arial, sans-serif';

const SOURCE_LABEL: Record<BpRecord['source'], string> = {
  camera_ai: '拍照识别',
  queue_ai: '离线补识别',
  manual: '手动录入',
};

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * 导出带 UTF-8 BOM 的 CSV（确保 Windows Excel 双击直接打开中文不乱码）
 */
export function generateCsvContent(records: BpRecord[]): string {
  const sorted = [...records].sort((a, b) => b.measuredAt.localeCompare(a.measuredAt));
  const headers = [
    '测量日期',
    '测量时间',
    '时段',
    '收缩压/高压(mmHg)',
    '舒张压/低压(mmHg)',
    '脉搏/心率(次/分)',
    '血压分级',
    '录入方式',
    '备注',
  ];

  const rows = sorted.map((r) => {
    const { dateStr, timeStr } = formatDateTimeCn(r.measuredAt);
    const meta = classifyBp(r.systolic, r.diastolic);
    return [
      dateStr,
      timeStr,
      PERIOD_LABEL_MAP[r.period],
      r.systolic,
      r.diastolic,
      r.pulse ?? '',
      meta.label,
      SOURCE_LABEL[r.source] ?? r.source,
      r.note ?? '',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return `\uFEFF${headers.join(',')}\r\n${rows.join('\r\n')}\r\n`;
}

/**
 * 导出 JSON 完整备份包（用于发给子女网页端导入查看，或换机数据迁移）
 */
export function generateJsonBackupContent(records: BpRecord[], patientName: string): string {
  const payload: BackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    patientName: patientName.trim(),
    records: [...records].sort((a, b) => b.measuredAt.localeCompare(a.measuredAt)),
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * 解析并校验导入的 JSON 备份文件
 */
export function parseJsonBackupContent(jsonText: string): {
  patientName?: string;
  records: BpRecord[];
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('文件不是有效的 JSON 备份文件');
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('备份文件格式不正确');
  }

  const obj = parsed as Record<string, unknown>;
  const rawList = Array.isArray(obj.records) ? obj.records : Array.isArray(parsed) ? parsed : null;
  if (!rawList) {
    throw new Error('备份文件中未找到血压记录列表（records）');
  }

  const validRecords: BpRecord[] = [];
  for (const item of rawList) {
    if (typeof item !== 'object' || item === null) continue;
    const r = item as Record<string, unknown>;
    const systolic = Number(r.systolic);
    const diastolic = Number(r.diastolic);
    if (!Number.isFinite(systolic) || !Number.isFinite(diastolic)) continue;
    if (systolic < 40 || systolic > 300 || diastolic < 20 || diastolic > 200) continue;

    const measuredAt =
      typeof r.measuredAt === 'string' && !Number.isNaN(Date.parse(r.measuredAt))
        ? r.measuredAt
        : new Date().toISOString();
    const id =
      typeof r.id === 'string' && r.id.trim() !== ''
        ? r.id
        : `imp-${Date.parse(measuredAt)}-${Math.round(systolic)}-${Math.round(diastolic)}`;
    const pulseVal =
      r.pulse === null || r.pulse === undefined || r.pulse === ''
        ? null
        : Number.isFinite(Number(r.pulse))
          ? Math.round(Number(r.pulse))
          : null;
    const period =
      r.period === 'morning' ||
      r.period === 'noon' ||
      r.period === 'evening' ||
      r.period === 'night'
        ? r.period
        : r.period === 'afternoon'
          ? 'noon'
          : getPeriodTag(measuredAt);
    const source =
      r.source === 'camera_ai' || r.source === 'manual' || r.source === 'queue_ai'
        ? r.source
        : 'manual';

    validRecords.push({
      id,
      systolic: Math.round(systolic),
      diastolic: Math.round(diastolic),
      pulse: pulseVal,
      measuredAt,
      period,
      source,
      note: typeof r.note === 'string' ? r.note : undefined,
      createdAt:
        typeof r.createdAt === 'string' && !Number.isNaN(Date.parse(r.createdAt))
          ? r.createdAt
          : measuredAt,
    });
  }

  if (validRecords.length === 0) {
    throw new Error('备份文件中没有有效的血压记录');
  }

  return {
    patientName: typeof obj.patientName === 'string' ? obj.patientName : undefined,
    records: validRecords,
  };
}

// ============================================================
// Canvas 绘图辅助：高清趋势折线图 + 趋势长图 PNG + A4 复诊 PDF
// ============================================================

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawTrendChart(
  ctx: CanvasRenderingContext2D,
  records: BpRecord[],
  box: { x: number; y: number; w: number; h: number }
) {
  const chronological = [...records]
    .sort((a, b) => a.measuredAt.localeCompare(b.measuredAt))
    .slice(-30);

  const padL = 56;
  const padR = 24;
  const padT = 30;
  const padB = 42;
  const plotX = box.x + padL;
  const plotY = box.y + padT;
  const plotW = box.w - padL - padR;
  const plotH = box.h - padT - padB;

  // 背景
  ctx.save();
  drawRoundedRect(ctx, box.x, box.y, box.w, box.h, 16);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (chronological.length === 0) {
    ctx.fillStyle = '#64748B';
    ctx.font = `18px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.fillText('暂无趋势数据', box.x + box.w / 2, box.y + box.h / 2);
    ctx.restore();
    return;
  }

  const allValues = chronological.flatMap((r) => [r.systolic, r.diastolic]);
  const minVal = Math.max(40, Math.floor((Math.min(...allValues, 60) - 10) / 10) * 10);
  const maxVal = Math.min(240, Math.ceil((Math.max(...allValues, 150) + 15) / 10) * 10);
  const range = Math.max(40, maxVal - minVal);

  const yOf = (v: number) => plotY + plotH - ((v - minVal) / range) * plotH;
  const xOf = (idx: number) =>
    chronological.length === 1
      ? plotX + plotW / 2
      : plotX + (idx / (chronological.length - 1)) * plotW;

  // 140 以上淡红警示背景区
  if (maxVal > 140) {
    const y140 = yOf(140);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.05)';
    ctx.fillRect(plotX, plotY, plotW, Math.max(0, y140 - plotY));
  }

  // 网格线与 Y 轴刻度
  ctx.font = `13px ${FONT_STACK}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const step = range > 120 ? 30 : 20;
  for (let v = minVal; v <= maxVal; v += step) {
    const y = yOf(v);
    ctx.beginPath();
    ctx.moveTo(plotX, y);
    ctx.lineTo(plotX + plotW, y);
    ctx.strokeStyle = '#F1F5F9';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#64748B';
    ctx.fillText(String(v), plotX - 10, y);
  }

  // 140 与 90 警戒虚线
  const drawRefLine = (val: number, color: string, label: string) => {
    if (val < minVal || val > maxVal) return;
    const y = yOf(val);
    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(plotX, y);
    ctx.lineTo(plotX + plotW, y);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = color;
    ctx.font = `bold 12px ${FONT_STACK}`;
    ctx.textAlign = 'right';
    ctx.fillText(label, plotX + plotW - 4, y - 9);
    ctx.restore();
  };
  drawRefLine(140, '#EA580C', '高压警戒 140');
  drawRefLine(90, '#0284C7', '低压警戒 90');

  // 画收缩压折线
  ctx.beginPath();
  chronological.forEach((r, i) => {
    const x = xOf(i);
    const y = yOf(r.systolic);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#0F766E';
  ctx.lineWidth = 3;
  ctx.stroke();

  // 画舒张压折线
  ctx.beginPath();
  chronological.forEach((r, i) => {
    const x = xOf(i);
    const y = yOf(r.diastolic);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = '#0284C7';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // 画点与数值标签（点数 <= 14 时标注数值避免重叠）
  const showValues = chronological.length <= 14;
  chronological.forEach((r, i) => {
    const x = xOf(i);
    const ys = yOf(r.systolic);
    const yd = yOf(r.diastolic);
    const isHighSys = r.systolic >= 140;
    const isHighDia = r.diastolic >= 90;

    ctx.beginPath();
    ctx.arc(x, ys, 5, 0, Math.PI * 2);
    ctx.fillStyle = isHighSys ? '#DC2626' : '#0F766E';
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, yd, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = isHighDia ? '#EA580C' : '#0284C7';
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    if (showValues) {
      ctx.font = `bold 12px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = isHighSys ? '#DC2626' : '#0F766E';
      ctx.fillText(String(r.systolic), x, ys - 12);
      ctx.fillStyle = isHighDia ? '#C2410C' : '#0369A1';
      ctx.fillText(String(r.diastolic), x, yd + 15);
    }
  });

  // X 轴日期刻度（最多均匀 6 个）
  const maxLabels = 6;
  const labelStride = Math.max(1, Math.ceil(chronological.length / maxLabels));
  ctx.font = `12px ${FONT_STACK}`;
  ctx.fillStyle = '#475569';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  chronological.forEach((r, i) => {
    if (i % labelStride === 0 || i === chronological.length - 1) {
      const { shortDate } = formatDateTimeCn(r.measuredAt);
      ctx.fillText(shortDate, xOf(i), plotY + plotH + 10);
    }
  });

  // 图例
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `bold 13px ${FONT_STACK}`;
  ctx.fillStyle = '#0F766E';
  ctx.fillRect(plotX, box.y + 10, 14, 4);
  ctx.fillText('高压(收缩压)', plotX + 20, box.y + 12);

  ctx.fillStyle = '#0284C7';
  ctx.fillRect(plotX + 125, box.y + 10, 14, 4);
  ctx.fillText('低压(舒张压)', plotX + 145, box.y + 12);

  ctx.fillStyle = '#DC2626';
  ctx.beginPath();
  ctx.arc(plotX + 258, box.y + 12, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillText('偏高点标红', plotX + 268, box.y + 12);

  ctx.restore();
}

/**
 * 一键生成「发给孩子/医生看」高清趋势长图 PNG（返回纯 base64 字符串，无 data: 前缀）
 */
export function generateSummaryPngBase64(options: {
  records: BpRecord[];
  patientName: string;
  rangeLabel: string;
}): { base64: string; dataUrl: string } {
  const { records, patientName, rangeLabel } = options;
  const sorted = [...records].sort((a, b) => b.measuredAt.localeCompare(a.measuredAt));
  const displayRows = sorted.slice(0, 40);
  const stats = computeStats(sorted);

  const width = 900;
  const headerH = 160;
  const kpiH = 132;
  const chartH = 310;
  const rowH = 50;
  const tableHeaderH = 54;
  const extraNoteH = sorted.length > displayRows.length ? 36 : 0;
  const footerH = 72;
  const totalHeight =
    headerH + 24 + kpiH + 24 + chartH + 28 + tableHeaderH + displayRows.length * rowH + extraNoteH + footerH + 36;

  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = totalHeight * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法初始化绘图画布');
  ctx.scale(dpr, dpr);

  // 背景
  ctx.fillStyle = '#F7F8F5';
  ctx.fillRect(0, 0, width, totalHeight);

  // 顶部横幅
  const grad = ctx.createLinearGradient(0, 0, width, headerH);
  grad.addColorStop(0, '#0F766E');
  grad.addColorStop(1, '#115E59');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, headerH);

  const trimmedName = patientName.trim();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `bold 34px ${FONT_STACK}`;
  ctx.textBaseline = 'top';
  ctx.fillText('血压监测报告', 36, 36);

  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = `20px ${FONT_STACK}`;
  const nowStr = formatDateTimeCn(new Date().toISOString()).fullStr;
  const namePrefix = trimmedName ? `姓名：${trimmedName}  ·  ` : '';
  ctx.fillText(`${namePrefix}统计范围：${rangeLabel}（共 ${stats.count} 次记录）`, 36, 86);
  ctx.font = `16px ${FONT_STACK}`;
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText(`生成时间：${nowStr} · 血压小本`, 36, 120);

  // 4 个核心指标卡片
  const kpiY = headerH + 24;
  const cardGap = 16;
  const cardW = (width - 72 - cardGap * 3) / 4;
  const kpiCards = [
    {
      title: '平均血压',
      value: stats.count > 0 ? `${stats.avgSys}/${stats.avgDia}` : '--',
      sub: 'mmHg',
      color: '#0F766E',
    },
    {
      title: '正常/未超标率',
      value: stats.count > 0 ? `${stats.normalRate}%` : '--',
      sub: `偏高 ${stats.highCount} 次`,
      color: stats.normalRate >= 80 ? '#15803D' : '#C2410C',
    },
    {
      title: '最高血压',
      value: stats.count > 0 ? `${stats.maxSys}/${stats.maxDia}` : '--',
      sub: `最低 ${stats.count > 0 ? `${stats.minSys}/${stats.minDia}` : '--'}`,
      color: stats.maxSys >= 140 ? '#DC2626' : '#0F766E',
    },
    {
      title: '平均心率',
      value: stats.avgPulse !== null ? `${stats.avgPulse}` : '--',
      sub: '次/分',
      color: '#0369A1',
    },
  ];

  kpiCards.forEach((card, i) => {
    const cx = 36 + i * (cardW + cardGap);
    drawRoundedRect(ctx, cx, kpiY, cardW, kpiH, 16);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.font = `16px ${FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.fillText(card.title, cx + 18, kpiY + 18);

    ctx.fillStyle = card.color;
    ctx.font = `bold 32px ${FONT_STACK}`;
    ctx.fillText(card.value, cx + 18, kpiY + 50);

    ctx.fillStyle = '#64748B';
    ctx.font = `15px ${FONT_STACK}`;
    ctx.fillText(card.sub, cx + 18, kpiY + 96);
  });

  // 趋势图
  const chartY = kpiY + kpiH + 24;
  drawTrendChart(ctx, sorted, { x: 36, y: chartY, w: width - 72, h: chartH });

  // 明细表
  let tableY = chartY + chartH + 28;
  drawRoundedRect(
    ctx,
    36,
    tableY,
    width - 72,
    tableHeaderH + displayRows.length * rowH + extraNoteH,
    16
  );
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 表头
  ctx.fillStyle = '#F1F5F9';
  drawRoundedRect(ctx, 36, tableY, width - 72, tableHeaderH, 16);
  ctx.fill();
  ctx.fillRect(36, tableY + tableHeaderH - 16, width - 72, 16);

  const cols = [
    { label: '日期时间', x: 56, align: 'left' as const },
    { label: '时段', x: 260, align: 'center' as const },
    { label: '高压', x: 375, align: 'center' as const },
    { label: '低压', x: 485, align: 'center' as const },
    { label: '心率', x: 590, align: 'center' as const },
    { label: '血压评估', x: 755, align: 'center' as const },
  ];

  ctx.fillStyle = '#334155';
  ctx.font = `bold 17px ${FONT_STACK}`;
  ctx.textBaseline = 'middle';
  cols.forEach((c) => {
    ctx.textAlign = c.align;
    ctx.fillText(c.label, c.x, tableY + tableHeaderH / 2);
  });

  tableY += tableHeaderH;
  displayRows.forEach((r, idx) => {
    const ry = tableY + idx * rowH;
    if (idx % 2 === 1) {
      ctx.fillStyle = '#FAFAF9';
      ctx.fillRect(38, ry, width - 76, rowH);
    }

    ctx.strokeStyle = '#F1F5F9';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(36, ry);
    ctx.lineTo(width - 36, ry);
    ctx.stroke();

    const { dateStr, timeStr } = formatDateTimeCn(r.measuredAt);
    const meta = classifyBp(r.systolic, r.diastolic);
    const midY = ry + rowH / 2;

    ctx.textAlign = 'left';
    ctx.fillStyle = '#1E293B';
    ctx.font = `17px ${FONT_STACK}`;
    ctx.fillText(`${dateStr} ${timeStr}`, 56, midY);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#475569';
    ctx.fillText(PERIOD_LABEL_MAP[r.period], 260, midY);

    ctx.font = `bold 21px ${FONT_STACK}`;
    ctx.fillStyle = r.systolic >= 140 ? '#DC2626' : '#0F172A';
    ctx.fillText(String(r.systolic), 375, midY);

    ctx.fillStyle = r.diastolic >= 90 ? '#DC2626' : '#0F172A';
    ctx.fillText(String(r.diastolic), 485, midY);

    ctx.font = `18px ${FONT_STACK}`;
    ctx.fillStyle = '#334155';
    ctx.fillText(r.pulse !== null ? String(r.pulse) : '--', 590, midY);

    // 彩色评估徽章
    const badgeW = 148;
    const badgeH = 32;
    drawRoundedRect(ctx, 755 - badgeW / 2, midY - badgeH / 2, badgeW, badgeH, 16);
    ctx.fillStyle = meta.badgeBg;
    ctx.fill();
    ctx.fillStyle = meta.badgeText;
    ctx.font = `bold 15px ${FONT_STACK}`;
    ctx.fillText(meta.shortLabel, 755, midY);
  });

  if (sorted.length > displayRows.length) {
    const ny = tableY + displayRows.length * rowH + 18;
    ctx.fillStyle = '#64748B';
    ctx.font = `15px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.fillText(
      `仅展示最近 ${displayRows.length} 条记录（共 ${sorted.length} 条），完整明细请导出 PDF 或 Excel`,
      width / 2,
      ny
    );
  }

  // 页脚
  ctx.fillStyle = '#94A3B8';
  ctx.font = `15px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.fillText(
    '分级参考《中国高血压防治指南》· 本记录仅作家庭监测参考，调药请遵医嘱',
    width / 2,
    totalHeight - 36
  );

  const dataUrl = canvas.toDataURL('image/png');
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  return { base64, dataUrl };
}

/**
 * 一键生成标准 A4 打印版复诊 PDF（使用高 DPI Canvas 渲染中文与图表再合成 PDF，零中文乱码）
 */
export function generateMedicalPdfBase64(options: {
  records: BpRecord[];
  patientName: string;
  rangeLabel: string;
}): string {
  const { records, patientName, rangeLabel } = options;
  const sorted = [...records].sort((a, b) => b.measuredAt.localeCompare(a.measuredAt));
  const stats = computeStats(sorted);

  // A4 像素尺寸（150 DPI 比例：1240 x 1754）
  const pageW = 1240;
  const pageH = 1754;
  const marginX = 76;
  const contentW = pageW - marginX * 2;

  const firstPageRows = 14;
  const nextPageRows = 28;
  const chunks: BpRecord[][] = [];
  if (sorted.length === 0) {
    chunks.push([]);
  } else {
    chunks.push(sorted.slice(0, firstPageRows));
    for (let i = firstPageRows; i < sorted.length; i += nextPageRows) {
      chunks.push(sorted.slice(i, i + nextPageRows));
    }
  }

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const nowStr = formatDateTimeCn(new Date().toISOString()).fullStr;

  chunks.forEach((rows, pageIndex) => {
    const canvas = document.createElement('canvas');
    canvas.width = pageW;
    canvas.height = pageH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法初始化 PDF 绘图画布');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, pageW, pageH);

    let cursorY = 72;

    if (pageIndex === 0) {
      // 医院复诊单风格页眉
      ctx.fillStyle = '#0F172A';
      ctx.font = `bold 38px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText('家庭血压长期监测复诊记录表', pageW / 2, cursorY);
      cursorY += 56;

      const trimmedPdfName = patientName.trim();
      const namePart = trimmedPdfName ? `姓名：${trimmedPdfName}    |    ` : '';
      ctx.fillStyle = '#475569';
      ctx.font = `20px ${FONT_STACK}`;
      ctx.fillText(
        `${namePart}时间范围：${rangeLabel}    |    测量次数：${stats.count} 次    |    打印日期：${nowStr.slice(0, 10)}`,
        pageW / 2,
        cursorY
      );
      cursorY += 36;

      ctx.strokeStyle = '#0F766E';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(marginX, cursorY);
      ctx.lineTo(pageW - marginX, cursorY);
      ctx.stroke();
      cursorY += 26;

      // 统计汇总条
      drawRoundedRect(ctx, marginX, cursorY, contentW, 108, 12);
      ctx.fillStyle = '#F8FAFC';
      ctx.fill();
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const summaryItems = [
        { k: '平均收缩压/舒张压', v: stats.count ? `${stats.avgSys} / ${stats.avgDia} mmHg` : '--' },
        { k: '最高血压', v: stats.count ? `${stats.maxSys} / ${stats.maxDia} mmHg` : '--' },
        { k: '最低血压', v: stats.count ? `${stats.minSys} / ${stats.minDia} mmHg` : '--' },
        { k: '平均心率', v: stats.avgPulse !== null ? `${stats.avgPulse} 次/分` : '--' },
        { k: '偏高次数(≥140/90)', v: `${stats.highCount} 次（达标率 ${stats.normalRate}%）` },
      ];
      const cellW = contentW / summaryItems.length;
      summaryItems.forEach((item, idx) => {
        const sx = marginX + idx * cellW + cellW / 2;
        ctx.textAlign = 'center';
        ctx.fillStyle = '#64748B';
        ctx.font = `17px ${FONT_STACK}`;
        ctx.fillText(item.k, sx, cursorY + 22);
        ctx.fillStyle = '#0F172A';
        ctx.font = `bold 23px ${FONT_STACK}`;
        ctx.fillText(item.v, sx, cursorY + 58);
      });
      cursorY += 130;

      // 趋势折线图
      drawTrendChart(ctx, sorted, { x: marginX, y: cursorY, w: contentW, h: 350 });
      cursorY += 376;
    } else {
      ctx.fillStyle = '#334155';
      ctx.font = `bold 24px ${FONT_STACK}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const trimmedContName = patientName.trim();
      ctx.fillText(
        trimmedContName ? `${trimmedContName} · 家庭血压监测明细（续页）` : '家庭血压监测明细（续页）',
        marginX,
        cursorY
      );
      cursorY += 46;
    }

    // 表格绘制
    const headerH = 50;
    const rowH = 52;
    const cols = [
      { label: '序号', x: marginX + 38, align: 'center' as const },
      { label: '测量日期与时间', x: marginX + 100, align: 'left' as const },
      { label: '时段', x: marginX + 390, align: 'center' as const },
      { label: '高压(mmHg)', x: marginX + 530, align: 'center' as const },
      { label: '低压(mmHg)', x: marginX + 680, align: 'center' as const },
      { label: '心率(次/分)', x: marginX + 820, align: 'center' as const },
      { label: '分级评估', x: marginX + 985, align: 'center' as const },
    ];

    ctx.fillStyle = '#0F766E';
    ctx.fillRect(marginX, cursorY, contentW, headerH);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `bold 19px ${FONT_STACK}`;
    ctx.textBaseline = 'middle';
    cols.forEach((c) => {
      ctx.textAlign = c.align;
      ctx.fillText(c.label, c.x, cursorY + headerH / 2);
    });
    cursorY += headerH;

    const baseIndex = pageIndex === 0 ? 0 : firstPageRows + (pageIndex - 1) * nextPageRows;
    rows.forEach((r, idx) => {
      const ry = cursorY + idx * rowH;
      ctx.fillStyle = idx % 2 === 0 ? '#FFFFFF' : '#F8FAFC';
      ctx.fillRect(marginX, ry, contentW, rowH);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 1;
      ctx.strokeRect(marginX, ry, contentW, rowH);

      const { fullStr } = formatDateTimeCn(r.measuredAt);
      const meta = classifyBp(r.systolic, r.diastolic);
      const midY = ry + rowH / 2;

      ctx.textAlign = 'center';
      ctx.fillStyle = '#64748B';
      ctx.font = `18px ${FONT_STACK}`;
      ctx.fillText(String(baseIndex + idx + 1), marginX + 38, midY);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#0F172A';
      ctx.fillText(fullStr, marginX + 100, midY);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#475569';
      ctx.fillText(PERIOD_LABEL_MAP[r.period], marginX + 390, midY);

      ctx.font = `bold 21px ${FONT_STACK}`;
      ctx.fillStyle = r.systolic >= 140 ? '#DC2626' : '#0F172A';
      ctx.fillText(String(r.systolic), marginX + 530, midY);

      ctx.fillStyle = r.diastolic >= 90 ? '#DC2626' : '#0F172A';
      ctx.fillText(String(r.diastolic), marginX + 680, midY);

      ctx.font = `19px ${FONT_STACK}`;
      ctx.fillStyle = '#334155';
      ctx.fillText(r.pulse !== null ? String(r.pulse) : '--', marginX + 820, midY);

      ctx.font = `bold 18px ${FONT_STACK}`;
      ctx.fillStyle = meta.badgeText;
      ctx.fillText(meta.label, marginX + 985, midY);
    });

    // 页脚页码
    ctx.fillStyle = '#64748B';
    ctx.font = `16px ${FONT_STACK}`;
    ctx.textAlign = 'left';
    ctx.fillText('血压小本 · 参考《中国高血压防治指南》分级（≥140/90 mmHg 标红）', marginX, pageH - 48);
    ctx.textAlign = 'right';
    ctx.fillText(`第 ${pageIndex + 1} / ${chunks.length} 页`, pageW - marginX, pageH - 48);

    const pageImg = canvas.toDataURL('image/jpeg', 0.92);
    if (pageIndex > 0) pdf.addPage();
    pdf.addImage(pageImg, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
  });

  const dataUri = pdf.output('datauristring');
  const commaIdx = dataUri.indexOf(',');
  return commaIdx >= 0 ? dataUri.slice(commaIdx + 1) : dataUri;
}
