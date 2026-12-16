export type PeriodTag = 'morning' | 'noon' | 'evening' | 'night';

export type BpCategory =
  | 'low'
  | 'normal'
  | 'elevated'
  | 'stage1'
  | 'stage2'
  | 'stage3';

export type RecordSource = 'camera_ai' | 'manual' | 'queue_ai';

export interface BpRecord {
  id: string;
  systolic: number;
  diastolic: number;
  pulse: number | null;
  measuredAt: string;
  period: PeriodTag;
  source: RecordSource;
  note?: string;
  createdAt: string;
}

export interface PendingPhotoTask {
  id: string;
  imageDataUrl: string;
  capturedAt: string;
  status: 'pending' | 'processing' | 'failed';
  lastError?: string;
}

export interface ReminderItem {
  id: number;
  label: string;
  hour: number;
  minute: number;
  enabled: boolean;
}

export type DisplayMode = 'standard' | 'large' | 'elderly';

export interface AppSettings {
  apiBaseUrl: string;
  apiKey: string;
  apiModel: string;
  ttsEnabled: boolean;
  ttsRate: number;
  reminders: ReminderItem[];
  patientName: string;
  displayMode: DisplayMode;
}

export interface VisionRecognitionResult {
  readable: boolean;
  systolic?: number;
  diastolic?: number;
  pulse?: number | null;
  confidence?: 'high' | 'medium' | 'low';
  reason?: string;
  rawText?: string;
}

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  patientName: string;
  records: BpRecord[];
}

export interface BpStats {
  count: number;
  avgSys: number;
  avgDia: number;
  avgPulse: number | null;
  maxSys: number;
  minSys: number;
  maxDia: number;
  minDia: number;
  normalCount: number;
  highCount: number;
  normalRate: number;
}

export interface ApiPreset {
  id: string;
  name: string;
  baseUrl: string;
  model: string;
  hint: string;
}

export const API_PRESETS: ApiPreset[] = [
  {
    id: 'deepseek',
    name: 'DeepSeek 官方（推荐）',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-flash',
    hint: '国内直连，使用 deepseek-flash 原生视觉识别',
  },
  {
    id: 'dashscope',
    name: '阿里云百炼（通义千问）',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-vl-plus',
    hint: '国内直连，OpenAI 兼容模式',
  },
  {
    id: 'zhipu',
    name: '智谱开放平台',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4v-flash',
    hint: '国内直连，轻量视觉模型',
  },
  {
    id: 'siliconflow',
    name: '硅基流动 SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'Qwen/Qwen2.5-VL-72B-Instruct',
    hint: '国内直连，多模型聚合',
  },
  {
    id: 'ark',
    name: '火山方舟（豆包视觉）',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    model: 'doubao-1-5-vision-pro-32k-250115',
    hint: '需填写您开通的视觉模型 ID 或推理接入点 ID',
  },
];
