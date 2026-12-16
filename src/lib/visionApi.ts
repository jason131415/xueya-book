import { Capacitor, CapacitorHttp } from '@capacitor/core';
import type { AppSettings, VisionRecognitionResult } from '../types/bp';
import { extractLedCloseupImages } from './imageCompressor';

const SYSTEM_PROMPT = `你是一个极度严谨的电子血压计屏幕读数识别专家。用户会发送家用或医院电子血压计屏幕照片（包含黑底发光红/白/绿 LED 数码管，以及灰底黑字 LCD 七段数码管）。

【最关键的防错规则——七段数码管未点亮底纹】
- 电子血压计（尤其是欧姆龙等黑底红字 LED 屏）每个数字位天生带有“8”字形暗灰色未通电底纹！
- 你必须**只认真正高亮发光（或深黑显色）的笔画**，**绝对不能把暗淡/未通电的灰色底纹当成数字 8**！
- 请对以下极易看错的数字逐位放大核对发光笔画：
  · 1 vs 8 / 7：数字 1 只有右侧上下两竖发光，左侧和中间横杠是暗的；
  · 7 vs 1 / 8：数字 7 比 1 多一条顶部横杠发光；
  · 0 / 3 / 5 / 6 / 9 vs 8：仔细看哪一根笔画实际没有发亮，绝不要凭直觉猜成 8。

提取目标：
1. systolic（收缩压 / 高压 / SYS / 最高血压，通常最上方，一般 70-260）
2. diastolic（舒张压 / 低压 / DIA / 最低血压，通常中间行，一般 40-160，必小于 systolic）
3. pulse（脉搏 / 心率 / PUL，通常最下方，一般 40-180；确实无脉搏才填 null）

其他规则：
- 严格忽略日期、时间（如 08:30）、记忆组号（M1/M2）、电池、心形或手臂图示。
- 若单位明显为 kPa（如 16.5 / 10.2），自动乘以 7.5 换算为 mmHg 整数。
- 若照片严重模糊、被遮挡或根本不是血压计，返回 readable: false 并简短说明原因。

请严格按以下 JSON 格式输出，且**必须先把 check 字段放在最前面**，先逐行核对每一位的发光笔画，再给出最终整数：
{"check":"高压行亮字3位:1(仅右两竖亮)-2-9;低压行亮字2位:7(顶横+右两竖亮)-1(仅右两竖亮,左半暗底纹未亮);心率行亮字2位:6-4","readable":true,"systolic":129,"diastolic":71,"pulse":64,"confidence":"high","reason":""}`;

export function buildChatCompletionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return 'https://api.deepseek.com/v1/chat/completions';
  if (trimmed.endsWith('/chat/completions')) return trimmed;
  if (/\/v\d+$/.test(trimmed)) return `${trimmed}/chat/completions`;
  return `${trimmed}/v1/chat/completions`;
}

function toIntOrUndefined(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.round(value);
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) return Math.round(parsed);
  }
  return undefined;
}

/**
 * 健壮解析大模型返回的文本（兼容纯 JSON、Markdown 代码块包裹或前后附带说明文字）
 */
export function parseVisionResponseText(content: string): VisionRecognitionResult {
  const raw = (content ?? '').trim();
  if (!raw) {
    return { readable: false, reason: '模型返回为空，请重试或手动输入', rawText: raw };
  }

  let jsonCandidate = raw;
  const fencedMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch?.[1]) {
    jsonCandidate = fencedMatch[1].trim();
  } else {
    const firstBrace = raw.indexOf('{');
    const lastBrace = raw.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      jsonCandidate = raw.slice(firstBrace, lastBrace + 1);
    }
  }

  try {
    const obj = JSON.parse(jsonCandidate) as Record<string, unknown>;
    const readable = obj.readable !== false;
    const systolic = toIntOrUndefined(obj.systolic);
    const diastolic = toIntOrUndefined(obj.diastolic);
    const pulseRaw = obj.pulse;
    const pulse = pulseRaw === null || pulseRaw === undefined || pulseRaw === ''
      ? null
      : (toIntOrUndefined(pulseRaw) ?? null);

    const confidence =
      obj.confidence === 'high' || obj.confidence === 'medium' || obj.confidence === 'low'
        ? obj.confidence
        : 'medium';
    const reason = typeof obj.reason === 'string' ? obj.reason : '';

    if (!readable) {
      return {
        readable: false,
        reason: reason || '照片中未识别到清晰的血压计读数，请重新对准屏幕拍摄',
        rawText: raw,
      };
    }

    if (systolic === undefined || diastolic === undefined) {
      return {
        readable: false,
        reason: '未能完整读出高压和低压，请重拍或手动补全',
        rawText: raw,
      };
    }

    return {
      readable: true,
      systolic,
      diastolic,
      pulse,
      confidence,
      reason,
      rawText: raw,
    };
  } catch {
    return {
      readable: false,
      reason: '识别结果格式异常，请重新拍摄或手动录入',
      rawText: raw,
    };
  }
}

async function postJson(
  url: string,
  headers: Record<string, string>,
  body: Record<string, unknown>,
  timeoutMs = 30000
): Promise<{ status: number; data: unknown }> {
  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.post({
      url,
      headers,
      data: body,
      connectTimeout: timeoutMs,
      readTimeout: timeoutMs,
    });
    return { status: res.status, data: res.data };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // keep raw text
    }
    return { status: res.status, data: parsed };
  } finally {
    clearTimeout(timer);
  }
}

