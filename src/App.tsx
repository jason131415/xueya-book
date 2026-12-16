import { useCallback, useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import {
  Activity,
  Camera,
  Home,
  Loader2,
  Settings as SettingsIcon,
  Share2,
} from 'lucide-react';
import type { AppSettings, BpRecord, PendingPhotoTask } from './types/bp';
import {
  createUuid,
  DEFAULT_SETTINGS,
  deleteDemoRecords,
  deletePendingPhoto,
  deleteRecord,
  getAllRecords,
  getPendingPhotos,
  getSettings,
  replaceOrMergeRecords,
  savePendingPhoto,
  saveRecord,
  saveSettings,
} from './lib/db';
import { formatDateTimeCn, getPeriodTag } from './lib/bpClassifier';
import { compressImageDataUrl, fileToDataUrl } from './lib/imageCompressor';
import {
  extractPhotoTimeFromFile,
  type ExtractedPhotoTime,
} from './lib/photoMetadata';
import {
  capturePhotoNative,
  checkIsOnline,
  isNativeAndroid,
  subscribeNetworkChange,
} from './lib/nativeBridge';
import { recognizeBloodPressureImage } from './lib/visionApi';
import { ConfirmBpModal, type ConfirmDraft } from './components/ConfirmBpModal';
import { ShareExportSheet } from './components/ShareExportSheet';
import { HomePage } from './pages/HomePage';
import { HistoryPage } from './pages/HistoryPage';
import { SettingsPage } from './pages/SettingsPage';

type TabKey = 'home' | 'history' | 'settings';

export function App() {
  const [tab, setTab] = useState<TabKey>('home');
  const [records, setRecords] = useState<BpRecord[]>([]);
  const [pendingPhotos, setPendingPhotos] = useState<PendingPhotoTask[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [isOnline, setIsOnline] = useState(true);
  const [loadingMsg, setLoadingMsg] = useState<string | null>(null);
  const [confirmDraft, setConfirmDraft] = useState<ConfirmDraft | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [autoOpenApiModal, setAutoOpenApiModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const webCameraInputRef = useRef<HTMLInputElement | null>(null);
  const webAlbumInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const lastBackPressRef = useRef<number>(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3600);
  }, []);

  // 安卓系统返回键/侧滑手势适配：优先关弹窗 -> 返回首页 -> 首页连按两次退出
  useEffect(() => {
    if (!isNativeAndroid()) return;
    const listenerPromise = CapApp.addListener('backButton', () => {
      if (confirmDraft) {
        setConfirmDraft(null);
        return;
      }
      if (shareOpen) {
        setShareOpen(false);
        return;
      }
      if (tab !== 'home') {
        setTab('home');
        return;
      }
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        CapApp.exitApp();
      } else {
        lastBackPressRef.current = now;
        showToast('再按一次退出血压小本');
      }
    });
    return () => {
      listenerPromise.then((h) => h.remove()).catch(() => {});
    };
  }, [confirmDraft, shareOpen, tab, showToast]);

  const refreshData = useCallback(async () => {
    const [recs, queue, cfg] = await Promise.all([
      getAllRecords(),
      getPendingPhotos(),
      getSettings(),
    ]);
    setRecords(recs);
    setPendingPhotos(queue);
    setSettings(cfg);
  }, []);

  useEffect(() => {
    const sizeMap: Record<AppSettings['displayMode'], string> = {
      standard: '13.5px',
      large: '15.5px',
      elderly: '17.5px',
    };
    document.documentElement.style.fontSize = sizeMap[settings.displayMode] ?? '13.5px';
  }, [settings.displayMode]);

  useEffect(() => {
    refreshData();
    checkIsOnline().then(setIsOnline);
    const unsubscribe = subscribeNetworkChange((connected) => {
      setIsOnline(connected);
      if (connected) {
        getPendingPhotos().then((q) => {
          if (q.length > 0) {
            showToast(`网络已恢复，首页有 ${q.length} 张待识别照片可一键补识别`);
          }
        });
      }
    });
    return unsubscribe;
  }, [refreshData, showToast]);

  /**
   * 统一处理拍到或选到的压缩图片：
   * - 有网且有 Key：调视觉大模型识别 -> 打开核对弹窗
   * - 断网/无 Key/识别网络异常：自动存入本地「待识别队列」，同时支持直接看图手录
   */
  const processCapturedImage = useCallback(
    async (
      compressedDataUrl: string,
      existingTaskId?: string,
      photoTime?: ExtractedPhotoTime
    ) => {
      const onlineNow = await checkIsOnline();
      setIsOnline(onlineNow);
      const measuredAtIso = photoTime?.iso ?? new Date().toISOString();
      const timeSourceHint =
        photoTime && photoTime.source !== 'now' ? photoTime.label : undefined;

      const enqueueOrUpdate = async (reason: string): Promise<PendingPhotoTask> => {
        const task: PendingPhotoTask = {
          id: existingTaskId ?? createUuid(),
          imageDataUrl: compressedDataUrl,
          capturedAt: measuredAtIso,
          status: 'pending',
          lastError: reason,
        };
        await savePendingPhoto(task);
        const q = await getPendingPhotos();
        setPendingPhotos(q);
        return task;
      };

      if (!onlineNow) {
        await enqueueOrUpdate('当前未联网，已暂存照片，连上网可一键补识别');
        showToast('当前离线：照片已暂存到待识别队列，您也可点「手动记一笔」');
        return;
      }

      if (!settings.apiKey.trim()) {
        const task = await enqueueOrUpdate('尚未填写视觉识别 API Key');
        setConfirmDraft({
          measuredAt: task.capturedAt,
          source: 'manual',
          imageDataUrl: compressedDataUrl,
          pendingTaskId: task.id,
          timeSourceHint,
          aiHint: '尚未填 API Key，请对照上方照片用大键盘输入（照片已暂存）',
        });
        return;
      }

      setLoadingMsg('正在看照片里的血压数字，请稍等几秒…');
      try {
        const res = await recognizeBloodPressureImage(compressedDataUrl, settings);
        setLoadingMsg(null);
        if (res.readable && res.systolic !== undefined && res.diastolic !== undefined) {
          const targetMs = Date.parse(measuredAtIso);
          const dup = records.find(
            (r) =>
              r.systolic === res.systolic &&
              r.diastolic === res.diastolic &&
              Math.abs(Date.parse(r.measuredAt) - targetMs) <= 3 * 60 * 1000
          );
          const duplicateHint = dup
            ? `疑似重复记录：${formatDateTimeCn(dup.measuredAt).fullStr} 已有相同读数 ${dup.systolic}/${dup.diastolic}，请确认是否重复导入。`
            : undefined;
          setConfirmDraft({
            systolic: res.systolic,
            diastolic: res.diastolic,
            pulse: res.pulse ?? null,
            measuredAt: measuredAtIso,
            source: existingTaskId ? 'queue_ai' : 'camera_ai',
            imageDataUrl: compressedDataUrl,
            pendingTaskId: existingTaskId,
            timeSourceHint,
            duplicateHint,
            aiHint:
              res.confidence === 'low'
                ? '照片略模糊，请仔细对照原图核对数字'
                : 'AI 已自动识数，请核对后保存',
          });
        } else {
          // 图像不清晰或未拍到血压计：允许直接看图手动补录，或取消重拍
          showToast(res.reason || '没看清屏幕数字，请对准重拍或直接看图输入');
          setConfirmDraft({
            measuredAt: measuredAtIso,
            source: 'manual',
            imageDataUrl: compressedDataUrl,
            pendingTaskId: existingTaskId,
            timeSourceHint,
            aiHint: res.reason || '未识别清晰，请对照上方照片手动输入或取消重拍',
          });
        }
      } catch (err) {
        setLoadingMsg(null);
        const errMsg = err instanceof Error ? err.message : '识别失败';
        await enqueueOrUpdate(errMsg);
        showToast(`${errMsg}（照片已暂存，稍后可一键重试）`);
      }
    },
    [records, settings, showToast]
  );

  const handleCaptureCamera = async () => {
    if (isNativeAndroid()) {
      try {
        const captured = await capturePhotoNative('camera');
        if (captured) {
          await processCapturedImage(captured.dataUrl, undefined, captured.photoTime);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : '拍照失败');
      }
    } else {
      webCameraInputRef.current?.click();
    }
  };

  const handlePickFromAlbum = async () => {
    if (isNativeAndroid()) {
      try {
        const captured = await capturePhotoNative('photos');
        if (captured) {
          await processCapturedImage(captured.dataUrl, undefined, captured.photoTime);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : '选图失败');
      }
    } else {
      webAlbumInputRef.current?.click();
    }
  };

  const handleWebImagePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setLoadingMsg('正在读取照片时间并整理图片…');
      // 必须在 Canvas 压缩之前提取照片原始拍摄时间（避免 EXIF 丢失）
      const photoTime = await extractPhotoTimeFromFile(file);
      const rawUrl = await fileToDataUrl(file);
      const compressed = await compressImageDataUrl(rawUrl, 1600, 0.9);
      setLoadingMsg(null);
      await processCapturedImage(compressed, undefined, photoTime);
    } catch (err) {
      setLoadingMsg(null);
      showToast(err instanceof Error ? err.message : '图片处理失败');
    }
  };

  const handleSaveRecord = async (
    data: Omit<BpRecord, 'id' | 'createdAt'> & { id?: string; pendingTaskId?: string }
  ) => {
    const existing = data.id ? records.find((r) => r.id === data.id) : undefined;
    const record: BpRecord = {
      id: data.id ?? createUuid(),
      systolic: data.systolic,
      diastolic: data.diastolic,
      pulse: data.pulse,
      measuredAt: data.measuredAt,
      period: data.period,
      source: data.source,
      note: data.note,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    await saveRecord(record);
    if (data.pendingTaskId) {
      await deletePendingPhoto(data.pendingTaskId);
    }
    setConfirmDraft(null);
    await refreshData();
    showToast(data.id ? '已更新这条血压记录' : '已记好啦！血压记录保存成功');
  };

  const handleDeleteRecord = async (id: string) => {
    await deleteRecord(id);
    await refreshData();
    showToast('已删除该条记录');
  };

  const handleDeletePending = async (id: string) => {
    await deletePendingPhoto(id);
    await refreshData();
    showToast('已移除待识别照片');
  };

  const handleUpdateSettings = async (next: AppSettings) => {
    setSettings(next);
    await saveSettings(next);
  };

  const handleImportJsonText = async (text: string, mode: 'merge' | 'replace') => {
    const { parseJsonBackupContent } = await import('./lib/exporters');
    const parsed = parseJsonBackupContent(text);
    const res = await replaceOrMergeRecords(parsed.records, mode);
    if (parsed.patientName && !settings.patientName) {
      await handleUpdateSettings({ ...settings, patientName: parsed.patientName });
    }
    await refreshData();
    showToast(
      mode === 'replace'
        ? `已恢复 ${res.total} 条血压记录`
        : `合并完成：新增 ${res.added} 条，更新 ${res.updated} 条（共 ${res.total} 条）`
    );
  };

  const handleClearDemoData = async () => {
    const removed = await deleteDemoRecords();
    await refreshData();
    showToast(removed > 0 ? `已清除 ${removed} 条示例记录，真实记录完好保留` : '当前没有示例记录');
  };

  const handleLoadDemoData = async () => {
    const base = new Date();
    const makeDayTime = (daysAgo: number, hour: number, minute: number) => {
      const d = new Date(
        base.getFullYear(),
        base.getMonth(),
        base.getDate() - daysAgo,
        hour,
        minute,
        0
      );
      return d.toISOString();
    };
    const samples: Array<[number, number, number, number, number, number, string?]> = [
      [0, 7, 35, 126, 80, 72, '早上服药前'],
      [0, 12, 40, 134, 84, 76, '午饭后静坐测'],
      [1, 7, 40, 128, 82, 71],
      [1, 12, 30, 136, 86, 75],
      [1, 20, 10, 144, 92, 79, '晚上略偏高'],
      [2, 7, 30, 124, 78, 70],
      [2, 12, 45, 132, 84, 74],
      [2, 20, 5, 138, 88, 75],
      [3, 7, 35, 129, 81, 73],
      [3, 19, 55, 146, 93, 80, '刚散步回来'],
    ];
    const demoRecords: BpRecord[] = samples.map(
      ([daysAgo, hour, minute, sys, dia, pulse, note], idx) => {
        const ts = makeDayTime(daysAgo, hour, minute);
        return {
          id: `demo-bp-${idx + 1}`,
          systolic: sys,
          diastolic: dia,
          pulse,
          measuredAt: ts,
          period: getPeriodTag(ts),
          source: idx % 3 === 0 ? 'manual' : 'camera_ai',
          note,
          createdAt: ts,
        };
      }
    );
    await replaceOrMergeRecords(demoRecords, 'merge');
    await refreshData();
    showToast('已填入早中晚示例血压记录，可去首页打卡和「看趋势」体验');
  };

  return (
    <div className="min-h-screen bg-[#F3F5F8] text-[#0F172A] flex justify-center overflow-x-hidden">
      <div className="w-full max-w-md min-h-screen flex flex-col relative overflow-x-hidden">
        {/* 隐藏 Web 文件选择器 */}
        <input
          ref={webCameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleWebImagePicked}
          className="hidden"
        />
        <input
          ref={webAlbumInputRef}
          type="file"
          accept="image/*"
          onChange={handleWebImagePicked}
          className="hidden"
        />

        {/* 主内容区 */}
        <main className="flex-1 px-4 pt-4 pb-28">
          {tab === 'home' && (
            <HomePage
              records={records}
              pendingPhotos={pendingPhotos}
              settings={settings}
              isOnline={isOnline}
              onCaptureCamera={handleCaptureCamera}
              onPickFromAlbum={handlePickFromAlbum}
              onManualEntry={() =>
                setConfirmDraft({
                  measuredAt: new Date().toISOString(),
                  source: 'manual',
                })
              }
              onOpenShare={() => setShareOpen(true)}
              onGoHistory={() => setTab('history')}
              onGoSettings={() => {
                setAutoOpenApiModal(true);
                setTab('settings');
              }}
              onRecognizePending={(task) =>
                processCapturedImage(task.imageDataUrl, task.id, {
                  iso: task.capturedAt,
                  source: 'exif',
                  label: '已保留原拍摄时间',
                })
              }
              onManualPending={(task) =>
                setConfirmDraft({
                  measuredAt: task.capturedAt,
                  source: 'manual',
                  imageDataUrl: task.imageDataUrl,
                  pendingTaskId: task.id,
                  aiHint: '请对照上方照片输入高压、低压和心率',
                })
              }
              onDeletePending={handleDeletePending}
            />
          )}

          {tab === 'history' && (
            <HistoryPage
              records={records}
              onEdit={(r) =>
                setConfirmDraft({
                  id: r.id,
                  systolic: r.systolic,
                  diastolic: r.diastolic,
                  pulse: r.pulse,
                  measuredAt: r.measuredAt,
                  period: r.period,
                  source: r.source,
                  note: r.note,
                })
              }
              onDelete={handleDeleteRecord}
              onOpenShare={() => setShareOpen(true)}
            />
          )}

          {tab === 'settings' && (
            <SettingsPage
              settings={settings}
              recordCount={records.length}
              demoCount={records.filter((r) => r.id.startsWith('demo-bp-')).length}
              autoOpenApiModal={autoOpenApiModal}
              onConsumeAutoOpenApiModal={() => setAutoOpenApiModal(false)}
              onUpdateSettings={handleUpdateSettings}
              onImportJsonText={handleImportJsonText}
              onLoadDemoData={handleLoadDemoData}
              onClearDemoData={handleClearDemoData}
              onNotify={showToast}
            />
          )}
        </main>

        {/* 方案 A：对称 5 栏底栏 + 居中凸起悬浮拍照主按钮 */}
        <nav
          aria-label="主导航"
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md bg-white/92 backdrop-blur-md border-t border-slate-900/[0.06] shadow-[0_-4px_20px_rgba(15,23,42,0.04)] px-2 pt-1.5 pb-[max(0.5rem,var(--safe-bottom))] grid grid-cols-5 items-end z-30"
        >
          <button
            type="button"
            onClick={() => setTab('home')}
            className={`h-[52px] flex flex-col items-center justify-center gap-0.5 transition ${
              tab === 'home' ? 'text-teal-600 font-extrabold' : 'text-slate-400 font-semibold'
            }`}
          >
            <Home className={`w-[21px] h-[21px] ${tab === 'home' ? 'stroke-[2.5]' : 'stroke-2'}`} />
            <span className="text-[11px] whitespace-nowrap">首页</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('history')}
            className={`h-[52px] flex flex-col items-center justify-center gap-0.5 transition ${
              tab === 'history' ? 'text-teal-600 font-extrabold' : 'text-slate-400 font-semibold'
            }`}
          >
            <Activity className={`w-[21px] h-[21px] ${tab === 'history' ? 'stroke-[2.5]' : 'stroke-2'}`} />
            <span className="text-[11px] whitespace-nowrap">趋势</span>
          </button>

          {/* 居中凸起悬浮拍照主按钮 */}
          <div className="flex flex-col items-center justify-end -mt-6 pb-0.5">
            <button
              type="button"
              onClick={handleCaptureCamera}
              aria-label="拍照记血压"
              className="w-[60px] h-[60px] rounded-full bg-gradient-to-br from-teal-500 to-teal-700 text-white shadow-[0_10px_24px_rgba(13,148,136,0.38)] ring-[4px] ring-[#F3F5F8] flex flex-col items-center justify-center active:scale-95 transition"
            >
              <Camera className="w-[24px] h-[24px] stroke-[2.2]" />
              <span className="text-[10px] font-extrabold leading-none mt-0.5">拍照</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="h-[52px] flex flex-col items-center justify-center gap-0.5 text-slate-400 font-semibold active:text-teal-600 transition"
          >
            <Share2 className="w-[20px] h-[20px] stroke-2" />
            <span className="text-[11px] whitespace-nowrap">分享</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('settings')}
            className={`h-[52px] flex flex-col items-center justify-center gap-0.5 transition ${
              tab === 'settings' ? 'text-teal-600 font-extrabold' : 'text-slate-400 font-semibold'
            }`}
          >
            <SettingsIcon
              className={`w-[21px] h-[21px] ${tab === 'settings' ? 'stroke-[2.5]' : 'stroke-2'}`}
            />
            <span className="text-[11px] whitespace-nowrap">设置</span>
          </button>
        </nav>

        {/* 识别中全屏加载遮罩 */}
        {loadingMsg && (
          <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-6">
            <div className="w-full max-w-xs rounded-3xl bg-white p-7 text-center space-y-4 shadow-2xl">
              <Loader2 className="w-12 h-12 text-teal-700 animate-spin mx-auto" />
              <div className="text-xl font-bold text-slate-900">{loadingMsg}</div>
            </div>
          </div>
        )}

        {/* 核对与手动录入弹窗 */}
        {confirmDraft && (
          <ConfirmBpModal
            draft={confirmDraft}
            ttsEnabled={settings.ttsEnabled}
            ttsRate={settings.ttsRate}
            onCancel={() => setConfirmDraft(null)}
            onSave={handleSaveRecord}
          />
        )}

        {/* 分享与四格式导出面板 */}
        {shareOpen && (
          <ShareExportSheet
            records={records}
            patientName={settings.patientName}
            onClose={() => setShareOpen(false)}
            onNotify={showToast}
          />
        )}

        {/* 顶部轻提示 Toast */}
        {toast && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-sm z-[70] rounded-2xl bg-slate-900 text-white px-4 py-3.5 text-base font-semibold shadow-xl text-center">
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
