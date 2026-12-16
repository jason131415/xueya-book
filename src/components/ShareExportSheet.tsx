import { useState } from 'react';
import {
  FileJson,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  X,
} from 'lucide-react';
import type { BpRecord } from '../types/bp';
import { filterRecordsByDays } from '../lib/db';
import {
  isNativeAndroid,
  shareOrDownloadBinaryFile,
  shareOrDownloadTextFile,
} from '../lib/nativeBridge';

interface ShareExportSheetProps {
  records: BpRecord[];
  patientName: string;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

type RangeKey = 7 | 30 | 90 | 'all';

const RANGE_OPTIONS: Array<{ key: RangeKey; label: string }> = [
  { key: 7, label: '最近 7 天' },
  { key: 30, label: '最近 30 天' },
  { key: 90, label: '最近 90 天' },
  { key: 'all', label: '全部记录' },
];

export function ShareExportSheet({
  records,
  patientName,
  onClose,
  onNotify,
}: ShareExportSheetProps) {
  const [range, setRange] = useState<RangeKey>(30);
  const [busy, setBusy] = useState<string | null>(null);
  const [previewPng, setPreviewPng] = useState<string | null>(null);

  const filtered = filterRecordsByDays(records, range);
  const rangeLabel =
    RANGE_OPTIONS.find((o) => o.key === range)?.label ?? '最近 30 天';
  const dateStamp = new Date().toISOString().slice(0, 10);
  const safeName = patientName.trim().replace(/[/\\:*?"<>|]/g, '');
  const filePrefix = safeName ? `${safeName}_` : '';

  const handleSharePng = async () => {
    if (filtered.length === 0) {
      onNotify('该时间范围内还没有血压记录');
      return;
    }
    setBusy('png');
    try {
      const { generateSummaryPngBase64 } = await import('../lib/exporters');
      const { base64, dataUrl } = generateSummaryPngBase64({
        records: filtered,
        patientName,
        rangeLabel,
      });
      setPreviewPng(dataUrl);
      await shareOrDownloadBinaryFile({
        fileName: `${filePrefix}血压监测报告_${dateStamp}.png`,
        base64Data: base64,
        mimeType: 'image/png',
        shareTitle: '血压监测报告',
        shareText: `血压监测报告（${rangeLabel}，共 ${filtered.length} 次记录）`,
      });
      onNotify(
        isNativeAndroid()
          ? '已生成趋势长图，请在系统分享菜单中选择微信发送'
          : '趋势长图已保存到本地下载目录'
      );
    } catch (err) {
      onNotify(`生成长图失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  };

  const handleSharePdf = async () => {
    if (filtered.length === 0) {
      onNotify('该时间范围内还没有血压记录');
      return;
    }
    setBusy('pdf');
    try {
      const { generateMedicalPdfBase64 } = await import('../lib/exporters');
      const base64 = generateMedicalPdfBase64({
        records: filtered,
        patientName,
        rangeLabel,
      });
      await shareOrDownloadBinaryFile({
        fileName: `${filePrefix}血压复诊报告_${dateStamp}.pdf`,
        base64Data: base64,
        mimeType: 'application/pdf',
        shareTitle: '血压复诊报告（A4 打印版）',
        shareText: '适合医院复诊直接查看或 A4 打印',
      });
      onNotify(
        isNativeAndroid()
          ? 'A4 复诊 PDF 已生成，可直接发微信或打印'
          : 'A4 复诊 PDF 已下载'
      );
    } catch (err) {
      onNotify(`生成 PDF 失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  };

  const handleShareCsv = async () => {
    if (filtered.length === 0) {
      onNotify('该时间范围内还没有血压记录');
      return;
    }
    setBusy('csv');
    try {
      const { generateCsvContent } = await import('../lib/exporters');
      const csv = generateCsvContent(filtered);
      await shareOrDownloadTextFile({
        fileName: `${filePrefix}血压明细_${dateStamp}.csv`,
        textContent: csv,
        mimeType: 'text/csv;charset=utf-8',
        shareTitle: '血压监测 Excel 表格',
      });
      onNotify(isNativeAndroid() ? 'Excel 表格已生成，请选择微信发送' : 'Excel 表格 (CSV) 已下载');
    } catch (err) {
      onNotify(`导出 CSV 失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  };

  const handleShareJson = async () => {
    if (records.length === 0) {
      onNotify('目前还没有任何记录可备份');
      return;
    }
    setBusy('json');
    try {
      const { generateJsonBackupContent } = await import('../lib/exporters');
      const json = generateJsonBackupContent(records, patientName);
      await shareOrDownloadTextFile({
        fileName: `${filePrefix}血压完整备份_${dateStamp}.json`,
        textContent: json,
        mimeType: 'application/json;charset=utf-8',
        shareTitle: '血压小本完整数据备份',
        shareText: '可在网页端或新手机「设置 → 导入数据备份」中恢复',
      });
      onNotify(
        isNativeAndroid()
          ? `已打包全部 ${records.length} 条记录，请选择微信发给孩子`
          : `已导出全部 ${records.length} 条记录备份 (JSON)`
      );
    } catch (err) {
      onNotify(`导出备份失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center">
      <div className="w-full max-w-md max-h-[92vh] overflow-y-auto bg-[#F3F5F8] rounded-t-[28px] sm:rounded-[28px] shadow-2xl p-5 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">发给孩子 / 医生看</h2>
            <p className="text-sm text-slate-500 mt-0.5">
              当前范围共 {filtered.length} 条记录（总计 {records.length} 条）
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="w-11 h-11 rounded-xl bg-slate-200/80 text-slate-700 flex items-center justify-center"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* 时间范围选择 */}
        <div className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-slate-200/70">
          {RANGE_OPTIONS.map((opt) => (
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
              {opt.label.replace('最近 ', '')}
            </button>
          ))}
        </div>

        {/* 主推荐动作：一键发微信趋势长图 */}
        <button
          type="button"
          disabled={busy !== null}
          onClick={handleSharePng}
          className="w-full rounded-[24px] bg-gradient-to-br from-teal-600 to-teal-700 text-white p-5 shadow-lg shadow-teal-700/25 active:scale-[0.98] transition flex items-center gap-4 text-left disabled:opacity-60"
        >
          <div className="w-14 h-14 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
            {busy === 'png' ? (
              <Loader2 className="w-8 h-8 animate-spin" />
            ) : (
              <ImageIcon className="w-8 h-8" />
            )}
          </div>
          <div>
            <div className="text-2xl font-extrabold">发趋势图给孩子（推荐）</div>
            <div className="text-base text-teal-100 mt-0.5">
              生成高清长图（含折线图与异常标红），直接发微信
            </div>
          </div>
        </button>

        {/* 其他三种专业复诊与备份格式 */}
        <div className="space-y-2.5">
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleSharePdf}
            className="w-full health-card rounded-[20px] p-4 flex items-center gap-3.5 text-left active:scale-[0.99] transition disabled:opacity-60"
          >
            <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
              {busy === 'pdf' ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : (
                <FileText className="w-6 h-6" />
              )}
            </div>
            <div>
              <div className="text-lg font-bold text-slate-900">生成医生复诊单（A4 PDF）</div>
              <div className="text-sm text-slate-500">标准 A4 排版，去医院可直接展示或打印</div>
            </div>
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={handleShareCsv}
            className="w-full health-card rounded-[20px] p-4 flex items-center gap-3.5 text-left active:scale-[0.99] transition disabled:opacity-60"
          >
            <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              {busy === 'csv' ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-6 h-6" />
              )}
            </div>
            <div>
              <div className="text-lg font-bold text-slate-900">导出 Excel 表格（CSV）</div>
              <div className="text-sm text-slate-500">UTF-8 防乱码，适合电脑 Excel 统计分析</div>
            </div>
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={handleShareJson}
            className="w-full health-card rounded-[20px] p-4 flex items-center gap-3.5 text-left active:scale-[0.99] transition disabled:opacity-60"
          >
            <div className="w-12 h-12 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
              {busy === 'json' ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : (
                <FileJson className="w-6 h-6" />
              )}
            </div>
            <div>
              <div className="text-lg font-bold text-slate-900">导出完整数据备份（JSON）</div>
              <div className="text-sm text-slate-500">
                全量备份发给孩子在网页端导入查看，或换手机恢复
              </div>
            </div>
          </button>
        </div>

        {/* 长图预览（方便用户在网页或手机直接看效果） */}
        {previewPng && (
          <div className="rounded-2xl bg-white border border-slate-200 p-3 space-y-2">
            <div className="text-sm font-bold text-slate-700">长图效果预览：</div>
            <img
              src={previewPng}
              alt="趋势长图预览"
              className="w-full rounded-xl border border-slate-100"
            />
          </div>
        )}
      </div>
    </div>
  );
}
