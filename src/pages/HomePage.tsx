import {
  AlertCircle,
  Camera,
  Check,
  ChevronRight,
  Clock,
  Heart,
  ImagePlus,
  Keyboard,
  RefreshCw,
  Share2,
  Trash2,
  Volume2,
} from 'lucide-react';
import type { AppSettings, BpRecord, PendingPhotoTask } from '../types/bp';
import {
  buildTtsSpeechText,
  classifyBp,
  computeBpMeterPercent,
  computeStats,
  formatDateTimeCn,
  formatRelativeDay,
} from '../lib/bpClassifier';
import { filterRecordsByDays } from '../lib/db';
import { speakChinese } from '../lib/nativeBridge';

interface HomePageProps {
  records: BpRecord[];
  pendingPhotos: PendingPhotoTask[];
  settings: AppSettings;
  isOnline: boolean;
  onCaptureCamera: () => void;
  onPickFromAlbum: () => void;
  onManualEntry: () => void;
  onOpenShare: () => void;
  onGoHistory: () => void;
  onGoSettings: () => void;
  onRecognizePending: (task: PendingPhotoTask) => void;
  onManualPending: (task: PendingPhotoTask) => void;
  onDeletePending: (id: string) => void;
}

const METER_ZONES = [
  { key: 'low', label: '偏低' },
  { key: 'normal', label: '理想' },
  { key: 'elevated', label: '正常高值' },
  { key: 'stage1', label: '偏高' },
  { key: 'stage3', label: '重度' },
] as const;

