import type { BpCategory, BpRecord, BpStats, PeriodTag } from '../types/bp';

export interface BpCategoryMeta {
  category: BpCategory;
  label: string;
  shortLabel: string;
  advice: string;
  badgeBg: string;
  badgeText: string;
  dotColor: string;
  borderColor: string;
  isHigh: boolean;
  isUrgent: boolean;
}

const CATEGORY_MAP: Record<BpCategory, BpCategoryMeta> = {
  low: {
    category: 'low',
    label: '血压偏低',
    shortLabel: '偏低',
    advice: '血压略偏低，起身时放慢动作，如头晕乏力请休息并留意观察。',
    badgeBg: '#E0F2FE',
    badgeText: '#0369A1',
    dotColor: '#0284C7',
    borderColor: '#7DD3FC',
    isHigh: false,
    isUrgent: false,
  },
  normal: {
    category: 'normal',
    label: '理想正常',
    shortLabel: '理想正常',
    advice: '血压非常理想，继续坚持规律测量与健康作息。',
    badgeBg: '#DCFCE7',
    badgeText: '#15803D',
    dotColor: '#16A34A',
    borderColor: '#86EFAC',
    isHigh: false,
    isUrgent: false,
  },
  elevated: {
    category: 'elevated',
    label: '正常高值',
    shortLabel: '正常高值',
    advice: '属于正常范围内的正常高值，不是高血压，保持清淡饮食与规律监测即可。',
    badgeBg: '#E6F7F2',
    badgeText: '#0F766E',
    dotColor: '#14B8A6',
    borderColor: '#99F6E4',
    isHigh: false,
    isUrgent: false,
  },
  stage1: {
    category: 'stage1',
    label: '1级高血压（轻度）',
    shortLabel: '轻度偏高',
    advice: '血压轻度偏高，请按医嘱规律服药并持续记录。',
    badgeBg: '#FFEDD5',
    badgeText: '#C2410C',
    dotColor: '#EA580C',
    borderColor: '#FDBA74',
    isHigh: true,
    isUrgent: false,
  },
  stage2: {
    category: 'stage2',
    label: '2级高血压（中度）',
    shortLabel: '中度偏高',
    advice: '血压中度偏高，建议静坐休息后复测，复诊时给医生看记录。',
    badgeBg: '#FEE2E2',
    badgeText: '#B91C1C',
    dotColor: '#DC2626',
    borderColor: '#FCA5A5',
    isHigh: true,
    isUrgent: false,
  },
  stage3: {
    category: 'stage3',
    label: '3级高血压（重度）',
    shortLabel: '明显偏高',
    advice: '血压偏高较多！请先静坐休息 5 分钟后复测，如有不适请立即联系家人或就医。',
    badgeBg: '#FCE7F3',
    badgeText: '#9D174D',
    dotColor: '#BE123C',
    borderColor: '#F43F5E',
    isHigh: true,
    isUrgent: true,
  },
};

/**
 * 依据《中国高血压防治指南》分级（优先按最高风险等级归类）
 */
export function classifyBp(systolic: number, diastolic: number): BpCategoryMeta {
  if (systolic >= 180 || diastolic >= 110) return CATEGORY_MAP.stage3;
  if (systolic >= 160 || diastolic >= 100) return CATEGORY_MAP.stage2;
  if (systolic >= 140 || diastolic >= 90) return CATEGORY_MAP.stage1;
  if (systolic >= 120 || diastolic >= 80) return CATEGORY_MAP.elevated;
  if (systolic < 90 || diastolic < 60) return CATEGORY_MAP.low;
  return CATEGORY_MAP.normal;
}

/**
 * 计算血压值在 5 段色带（偏低 | 理想 | 正常高值 | 偏高 | 重度）上的指示点百分比位置 (4% - 96%)
 */
export function computeBpMeterPercent(systolic: number, diastolic: number): number {
  const meta = classifyBp(systolic, diastolic);
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
  switch (meta.category) {
    case 'low': {
      const t = clamp((systolic - 70) / 20, 0, 1);
      return Math.round(4 + t * 14); // 4..18
    }
    case 'normal': {
      const t = clamp((systolic - 90) / 30, 0, 1);
      return Math.round(22 + t * 16); // 22..38
    }
    case 'elevated': {
      const tSys = (systolic - 120) / 20;
      const tDia = (diastolic - 80) / 10;
      const t = clamp(Math.max(tSys, tDia), 0, 1);
      return Math.round(42 + t * 16); // 42..58
    }
    case 'stage1': {
      const t = clamp(Math.max((systolic - 140) / 20, (diastolic - 90) / 10), 0, 1);
      return Math.round(62 + t * 12); // 62..74
    }
    case 'stage2': {
      const t = clamp(Math.max((systolic - 160) / 20, (diastolic - 100) / 10), 0, 1);
      return Math.round(76 + t * 9); // 76..85
    }
    case 'stage3': {
      const t = clamp(Math.max((systolic - 180) / 30, (diastolic - 110) / 20), 0, 1);
      return Math.round(88 + t * 8); // 88..96
    }
  }
}

export interface BpValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * 生理范围与防呆逻辑校验，防止 AI 幻觉、高低压颠倒或漏读位数
 */
