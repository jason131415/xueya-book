import { Capacitor } from '@capacitor/core';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Network } from '@capacitor/network';
import { Share } from '@capacitor/share';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import type { ReminderItem } from '../types/bp';
import { compressImageDataUrl } from './imageCompressor';
import {
  extractDateFromCapacitorExif,
  extractDateFromFilename,
  extractExifDateFromBuffer,
  type ExtractedPhotoTime,
} from './photoMetadata';

export interface CapturedPhotoResult {
  dataUrl: string;
  photoTime: ExtractedPhotoTime;
}

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform();
}

function base64DataUrlToArrayBuffer(dataUrl: string): ArrayBuffer | null {
  try {
    const comma = dataUrl.indexOf(',');
    const b64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
    // 只解码前 ~170KB Base64（对应 ~128KB 原始字节，足够覆盖 EXIF 头）
    const headB64 = b64.slice(0, 174760);
    const bin = atob(headB64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes.buffer;
  } catch {
    return null;
  }
}

/**
 * 拉起原生相机或相册拍照并压缩返回 JPEG DataURL + 照片原始拍摄时间
 * 返回 null 表示用户主动取消
 */
export async function capturePhotoNative(
  source: 'camera' | 'photos' = 'camera'
): Promise<CapturedPhotoResult | null> {
  try {
    const photo = await Camera.getPhoto({
      quality: 90,
      allowEditing: false,
      resultType: CameraResultType.DataUrl,
      source: source === 'camera' ? CameraSource.Camera : CameraSource.Photos,
      saveToGallery: false,
      correctOrientation: true,
    });
    if (!photo.dataUrl) return null;

    // 1. 优先从 Capacitor 返回的 exif 对象提取拍摄时间
    let photoTime = extractDateFromCapacitorExif(
      photo.exif as Record<string, unknown> | undefined
    );

    // 2. 若 exif 对象为空（部分相册/ROM 不填 exif 字段），直接解析原图二进制 JPEG EXIF 头
    if (!photoTime) {
      const buf = base64DataUrlToArrayBuffer(photo.dataUrl);
      const exifDate = buf ? extractExifDateFromBuffer(buf) : null;
      if (exifDate) {
        photoTime = {
          iso: exifDate.toISOString(),
          source: 'exif',
          label: '已自动读取照片拍摄时间 (EXIF)',
        };
      }
    }

    // 3. 若照片 EXIF 被微信等软件抹掉，尝试从路径文件名提取时间
    if (!photoTime && (photo.path || photo.webPath)) {
      const nameDate = extractDateFromFilename(photo.path ?? photo.webPath ?? '');
      if (nameDate) {
        photoTime = {
          iso: nameDate.toISOString(),
          source: 'filename',
          label: '已从照片文件名读取拍摄时间',
        };
      }
    }

    if (!photoTime) {
      photoTime = {
        iso: new Date().toISOString(),
        source: 'now',
        label: '使用当前时间（可手动修改）',
      };
    }

    const compressed = await compressImageDataUrl(photo.dataUrl, 1600, 0.9);
    return { dataUrl: compressed, photoTime };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('cancel') || msg.toLowerCase().includes('user')) {
      return null;
    }
    throw new Error(`相机调用失败：${msg}`);
  }
}

/**
 * 中文语音播报（安卓走原生 TTS，网页走 speechSynthesis 兜底）
 */
export async function speakChinese(text: string, rate = 0.9): Promise<void> {
  if (!text.trim()) return;
  try {
    if (Capacitor.isNativePlatform()) {
      await TextToSpeech.stop().catch(() => {});
      await TextToSpeech.speak({
        text,
        lang: 'zh-CN',
        rate,
        pitch: 1.0,
        volume: 1.0,
        category: 'ambient',
      });
      return;
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'zh-CN';
      utterance.rate = rate;
      window.speechSynthesis.speak(utterance);
    }
  } catch {
    // 语音播报失败不阻断核心记录流程
  }
}

export async function stopSpeaking(): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      await TextToSpeech.stop();
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // ignore
  }
}

/**
 * 网络连通性检测与恢复监听
 */
export async function checkIsOnline(): Promise<boolean> {
  try {
    if (Capacitor.isNativePlatform()) {
      const status = await Network.getStatus();
      return status.connected;
    }
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  } catch {
    return true;
  }
}

export function subscribeNetworkChange(callback: (connected: boolean) => void): () => void {
  if (Capacitor.isNativePlatform()) {
    const handlePromise = Network.addListener('networkStatusChange', (status) => {
      callback(status.connected);
    });
    return () => {
      handlePromise.then((h) => h.remove()).catch(() => {});
    };
  }

  const onOnline = () => callback(true);
  const onOffline = () => callback(false);
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  return () => {
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
  };
}