export function HomePage({
  records,
  pendingPhotos,
  settings,
  isOnline,
  onCaptureCamera,
  onPickFromAlbum,
  onManualEntry,
  onOpenShare,
  onGoHistory,
  onGoSettings,
  onRecognizePending,
  onManualPending,
  onDeletePending,
}: HomePageProps) {
  const latest = records[0] ?? null;
  const latestMeta = latest ? classifyBp(latest.systolic, latest.diastolic) : null;
  const meterPercent = latest ? computeBpMeterPercent(latest.systolic, latest.diastolic) : 30;

  const todayStr = new Date().toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  });

  const todayRecords = records.filter((r) => {
    const d = new Date(r.measuredAt);
    const now = new Date();
    return (
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate()
    );
  });

  const slotDefs = [
    { key: 'morning' as const, label: '早上' },
    { key: 'noon' as const, label: '中午' },
    { key: 'evening' as const, label: '晚上' },
  ];

  const todaySlots = slotDefs.map((slot) => ({
    ...slot,
    record: todayRecords.find((r) => r.period === slot.key) ?? null,
  }));
  const completedSlotCount = todaySlots.filter((s) => s.record !== null).length;

  const activeZoneKey =
    latestMeta?.category === 'stage2' ? 'stage1' : latestMeta?.category;

  // 近 7 天迷你趋势数据（按时间正序最多取 14 个点）
  const recent7 = filterRecordsByDays(records, 7);
  const stats7 = computeStats(recent7);
  const sparkPoints = [...recent7]
    .sort((a, b) => a.measuredAt.localeCompare(b.measuredAt))
    .slice(-14);

  const renderMiniSparkline = () => {
    const w = 320;
    const h = 84;
    const padX = 10;
    const padT = 12;
    const padB = 12;
    const plotW = w - padX * 2;
    const plotH = h - padT - padB;
    const vals = sparkPoints.flatMap((r) => [r.systolic, r.diastolic]);
    const minV = Math.max(45, Math.min(...vals, 65) - 8);
    const maxV = Math.min(220, Math.max(...vals, 145) + 10);
    const range = Math.max(35, maxV - minV);
    const xOf = (i: number) =>
      sparkPoints.length <= 1
        ? padX + plotW / 2
        : padX + (i / (sparkPoints.length - 1)) * plotW;
    const yOf = (v: number) => padT + plotH - ((v - minV) / range) * plotH;

    const sysCoords = sparkPoints.map((r, i) => [xOf(i), yOf(r.systolic)] as const);
    const diaCoords = sparkPoints.map((r, i) => [xOf(i), yOf(r.diastolic)] as const);
    const sysLine = sysCoords.map(([x, y]) => `${x},${y}`).join(' ');
    const diaLine = diaCoords.map(([x, y]) => `${x},${y}`).join(' ');
    const areaPath =
      sysCoords.length >= 2
        ? `M ${sysCoords[0][0]},${padT + plotH} ` +
          sysCoords.map(([x, y]) => `L ${x},${y}`).join(' ') +
          ` L ${sysCoords[sysCoords.length - 1][0]},${padT + plotH} Z`
        : '';

    const firstDate = formatDateTimeCn(sparkPoints[0].measuredAt).shortDate;
    const lastDate = formatDateTimeCn(
      sparkPoints[sparkPoints.length - 1].measuredAt
    ).shortDate;

    return (
      <div className="space-y-1">
        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="w-full h-[84px] block overflow-visible"
          role="img"
          aria-label="近7天血压迷你走势图"
        >
          <defs>
            <linearGradient id="homeSysFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0D9488" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#0D9488" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* 140 高压参考虚线 */}
          {140 >= minV && 140 <= maxV && (
            <g>
              <line
                x1={padX}
                y1={yOf(140)}
                x2={w - padX}
                y2={yOf(140)}
                stroke="#F59E0B"
                strokeWidth="1"
                strokeDasharray="4 4"
                opacity="0.7"
              />
              <text
                x={w - padX}
                y={yOf(140) - 3}
                textAnchor="end"
                fontSize="9"
                fontWeight="700"
                fill="#D97706"
              >
                140
              </text>
            </g>
          )}

          {/* 柔和面积填充 */}
          {areaPath && <path d={areaPath} fill="url(#homeSysFill)" />}

          {/* 高压 / 低压双折线 */}
          <polyline
            fill="none"
            stroke="#0D9488"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={sysLine}
          />
          <polyline
            fill="none"
            stroke="#38BDF8"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={diaLine}
          />

          {/* 数据点 */}
          {sparkPoints.map((r, i) => {
            const [sx, sy] = sysCoords[i];
            const [dx, dy] = diaCoords[i];
            const isLast = i === sparkPoints.length - 1;
            const highSys = r.systolic >= 140;
            const highDia = r.diastolic >= 90;
            return (
              <g key={r.id}>
                {(isLast || highSys) && (
                  <circle
                    cx={sx}
                    cy={sy}
                    r={isLast ? 4.2 : 3.2}
                    fill={highSys ? '#E11D48' : '#0D9488'}
                    stroke="#FFFFFF"
                    strokeWidth="1.6"
                  />
                )}
                {(isLast || highDia) && (
                  <circle
                    cx={dx}
                    cy={dy}
                    r={isLast ? 3.8 : 2.8}
                    fill={highDia ? '#F97316' : '#0284C7'}
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                )}
              </g>
            );
          })}
        </svg>

        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400 px-1">
          <span>{firstDate}</span>
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-teal-600" />
              高压
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-sky-400" />
              低压
            </span>
          </div>
          <span>{lastDate}</span>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4 pb-6">
      {/* 极简呼吸感顶栏 */}
      <div className="flex items-end justify-between pt-1 px-0.5">
        <div>
          <p className="text-xs font-semibold text-slate-500">{todayStr}</p>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight mt-0.5">
            血压小本
          </h1>
        </div>
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/80 shadow-xs">
          <span
            className={`w-2 h-2 rounded-full ${
              isOnline ? 'bg-emerald-500' : 'bg-amber-500'
            }`}
          />
          <span className="text-xs font-semibold text-slate-600">
            {isOnline ? '在线' : '离线'}
          </span>
        </div>
      </div>

      {/* 未配置 API Key 首次引导条（填完自动消失） */}
      {!settings.apiKey.trim() && (
        <button
          type="button"
          onClick={onGoSettings}
          className="w-full rounded-2xl bg-amber-50/90 px-4 py-3 text-left flex items-start gap-2.5 shadow-xs active:scale-[0.99] transition"
        >
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-950 leading-relaxed">
            <span className="font-bold">首次配置：</span>
            点此完成拍照识别引擎配置（配置后自动隐藏；后续可在「设置」最底部连点 5 下版本号修改）。
          </div>
        </button>
      )}

      {/* 断网 / 待识别照片队列卡片 */}
      {pendingPhotos.length > 0 && (
        <div className="rounded-[22px] bg-amber-50/90 p-4 space-y-3 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-950 font-extrabold text-base">
              <Clock className="w-4 h-4 text-amber-700" />
              <span>{pendingPhotos.length} 张照片待识别</span>
            </div>
            {isOnline && settings.apiKey.trim() && (
              <button
                type="button"
                onClick={() => onRecognizePending(pendingPhotos[0])}
                className="px-3 py-1.5 rounded-full bg-amber-600 text-white text-xs font-bold flex items-center gap-1 active:scale-95"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>一键补识别</span>
              </button>
            )}
          </div>

          <div className="space-y-2">
            {pendingPhotos.slice(0, 3).map((task) => {
              const t = formatDateTimeCn(task.capturedAt);
              return (
                <div
                  key={task.id}
                  className="rounded-2xl bg-white p-2.5 flex items-center gap-3 shadow-xs"
                >
                  <img
                    src={task.imageDataUrl}
                    alt="待识别照片"
                    className="w-14 h-14 rounded-xl object-cover bg-slate-100 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-bold text-slate-900">
                      {t.shortDate} {t.timeStr}
                    </div>
                    <div className="text-xs text-amber-700 truncate mt-0.5">
                      {task.lastError || '断网暂存，连网后可补识别'}
                    </div>
                    <div className="flex items-center gap-2 mt-1.5">
                      <button
                        type="button"
                        onClick={() => onRecognizePending(task)}
                        className="px-2.5 py-1 rounded-full bg-teal-600 text-white text-xs font-bold"
                      >
                        重新识别
                      </button>
                      <button
                        type="button"
                        onClick={() => onManualPending(task)}
                        className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-bold"
                      >
                        看图手录
                      </button>
                      <button
                        type="button"
                        aria-label="删除暂存照片"
                        onClick={() => onDeletePending(task.id)}
                        className="p-1 text-slate-400 hover:text-red-600 ml-auto"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 核心首卡：最新血压仪表 + 动态区间色带 */}
      <section className="health-card-hero rounded-[26px] p-5">
        {latest && latestMeta ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-500 truncate">
                最近测量 · {formatRelativeDay(latest.measuredAt)}
              </span>
              <span
                className="px-3 py-1 rounded-full text-xs font-extrabold whitespace-nowrap shrink-0 flex items-center gap-1.5"
                style={{
                  backgroundColor: latestMeta.badgeBg,
                  color: latestMeta.badgeText,
                }}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: latestMeta.dotColor }}
                />
                {latestMeta.label}
              </span>
            </div>

            {/* 超清大数字 + 心率小红心 */}
            <div className="flex items-end justify-between mt-4">
              <div className="flex items-baseline">
                <span
                  className={`text-5xl font-extrabold tabular-nums-bp tracking-tight ${
                    latest.systolic >= 140 ? 'text-rose-600' : 'text-slate-900'
                  }`}
                >
                  {latest.systolic}
                </span>
                <span className="text-3xl font-light text-slate-300 mx-1.5">/</span>
                <span
                  className={`text-5xl font-extrabold tabular-nums-bp tracking-tight ${
                    latest.diastolic >= 90 ? 'text-rose-600' : 'text-slate-900'
                  }`}
                >
                  {latest.diastolic}
                </span>
                <span className="text-xs font-semibold text-slate-400 ml-1.5">mmHg</span>
              </div>

              {latest.pulse !== null && (
                <div className="text-right shrink-0">
                  <div className="text-xs font-semibold text-slate-400">心率</div>
                  <div className="flex items-center justify-end gap-1 mt-0.5">
                    <Heart className="w-4 h-4 text-rose-500 fill-rose-500" />
                    <span className="text-2xl font-extrabold tabular-nums-bp text-slate-900">
                      {latest.pulse}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* 5 段血压水平色带 + 动态定位圆点 */}
            <div className="mt-4">
              <div
                className="h-2 rounded-full relative"
                style={{
                  background:
                    'linear-gradient(90deg, #38BDF8 0%, #22C55E 28%, #14B8A6 50%, #F59E0B 72%, #EF4444 100%)',
                }}
              >
                <div
                  className="w-4 h-4 rounded-full bg-white shadow-md absolute top-1/2 -translate-y-1/2 -translate-x-1/2 transition-all duration-300"
                  style={{
                    left: `${meterPercent}%`,
                    border: `3.5px solid ${latestMeta.dotColor}`,
                  }}
                />
              </div>
              <div className="flex justify-between mt-2 text-[11px] font-semibold text-slate-400">
                {METER_ZONES.map((z) => {
                  const isAct = activeZoneKey === z.key;
                  return (
                    <span
                      key={z.key}
                      style={isAct ? { color: latestMeta.badgeText, fontWeight: 800 } : undefined}
                    >
                      {z.label}
                    </span>
                  );
                })}
              </div>
            </div>

            {/* 底部建议与语音播报胶囊 */}
            <div className="mt-3.5 pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
              <p className="text-xs text-slate-500 leading-relaxed line-clamp-2 flex-1">
                {latestMeta.advice}
              </p>
              <button
                type="button"
                onClick={() =>
                  speakChinese(
                    buildTtsSpeechText(latest.systolic, latest.diastolic, latest.pulse, 'review'),
                    settings.ttsRate
                  )
                }
                className="px-3 py-1.5 rounded-full bg-teal-50 text-teal-700 text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 active:scale-95 transition"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>语音播报</span>
              </button>
            </div>
          </>
        ) : (
          <div className="py-5 text-center space-y-3">
            <div className="w-14 h-14 rounded-full bg-teal-50 text-teal-600 flex items-center justify-center mx-auto">
              <Camera className="w-7 h-7" />
            </div>
            <div>
              <div className="text-xl font-extrabold text-slate-900">开始记录您的血压</div>
              <p className="text-sm text-slate-500 mt-1">
                点下方居中「拍照」按钮，对准血压计屏幕拍一下即可自动记录
              </p>
            </div>
            <button
              type="button"
              onClick={onCaptureCamera}
              className="px-6 py-2.5 rounded-full bg-gradient-to-r from-teal-600 to-teal-700 text-white text-sm font-bold shadow-md shadow-teal-700/25 active:scale-95 transition"
            >
              立即拍第一张
            </button>
          </div>
        )}
      </section>

      {/* 今日早 / 中 / 晚三次轻打卡卡片 */}
      <section className="health-card rounded-[22px] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-base font-extrabold text-slate-900">今日早中晚打卡</span>
          <span
            className={`text-xs font-bold px-2.5 py-1 rounded-full ${
              completedSlotCount === 3
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-teal-50 text-teal-700'
            }`}
          >
            {completedSlotCount === 3
              ? '今日已全完成 ✓'
              : `已完成 ${completedSlotCount} / 3`}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {todaySlots.map((slot) => {
            const rec = slot.record;
            const isHigh = rec ? rec.systolic >= 140 || rec.diastolic >= 90 : false;
            return (
              <div
                key={slot.key}
                className={`rounded-2xl py-3 px-2 text-center transition ${
                  rec
                    ? isHigh
                      ? 'bg-rose-50/80'
                      : 'bg-teal-50/75'
                    : 'bg-slate-50'
                }`}
              >
                <div
                  className={`text-xs font-bold ${
                    rec
                      ? isHigh
                        ? 'text-rose-700'
                        : 'text-teal-700'
                      : 'text-slate-400'
                  }`}
                >
                  {slot.label}
                  {rec ? ` · ${formatDateTimeCn(rec.measuredAt).timeStr}` : ''}
                </div>

                {rec ? (
                  <>
                    <div
                      className={`text-lg font-extrabold tabular-nums-bp mt-1.5 ${
                        isHigh ? 'text-rose-600' : 'text-slate-900'
                      }`}
                    >
                      {rec.systolic}/{rec.diastolic}
                    </div>
                    <div
                      className={`mt-1 inline-flex items-center gap-0.5 text-[11px] font-bold ${
                        isHigh ? 'text-rose-600' : 'text-emerald-600'
                      }`}
                    >
                      <Check className="w-3 h-3 stroke-[3]" />
                      <span>{isHigh ? '偏高' : '已记'}</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="text-base font-bold text-slate-300 mt-1.5 tabular-nums-bp">
                      --/--
                    </div>
                    <div className="text-[11px] font-semibold text-slate-400 mt-1">
                      待测量
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* 3 枚轻盈快捷操作卡（相册 / 手录 / 分享） */}
      <section className="grid grid-cols-3 gap-3">
        <button
          type="button"
          onClick={onPickFromAlbum}
          className="health-card rounded-[20px] py-3.5 px-2 flex flex-col items-center gap-2 active:scale-95 transition"
        >
          <div className="w-10 h-10 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center">
            <ImagePlus className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-slate-700">相册识图</span>
        </button>

        <button
          type="button"
          onClick={onManualEntry}
          className="health-card rounded-[20px] py-3.5 px-2 flex flex-col items-center gap-2 active:scale-95 transition"
        >
          <div className="w-10 h-10 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center">
            <Keyboard className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-slate-700">手动录入</span>
        </button>

        <button
          type="button"
          onClick={onOpenShare}
          className="health-card rounded-[20px] py-3.5 px-2 flex flex-col items-center gap-2 active:scale-95 transition"
        >
          <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Share2 className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-slate-700">发给家人</span>
        </button>
      </section>

      {/* 近 7 天迷你走势卡片（自然填满全面屏底部视觉空间，点击直达完整趋势页） */}
      <button
        type="button"
        onClick={onGoHistory}
        className="w-full text-left health-card rounded-[22px] p-4 space-y-2.5 active:scale-[0.99] transition"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-base font-extrabold text-slate-900">近 7 天血压走势</span>
            {stats7.count > 0 && (
              <span className="text-xs font-semibold text-slate-400">
                共 {stats7.count} 次
              </span>
            )}
          </div>
          <div className="flex items-center gap-1 text-xs font-bold text-teal-700">
            {stats7.count > 0 ? (
              <span className="tabular-nums-bp">
                均值 {stats7.avgSys}/{stats7.avgDia}
              </span>
            ) : (
              <span>测量贴士</span>
            )}
            <ChevronRight className="w-4 h-4" />
          </div>
        </div>

        {sparkPoints.length >= 2 ? (
          <>
            <div className="rounded-2xl bg-[#F3F5F8]/80 px-2.5 py-2">
              {renderMiniSparkline()}
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500 px-0.5">
              <span>
                未超标率{' '}
                <strong
                  className={
                    stats7.normalRate >= 80 ? 'text-emerald-600' : 'text-amber-600'
                  }
                >
                  {stats7.normalRate}%
                </strong>
              </span>
              <span>
                最高 <strong className="text-slate-700 tabular-nums-bp">{stats7.maxSys}/{stats7.maxDia}</strong>
                {stats7.avgPulse !== null && (
                  <>
                    {' · '}平均心率 <strong className="text-slate-700 tabular-nums-bp">{stats7.avgPulse}</strong>
                  </>
                )}
              </span>
            </div>
          </>
        ) : (
          <div className="rounded-2xl bg-[#F3F5F8]/80 p-3.5 grid grid-cols-3 gap-2 text-center">
            <div className="space-y-1">
              <div className="text-xs font-extrabold text-teal-700">静坐 5 分钟</div>
              <div className="text-[11px] text-slate-500">测前放松不说话</div>
            </div>
            <div className="space-y-1 border-x border-slate-200/80 px-1">
              <div className="text-xs font-extrabold text-teal-700">袖带齐心脏</div>
              <div className="text-[11px] text-slate-500">手臂平放桌面</div>
            </div>
            <div className="space-y-1">
              <div className="text-xs font-extrabold text-teal-700">早中晚坚持</div>
              <div className="text-[11px] text-slate-500">满 2 次出走势图</div>
            </div>
          </div>
        )}
      </button>
    </div>
  );
}
