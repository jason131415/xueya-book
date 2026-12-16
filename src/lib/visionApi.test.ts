import { describe, expect, it } from 'vitest';
import { buildChatCompletionsUrl, parseVisionResponseText } from './visionApi';

describe('buildChatCompletionsUrl', () => {
  it('normalizes DeepSeek and OpenAI-compatible base URLs', () => {
    expect(buildChatCompletionsUrl('https://api.deepseek.com')).toBe(
      'https://api.deepseek.com/v1/chat/completions'
    );
    expect(buildChatCompletionsUrl('https://api.deepseek.com/')).toBe(
      'https://api.deepseek.com/v1/chat/completions'
    );
    expect(buildChatCompletionsUrl('https://api.siliconflow.cn/v1')).toBe(
      'https://api.siliconflow.cn/v1/chat/completions'
    );
    expect(buildChatCompletionsUrl('https://open.bigmodel.cn/api/paas/v4')).toBe(
      'https://open.bigmodel.cn/api/paas/v4/chat/completions'
    );
    expect(buildChatCompletionsUrl('https://example.com/v1/chat/completions')).toBe(
      'https://example.com/v1/chat/completions'
    );
  });
});

describe('parseVisionResponseText', () => {
  it('parses clean JSON response', () => {
    const res = parseVisionResponseText(
      '{"readable":true,"systolic":132,"diastolic":84,"pulse":76,"confidence":"high","reason":""}'
    );
    expect(res.readable).toBe(true);
    expect(res.systolic).toBe(132);
    expect(res.diastolic).toBe(84);
    expect(res.pulse).toBe(76);
    expect(res.confidence).toBe('high');
  });

  it('parses JSON wrapped in markdown code fence and null pulse', () => {
    const res = parseVisionResponseText(
      '识别结果如下：\n```json\n{"readable": true, "systolic": "146", "diastolic": "91", "pulse": null, "confidence": "medium"}\n```'
    );
    expect(res.readable).toBe(true);
    expect(res.systolic).toBe(146);
    expect(res.diastolic).toBe(91);
    expect(res.pulse).toBeNull();
  });

  it('handles unreadable photo and malformed response gracefully', () => {
    const blurry = parseVisionResponseText(
      '{"readable":false,"reason":"屏幕反光严重看不清数字"}'
    );
    expect(blurry.readable).toBe(false);
    expect(blurry.reason).toContain('反光');

    const bad = parseVisionResponseText('这不是JSON');
    expect(bad.readable).toBe(false);
  });
});