export function validateBpValues(
  systolic: number,
  diastolic: number,
  pulse: number | null
): BpValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!Number.isFinite(systolic) || !Number.isInteger(systolic)) {
    errors.push('请填写有效的高压（收缩压）整数');
  } else if (systolic < 50 || systolic > 280) {
    errors.push('高压数值超出合理范围（50–280），请对照血压计核对');
  }

  if (!Number.isFinite(diastolic) || !Number.isInteger(diastolic)) {
    errors.push('请填写有效的低压（舒张压）整数');
  } else if (diastolic < 30 || diastolic > 180) {
    errors.push('低压数值超出合理范围（30–180），请对照血压计核对');
  }

  if (errors.length === 0 && systolic <= diastolic) {
    errors.push('高压不能低于或等于低压，可能顺序填反了，请核对');
  }

  if (pulse !== null) {
    if (!Number.isFinite(pulse) || !Number.isInteger(pulse)) {
      errors.push('心率（脉搏）需为整数');
    } else if (pulse < 30 || pulse > 220) {
      errors.push('心率超出合理范围（30–220），请对照血压计核对');
    }
  }

  if (errors.length === 0) {
    if (systolic - diastolic < 15) {
      warnings.push('高低压差值偏小（小于15），请核对是否漏看了一位数字');
    }
    if (systolic >= 180 || diastolic >= 110) {
      warnings.push('血压明显偏高，请核对数字是否正确；若属实建议休息后复测并告知家人');
    } else if (systolic < 85 || diastolic < 50) {
      warnings.push('血压明显偏低，请核对数字是否正确');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function getPeriodTag(dateInput: Date | string): PeriodTag {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const hour = d.getHours();
  if (hour >= 5 && hour <= 10) return 'morning';
  if (hour >= 11 && hour <= 16) return 'noon';
  if (hour >= 17 && hour <= 22) return 'evening';
  return 'night';
}

export const PERIOD_LABEL_MAP: Record<PeriodTag, string> = {
  morning: '早上',
  noon: '中午',
  evening: '晚上',
  night: '夜间',
};

export function buildTtsSpeechText(
  systolic: number,
  diastolic: number,
  pulse: number | null,
  mode: 'confirm' | 'review' = 'confirm'
): string {
  const meta = classifyBp(systolic, diastolic);
  const pulsePart = pulse !== null ? `，心率 ${pulse}` : '';

  if (mode === 'review') {
    const urgentTail = meta.isUrgent
      ? '，血压偏高较多，建议静坐休息后复测或联系家人。'
      : '。';
    return `最近一次测量，高压 ${systolic}，低压 ${diastolic}${pulsePart}，属于${meta.label}${urgentTail}`;
  }

  const urgentPart = meta.isUrgent
    ? '。血压偏高较多，请休息五分钟后再测一次，或联系家人。'
    : '，请核对后保存。';
  return `识别完成，高压 ${systolic}，低压 ${diastolic}${pulsePart}，属于${meta.label}${urgentPart}`;
}

export function computeStats(records: BpRecord[]): BpStats {
  if (records.length === 0) {
    return {
      count: 0,
      avgSys: 0,
      avgDia: 0,
      avgPulse: null,
      maxSys: 0,
      minSys: 0,
      maxDia: 0,
      minDia: 0,
      normalCount: 0,
      highCount: 0,
      normalRate: 0,
    };
  }

  let sumSys = 0;
  let sumDia = 0;
  let sumPulse = 0;
  let pulseCount = 0;
  let maxSys = -Infinity;
  let minSys = Infinity;
  let maxDia = -Infinity;
  let minDia = Infinity;
  let normalCount = 0;
  let highCount = 0;

  for (const r of records) {
    sumSys += r.systolic;
    sumDia += r.diastolic;
    if (r.systolic > maxSys) maxSys = r.systolic;
    if (r.systolic < minSys) minSys = r.systolic;
    if (r.diastolic > maxDia) maxDia = r.diastolic;
    if (r.diastolic < minDia) minDia = r.diastolic;
    if (r.pulse !== null && Number.isFinite(r.pulse)) {
      sumPulse += r.pulse;
      pulseCount += 1;
    }
    const meta = classifyBp(r.systolic, r.diastolic);
    if (meta.isHigh) {
      highCount += 1;
    } else if (meta.category === 'normal' || meta.category === 'elevated') {
      normalCount += 1;
    }
  }

  const count = records.length;
  return {
    count,
    avgSys: Math.round(sumSys / count),
    avgDia: Math.round(sumDia / count),
    avgPulse: pulseCount > 0 ? Math.round(sumPulse / pulseCount) : null,
    maxSys,
    minSys,
    maxDia,
    minDia,
    normalCount,
    highCount,
    normalRate: Math.round(((count - highCount) / count) * 100),
  };
}

export function formatDateTimeCn(iso: string): {
  dateStr: string;
  timeStr: string;
  shortDate: string;
  fullStr: string;
} {
  const d = new Date(iso);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return {
    dateStr: `${y}-${m}-${day}`,
    timeStr: `${hh}:${mm}`,
    shortDate: `${m}/${day}`,
    fullStr: `${y}-${m}-${day} ${hh}:${mm}`,
  };
}

export function formatRelativeDay(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfTarget) / 86400000);
  const { timeStr } = formatDateTimeCn(iso);
  if (diffDays === 0) return `今天 ${timeStr}`;
  if (diffDays === 1) return `昨天 ${timeStr}`;
  if (diffDays === 2) return `前天 ${timeStr}`;
  return `${d.getMonth() + 1}月${d.getDate()}日 ${timeStr}`;
}
