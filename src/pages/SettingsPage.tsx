import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  KeyRound,
  Loader2,
  Sparkles,
  Type,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { API_PRESETS, type AppSettings, type DisplayMode } from '../types/bp';
import { testVisionConnection } from '../lib/visionApi';
import {
  scheduleTestReminder,
  speakChinese,
  syncDailyReminders,
} from '../lib/nativeBridge';

interface SettingsPageProps {
  settings: AppSettings;
  recordCount: number;
  demoCount: number;
  autoOpenApiModal?: boolean;
  onConsumeAutoOpenApiModal?: () => void;
  onUpdateSettings: (next: AppSettings) => Promise<void>;
  onImportJsonText: (text: string, mode: 'merge' | 'replace') => Promise<void>;
  onLoadDemoData: () => Promise<void>;
  onClearDemoData: () => Promise<void>;
  onNotify: (msg: string) => void;
}

function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 3)}••••••${trimmed.slice(-4)}`;
}

export function SettingsPage({
  settings,
  recordCount,
  demoCount,
  autoOpenApiModal,
  onConsumeAutoOpenApiModal,
  onUpdateSettings,
  onImportJsonText,
  onLoadDemoData,
  onClearDemoData,
  onNotify,
}: SettingsPageProps) {
  const [dataOpen, setDataOpen] = useState(false);
  const [apiModalOpen, setApiModalOpen] = useState(Boolean(autoOpenApiModal));
  const [editingKey, setEditingKey] = useState(!settings.apiKey.trim());
  const [newKeyInput, setNewKeyInput] = useState('');
  const [testingApi, setTestingApi] = useState(false);
  const [apiStatus, setApiStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const tapCountRef = useRef(0);
  const tapResetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (autoOpenApiModal) {
      setApiModalOpen(true);
      setEditingKey(!settings.apiKey.trim());
      onConsumeAutoOpenApiModal?.();
    }
  }, [autoOpenApiModal, onConsumeAutoOpenApiModal, settings.apiKey]);

  const patch = async (partial: Partial<AppSettings>) => {
    const next = { ...settings, ...partial };
    await onUpdateSettings(next);
  };

  const handleToggleReminder = async (id: number, enabled: boolean) => {
    const nextReminders = settings.reminders.map((r) =>
      r.id === id ? { ...r, enabled } : r
    );
    const next = { ...settings, reminders: nextReminders };
    await onUpdateSettings(next);
    const res = await syncDailyReminders(nextReminders);
    onNotify(res.message);
  };

  const handleChangeReminderTime = async (id: number, timeStr: string) => {
    const [hStr, mStr] = timeStr.split(':');
    const hour = Number(hStr);
    const minute = Number(mStr);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) return;
    const nextReminders = settings.reminders.map((r) =>
      r.id === id ? { ...r, hour, minute } : r
    );
    const next = { ...settings, reminders: nextReminders };
    await onUpdateSettings(next);
    if (nextReminders.some((r) => r.enabled)) {
      const res = await syncDailyReminders(nextReminders);
      onNotify(res.message);
    }
  };

  const handleTestReminder = async () => {
    const res = await scheduleTestReminder();
    onNotify(res.message);
  };

  const handleVersionTap = () => {
    tapCountRef.current += 1;
    if (tapResetTimerRef.current) window.clearTimeout(tapResetTimerRef.current);
    tapResetTimerRef.current = window.setTimeout(() => {
      tapCountRef.current = 0;
    }, 2000);

    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      setApiStatus(null);
      setNewKeyInput('');
      setEditingKey(!settings.apiKey.trim());
      setApiModalOpen(true);
    } else if (tapCountRef.current >= 3) {
      onNotify(`再点 ${5 - tapCountRef.current} 下打开识别引擎配置`);
    }
  };

  const handleSaveNewKey = async () => {
    const trimmed = newKeyInput.trim();
    if (!trimmed) {
      onNotify('请输入有效的 API Key');
      return;
    }
    await patch({ apiKey: trimmed });
    setNewKeyInput('');
    setEditingKey(false);
    setApiStatus(null);
    onNotify('API Key 已加密遮蔽保存至本机');
  };

  const handleClearKey = async () => {
    await patch({ apiKey: '' });
    setNewKeyInput('');
    setEditingKey(true);
    setApiStatus(null);
    onNotify('已清除本机保存的 API Key');
  };

  const handleTestApi = async () => {
    const effectiveSettings =
      editingKey && newKeyInput.trim()
        ? { ...settings, apiKey: newKeyInput.trim() }
        : settings;
    if (editingKey && newKeyInput.trim()) {
      await patch({ apiKey: newKeyInput.trim() });
      setNewKeyInput('');
      setEditingKey(false);
    }
    setTestingApi(true);
    setApiStatus(null);
    const res = await testVisionConnection(effectiveSettings);
    setApiStatus(res);
    setTestingApi(false);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      await onImportJsonText(text, importMode);
    } catch (err) {
      onNotify(`导入失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const pad2 = (n: number) => String(n).padStart(2, '0');

  return (
    <div className="space-y-4 pb-8">
      <div className="pt-1">
        <h1 className="text-2xl font-extrabold text-slate-900">设置与提醒</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          本地已安全保存 {recordCount} 条血压记录
        </p>
      </div>

      {/* 模块 0：显示模式与字体大小自由切换 */}
      <section className="health-card rounded-[24px] p-5 space-y-3.5">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0">
            <Type className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xl font-bold text-slate-900">显示模式与字号</div>
            <div className="text-sm text-slate-500">随时切换标准界面或老人大字模式</div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { key: 'standard' as DisplayMode, title: '标准模式', sub: '清爽紧凑' },
              { key: 'large' as DisplayMode, title: '舒适大字', sub: '适中放大' },
              { key: 'elderly' as DisplayMode, title: '老人模式', sub: '超大字号' },
            ] as const
          ).map((opt) => {
            const active = settings.displayMode === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => patch({ displayMode: opt.key })}
                className={`rounded-2xl py-3 px-2 border-2 text-center transition active:scale-[0.98] ${
                  active
                    ? 'bg-teal-50 border-teal-600 text-teal-900'
                    : 'bg-[#F3F5F8] border-transparent text-slate-600'
                }`}
              >
                <div className="text-base font-extrabold">{opt.title}</div>
                <div className="text-xs opacity-75 mt-0.5">{opt.sub}</div>
              </button>
            );
          })}
        </div>

        <div className="rounded-2xl bg-[#F3F5F8] px-3.5 py-2.5 flex items-center justify-between">
          <span className="text-sm text-slate-500">当前字号预览</span>
          <span className="text-lg font-extrabold tabular-nums-bp text-slate-900">
            126/80 <span className="text-xs font-semibold text-teal-700">正常高值</span>
          </span>
        </div>
      </section>

      {/* 模块 1：老人常用 - 语音播报 */}
      <section className="health-card rounded-[24px] p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-11 h-11 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
              <Volume2 className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="text-xl font-bold text-slate-900">识别后语音报数</div>
              <div className="text-sm text-slate-500">不用戴老花镜也能听清数字</div>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.ttsEnabled}
            onClick={() => patch({ ttsEnabled: !settings.ttsEnabled })}
            className={`w-16 h-9 rounded-full p-1 transition shrink-0 ${
              settings.ttsEnabled ? 'bg-teal-700' : 'bg-slate-300'
            }`}
          >
            <span
              className={`block w-7 h-7 rounded-full bg-white shadow-sm transition-transform ${
                settings.ttsEnabled ? 'translate-x-7' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <button
          type="button"
          onClick={() =>
            speakChinese('高压 126，低压 80，心率 72，属于正常高值。', settings.ttsRate)
          }
          className="w-full h-12 rounded-2xl bg-slate-100 text-slate-800 text-base font-bold active:scale-[0.99]"
        >
          🔊 点此试听语音效果
        </button>
      </section>

      {/* 模块 2：老人常用 - 每日量血压提醒 */}
      <section className="health-card rounded-[24px] p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
            <Bell className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xl font-bold text-slate-900">每日量血压闹钟</div>
            <div className="text-sm text-slate-500">每天固定时间本地通知提醒</div>
          </div>
        </div>

        <div className="space-y-3">
          {settings.reminders.map((rem) => (
            <div
              key={rem.id}
              className="rounded-2xl bg-[#F3F5F8] p-3.5 space-y-2.5 overflow-hidden"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-lg font-bold text-slate-900 truncate">
                  {rem.label}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={rem.enabled}
                  onClick={() => handleToggleReminder(rem.id, !rem.enabled)}
                  className={`w-16 h-9 rounded-full p-1 transition shrink-0 ${
                    rem.enabled ? 'bg-teal-700' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`block w-7 h-7 rounded-full bg-white shadow-sm transition-transform ${
                      rem.enabled ? 'translate-x-7' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
              <div className="flex items-center justify-between gap-3 pt-0.5">
                <span className="text-sm font-semibold text-slate-500 shrink-0">
                  提醒时间
                </span>
                <input
                  type="time"
                  value={`${pad2(rem.hour)}:${pad2(rem.minute)}`}
                  onChange={(e) => handleChangeReminderTime(rem.id, e.target.value)}
                  className="w-36 max-w-[160px] min-w-0 text-xl font-extrabold tabular-nums-bp text-teal-800 bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-center"
                />
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={handleTestReminder}
          className="w-full h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-base font-bold active:scale-[0.99]"
        >
          ⏰ 测试提醒（5 秒后弹出通知）
        </button>

        <p className="text-xs text-slate-500 leading-relaxed">
          国产安卓手机提示：首次装机建议在系统「设置 → 应用管理 → 血压小本」中开启“允许通知”和“允许后台自启动”，避免息屏后收不到每日闹钟。
        </p>
      </section>

      {/* 模块 3：数据管理与姓名（不含敏感 API 配置） */}
      <section className="health-card rounded-[24px] overflow-hidden">
        <button
          type="button"
          onClick={() => setDataOpen((v) => !v)}
          className="w-full p-5 flex items-center justify-between text-left gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
              <Database className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <div className="text-xl font-bold text-slate-900">数据管理与复诊信息</div>
              <div className="text-sm text-slate-500">JSON 备份恢复、复诊单姓名</div>
            </div>
          </div>
          {dataOpen ? (
            <ChevronUp className="w-6 h-6 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="w-6 h-6 text-slate-400 shrink-0" />
          )}
        </button>

        {dataOpen && (
          <div className="px-5 pb-5 space-y-5 border-t border-slate-100 pt-4">
            <label className="block space-y-1.5">
              <span className="text-sm font-bold text-slate-700">
                姓名（可选，留空不显示；填写后会印在复诊单上）
              </span>
              <input
                type="text"
                value={settings.patientName}
                onChange={(e) => patch({ patientName: e.target.value })}
                placeholder="可留空"
                className="w-full h-12 rounded-xl border border-slate-300 px-3.5 text-base font-semibold bg-white"
              />
            </label>

            <div className="pt-2 border-t border-slate-200 space-y-3">
              <div className="text-base font-bold text-slate-900">
                导入 JSON 备份（子女网页端查看 / 换机恢复）
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setImportMode('merge')}
                  className={`h-10 rounded-xl text-sm font-bold border ${
                    importMode === 'merge'
                      ? 'bg-sky-50 border-sky-400 text-sky-900'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  合并导入（推荐）
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('replace')}
                  className={`h-10 rounded-xl text-sm font-bold border ${
                    importMode === 'replace'
                      ? 'bg-rose-50 border-rose-400 text-rose-900'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  覆盖当前数据
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full h-12 rounded-2xl bg-sky-50 border border-sky-200 text-sky-900 text-base font-bold flex items-center justify-center gap-2 active:scale-[0.99]"
              >
                <Upload className="w-5 h-5" />
                <span>选择 .json 备份文件导入</span>
              </button>
            </div>

            <div className="pt-2 border-t border-slate-200 space-y-2">
              <button
                type="button"
                onClick={onLoadDemoData}
                className="w-full h-11 rounded-2xl bg-slate-100 text-slate-700 text-sm font-bold active:scale-[0.99]"
              >
                填充 10 条示例血压记录（便于预览图表和导出报告）
              </button>
              {demoCount > 0 && (
                <button
                  type="button"
                  onClick={onClearDemoData}
                  className="w-full h-11 rounded-2xl bg-rose-50 text-rose-700 text-sm font-bold active:scale-[0.99]"
                >
                  一键清除示例数据（共 {demoCount} 条，不影响真实记录）
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 隐秘入口：低调版本号（连续点击 5 次呼出识别引擎配置） */}
      <div className="pt-4 pb-2 text-center">
        <button
          type="button"
          onClick={handleVersionTap}
          className="text-xs text-slate-400 px-4 py-2 select-none active:text-slate-600"
        >
          血压小本 · v1.0.0
        </button>
      </div>

      {/* 隐蔽的识别引擎配置弹窗（连点 5 下版本号后打开；Key 脱敏不可反查） */}
      {apiModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto bg-[#F3F5F8] rounded-t-3xl sm:rounded-3xl shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-slate-900">识别引擎配置</h2>
                  <p className="text-xs text-slate-500">仅保存在本机，已开启防窥脱敏</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setApiModalOpen(false);
                  setNewKeyInput('');
                }}
                aria-label="关闭"
                className="w-10 h-10 rounded-xl bg-slate-200/80 text-slate-700 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 平台预设 */}
            <div className="space-y-2">
              <div className="text-sm font-bold text-slate-700">快捷选择国内视觉模型预设</div>
              <div className="flex flex-wrap gap-2">
                {API_PRESETS.map((preset) => {
                  const selected = settings.apiBaseUrl.includes(
                    preset.baseUrl.replace(/^https?:\/\//, '').split('/')[0]
                  );
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        patch({ apiBaseUrl: preset.baseUrl, apiModel: preset.model })
                      }
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                        selected
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {preset.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Base URL */}
            <label className="block space-y-1.5">
              <span className="text-sm font-bold text-slate-700">API Base URL</span>
              <input
                type="url"
                value={settings.apiBaseUrl}
                onChange={(e) => patch({ apiBaseUrl: e.target.value })}
                placeholder="https://api.deepseek.com"
                className="w-full h-11 rounded-xl border border-slate-300 px-3.5 text-sm font-mono bg-white"
              />
            </label>

            {/* API Key：保存后仅显示脱敏摘要，禁止查看明文 */}
            <div className="space-y-2">
              <span className="text-sm font-bold text-slate-700 block">API Key</span>
              {settings.apiKey.trim() && !editingKey ? (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                    <span className="text-sm font-mono font-bold text-emerald-900 truncate">
                      {maskApiKey(settings.apiKey)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setNewKeyInput('');
                        setEditingKey(true);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-800 text-xs font-bold"
                    >
                      更换
                    </button>
                    <button
                      type="button"
                      onClick={handleClearKey}
                      className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-rose-700 text-xs font-bold"
                    >
                      清除
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  <input
                    type="password"
                    autoComplete="off"
                    value={newKeyInput}
                    onChange={(e) => setNewKeyInput(e.target.value)}
                    placeholder="粘贴新的 API Key（保存后将自动脱敏隐藏）"
                    className="w-full h-11 rounded-xl border border-slate-300 px-3.5 text-sm font-mono bg-white"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleSaveNewKey}
                      className="flex-1 h-10 rounded-xl bg-slate-900 text-white text-sm font-bold"
                    >
                      保存 Key
                    </button>
                    {settings.apiKey.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          setNewKeyInput('');
                          setEditingKey(false);
                        }}
                        className="px-4 h-10 rounded-xl bg-white border border-slate-300 text-slate-700 text-sm font-bold"
                      >
                        取消
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Model */}
            <label className="block space-y-1.5">
              <span className="text-sm font-bold text-slate-700">视觉模型名称（Model）</span>
              <input
                type="text"
                value={settings.apiModel}
                onChange={(e) => patch({ apiModel: e.target.value })}
                placeholder="deepseek-flash"
                className="w-full h-11 rounded-xl border border-slate-300 px-3.5 text-sm font-mono bg-white"
              />
            </label>

            {/* 测试连通性 */}
            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={testingApi}
                onClick={handleTestApi}
                className="w-full h-12 rounded-2xl bg-teal-700 text-white text-base font-bold flex items-center justify-center gap-2 active:scale-[0.99] disabled:opacity-60"
              >
                {testingApi ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Sparkles className="w-5 h-5" />
                )}
                <span>测试接口连通性</span>
              </button>
              {apiStatus && (
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                    apiStatus.ok
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-red-50 text-red-800 border border-red-200'
                  }`}
                >
                  {apiStatus.message}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