/**
 * 同步每日本地血压测量提醒
 */
export async function syncDailyReminders(
  reminders: ReminderItem[]
): Promise<{ ok: boolean; message: string }> {
  if (!Capacitor.isNativePlatform()) {
    return {
      ok: true,
      message: '已保存提醒时间（每日定时闹钟将在安装安卓 APK 后生效）',
    };
  }

  try {
    const perm = await LocalNotifications.requestPermissions();
    if (perm.display !== 'granted') {
      return {
        ok: false,
        message: '未获得通知权限，请在手机「设置 → 应用 → 血压小本 → 通知」中开启允许通知',
      };
    }

    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map((n) => ({ id: n.id })),
      });
    }

    const enabledList = reminders.filter((r) => r.enabled);
    if (enabledList.length === 0) {
      return { ok: true, message: '已关闭所有每日提醒' };
    }

    await LocalNotifications.schedule({
      notifications: enabledList.map((r) => ({
        id: r.id,
        title: `⏰ ${r.label}`,
        body: '记得静坐 5 分钟后量一次血压，拍张照就能自动记好哦！',
        schedule: {
          on: {
            hour: r.hour,
            minute: r.minute,
          },
          repeats: true,
          allowWhileIdle: true,
        },
        sound: undefined,
      })),
    });

    return {
      ok: true,
      message: `已开启 ${enabledList.length} 个每日定时提醒`,
    };
  } catch (err) {
    return {
      ok: false,
      message: `提醒设置失败：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/**
 * 发送 5 秒后测试通知，便于子女装机时现场验证手机权限是否已放行
 */
export async function scheduleTestReminder(): Promise<{ ok: boolean; message: string }> {
  if (!Capacitor.isNativePlatform()) {
    if (typeof Notification !== 'undefined') {
      const p = await Notification.requestPermission();
      if (p === 'granted') {
        setTimeout(() => {
          new Notification('⏰ 血压小本测试提醒', {
            body: '网页通知测试成功！安装安卓 APK 后可支持锁屏每日闹钟。',
          });
        }, 3000);
        return { ok: true, message: '3 秒后将弹出网页测试通知' };
      }
    }
    return { ok: true, message: '浏览器未开启通知权限；安装安卓 APK 后可真机测试系统提醒' };
  }

  try {
    const perm = await LocalNotifications.requestPermissions();
    if (perm.display !== 'granted') {
      return {
        ok: false,
        message: '通知权限被拒绝，请先在系统设置中打开「血压小本」的通知权限',
      };
    }

    await LocalNotifications.schedule({
      notifications: [
        {
          id: 9999,
          title: '⏰ 血压小本 · 提醒测试成功',
          body: '太棒了！每天到点手机就会这样提醒您量血压。',
          schedule: {
            at: new Date(Date.now() + 5000),
            allowWhileIdle: true,
          },
        },
      ],
    });
    return { ok: true, message: '已预约 5 秒后弹出测试通知，请留意手机顶部通知栏' };
  } catch (err) {
    return {
      ok: false,
      message: `测试通知失败：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

/**
 * 分享或下载二进制文件（Base64 无 data: 前缀）
 */
export async function shareOrDownloadBinaryFile(options: {
  fileName: string;
  base64Data: string;
  mimeType: string;
  shareTitle: string;
  shareText?: string;
}): Promise<void> {
  const { fileName, base64Data, mimeType, shareTitle, shareText } = options;

  if (Capacitor.isNativePlatform()) {
    const written = await Filesystem.writeFile({
      path: fileName,
      data: base64Data,
      directory: Directory.Cache,
    });
    await Share.share({
      title: shareTitle,
      text: shareText,
      files: [written.uri],
      dialogTitle: shareTitle,
    });
    return;
  }

  // Web 下载回退
  const binaryString = atob(base64Data);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i += 1) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  triggerBrowserDownload(blob, fileName);
}

/**
 * 分享或下载文本文件（CSV / JSON）
 */
export async function shareOrDownloadTextFile(options: {
  fileName: string;
  textContent: string;
  mimeType: string;
  shareTitle: string;
  shareText?: string;
}): Promise<void> {
  const { fileName, textContent, mimeType, shareTitle, shareText } = options;

  if (Capacitor.isNativePlatform()) {
    const written = await Filesystem.writeFile({
      path: fileName,
      data: textContent,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({
      title: shareTitle,
      text: shareText,
      files: [written.uri],
      dialogTitle: shareTitle,
    });
    return;
  }

  const blob = new Blob([textContent], { type: mimeType });
  triggerBrowserDownload(blob, fileName);
}

function triggerBrowserDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