function extractApiErrorMessage(status: number, data: unknown): string {
  if (status === 401) return 'API Key 无效或已过期，请到「设置」里检查 Key';
  if (status === 402) return 'API 账户余额不足，请充值或更换接口';
  if (status === 429) return '请求太频繁或额度受限，请稍后再试';
  if (status === 404) return '接口地址或模型名不存在，请检查设置中的 Base URL 和模型名';
  if (typeof data === 'object' && data !== null) {
    const errObj = (data as Record<string, unknown>).error;
    if (typeof errObj === 'object' && errObj !== null && typeof (errObj as Record<string, unknown>).message === 'string') {
      const msg = (errObj as Record<string, unknown>).message as string;
      if (msg.toLowerCase().includes('image') || msg.toLowerCase().includes('vision')) {
        return `当前模型可能不支持图片输入（${msg}），请在设置中确认视觉模型名（如 deepseek-flash）`;
      }
      return `接口报错 (${status})：${msg}`;
    }
  }
  return `识别服务返回异常（状态码 ${status}），请稍后重试`;
}

export async function recognizeBloodPressureImage(
  imageDataUrl: string,
  settings: AppSettings
): Promise<VisionRecognitionResult> {
  if (!settings.apiKey.trim()) {
    throw new Error('尚未配置视觉大模型 API Key，请先在「设置 → 子女配置」中填写');
  }

  const url = buildChatCompletionsUrl(settings.apiBaseUrl);
  const ledBundle = await extractLedCloseupImages(imageDataUrl);

  const userContent: Array<Record<string, unknown>> = ledBundle
    ? [
        {
          type: 'text',
          text: '下面共有 3 张同一张血压计照片的视图：\n- 图1：完整原图（用于确认高压/低压/脉搏三行位置）；\n- 图2：屏幕局部放大原色特写；\n- 图3：已彻底滤除未点亮暗灰“8”底纹的纯净发光笔画图。\n请**优先以图3和图2为准**逐位确认每个发光数字（切勿受图1暗灰底纹干扰），先在 check 字段写清核对结果，再输出严格 JSON。',
        },
        { type: 'image_url', image_url: { url: imageDataUrl, detail: 'high' } },
        { type: 'image_url', image_url: { url: ledBundle.closeupOriginal, detail: 'high' } },
        { type: 'image_url', image_url: { url: ledBundle.closeupClean, detail: 'high' } },
      ]
    : [
        {
          type: 'text',
          text: '请仔细放大看这张血压计屏幕，只读取真正高亮发光（或深黑显示）的数字，忽略未点亮的暗灰“8”底纹。先在 check 字段逐位核对，再输出严格 JSON。',
        },
        {
          type: 'image_url',
          image_url: {
            url: imageDataUrl,
            detail: 'high',
          },
        },
      ];

  const payload = {
    model: settings.apiModel.trim() || 'deepseek-flash',
    max_tokens: 4096,
    messages: [
      { role: 'system', content: SYSTEM_PROMPT },
      {
        role: 'user',
        content: userContent,
      },
    ],
  };

  let res: { status: number; data: unknown };
  try {
    res = await postJson(
      url,
      {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.apiKey.trim()}`,
      },
      payload,
      50000
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('AbortError') || msg.toLowerCase().includes('timeout')) {
      throw new Error('识别超时，网络较慢，照片已可暂存待网好后补识别');
    }
    throw new Error('网络连接失败，请检查 Wi-Fi 或移动数据');
  }

  if (res.status < 200 || res.status >= 300) {
    throw new Error(extractApiErrorMessage(res.status, res.data));
  }

  const data = res.data as {
    choices?: Array<{
      finish_reason?: string;
      message?: {
        content?: string | Array<{ text?: string }>;
        reasoning_content?: string;
      };
    }>;
  };
  const choice = data?.choices?.[0];
  const rawContent = choice?.message?.content;
  const textContent =
    typeof rawContent === 'string'
      ? rawContent
      : Array.isArray(rawContent)
        ? rawContent.map((p) => p.text ?? '').join('')
        : '';

  if (!textContent.trim() && choice?.finish_reason === 'length') {
    return {
      readable: false,
      reason: '模型思考内容过长导致输出截断，请稍微凑近屏幕重拍一次',
    };
  }

  return parseVisionResponseText(textContent);
}

/**
 * 轻量测试接口连通性（发送极简纯文本请求，确认地址、Key 和模型名有效）
 */
export async function testVisionConnection(settings: AppSettings): Promise<{ ok: boolean; message: string }> {
  if (!settings.apiKey.trim()) {
    return { ok: false, message: '请先输入 API Key' };
  }
  const url = buildChatCompletionsUrl(settings.apiBaseUrl);
  try {
    const res = await postJson(
      url,
      {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${settings.apiKey.trim()}`,
      },
      {
        model: settings.apiModel.trim() || 'deepseek-flash',
        max_tokens: 256,
        messages: [{ role: 'user', content: '回复 OK' }],
      },
      15000
    );
    if (res.status >= 200 && res.status < 300) {
      return { ok: true, message: `连接成功！模型 ${settings.apiModel} 响应正常` };
    }
    return { ok: false, message: extractApiErrorMessage(res.status, res.data) };
  } catch (err) {
    return {
      ok: false,
      message: `连接失败：${err instanceof Error ? err.message : '网络不可达'}`,
    };
  }
}
