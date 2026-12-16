/**
 * 将拍摄的高分辨率照片压缩至适合视觉大模型识别的高清尺寸（长边 <= 1600px，JPEG 0.90）
 * 高质量保留电子血压计红字 LED / 液晶七段数码管的锐利边缘，减少红光涂抹和伪影
 */
export async function compressImageDataUrl(
  dataUrl: string,
  maxEdge = 1600,
  quality = 0.9
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      if (width > maxEdge || height > maxEdge) {
        if (width >= height) {
          height = Math.round((height * maxEdge) / width);
          width = maxEdge;
        } else {
          width = Math.round((width * maxEdge) / height);
          height = maxEdge;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      try {
        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed);
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error('图片读取失败，请重新拍摄'));
    img.src = dataUrl;
  });
}

export interface LedCloseupBundle {
  closeupOriginal: string;
  closeupClean: string;
}

/**
 * 自动检测黑底红字 LED 血压计（如欧姆龙健太郎等）的发光数字区：
 * 1. 基于高饱和红光阈值（排除肤色、木桌与白色机身）做网格连通聚类，锁定核心数字屏区域；
 * 2. 裁切并放大生成两张高清辅助图：
 *    - closeupOriginal：原色高清特写（保留周边中文标签）
 *    - closeupClean：平滑消除未点亮暗灰“8”底纹的纯净发光图（彻底消除 1/7/6/0/3 与 8 的混淆）
 * 若非红字 LED 屏幕（如普通灰底黑字 LCD），返回 null，不干扰原图识别。
 */
export async function extractLedCloseupImages(
  dataUrl: string
): Promise<LedCloseupBundle | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const srcW = img.width;
        const srcH = img.height;
        if (srcW < 60 || srcH < 60) {
          resolve(null);
          return;
        }

        // 先在中等分析画布（长边 <= 480px）快速做红光聚类定位，耗时 < 15ms
        const analyzeScale = Math.min(1, 480 / Math.max(srcW, srcH));
        const aw = Math.max(1, Math.round(srcW * analyzeScale));
        const ah = Math.max(1, Math.round(srcH * analyzeScale));
        const aCanvas = document.createElement('canvas');
        aCanvas.width = aw;
        aCanvas.height = ah;
        const aCtx = aCanvas.getContext('2d', { willReadFrequently: true });
        if (!aCtx) {
          resolve(null);
          return;
        }
        aCtx.drawImage(img, 0, 0, aw, ah);
        const { data } = aCtx.getImageData(0, 0, aw, ah);

        const gridMax = 48;
        const cellSize = Math.max(aw, ah) / gridMax;
        const cols = Math.max(1, Math.ceil(aw / cellSize));
        const rows = Math.max(1, Math.ceil(ah / cellSize));
        const counts = new Int32Array(cols * rows);

        let totalRedPixels = 0;
        for (let y = 0; y < ah; y += 1) {
          const gy = Math.min(rows - 1, Math.floor(y / cellSize));
          const rowOffset = y * aw;
          for (let x = 0; x < aw; x += 1) {
            const idx = (rowOffset + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            // 严格匹配黑底红字 LED 发光像素，排除人手肤色与暖色桌面
            if (r >= 150 && g <= 108 && b <= 108 && r - g >= 72 && r - b >= 72) {
              const gx = Math.min(cols - 1, Math.floor(x / cellSize));
              counts[gy * cols + gx] += 1;
              totalRedPixels += 1;
            }
          }
        }

        // 红光像素过少说明不是红字 LED 血压计
        if (totalRedPixels < 35) {
          resolve(null);
          return;
        }

        // 连通分量聚类（半径 3 格合并高压/低压/脉搏三行，同时隔离远处无关红色指示灯）
        const visited = new Uint8Array(cols * rows);
        let bestScore = 0;
        let bestCells: Array<[number, number]> = [];

        for (let gy = 0; gy < rows; gy += 1) {
          for (let gx = 0; gx < cols; gx += 1) {
            const startIdx = gy * cols + gx;
            if (counts[startIdx] < 1 || visited[startIdx]) continue;
            const stack: Array<[number, number]> = [[gx, gy]];
            visited[startIdx] = 1;
            const comp: Array<[number, number]> = [];
            let score = 0;

            while (stack.length > 0) {
              const [cx, cy] = stack.pop()!;
              comp.push([cx, cy]);
              score += counts[cy * cols + cx];
              for (let dy = -3; dy <= 3; dy += 1) {
                const ny = cy + dy;
                if (ny < 0 || ny >= rows) continue;
                for (let dx = -3; dx <= 3; dx += 1) {
                  const nx = cx + dx;
                  if (nx < 0 || nx >= cols) continue;
                  const nIdx = ny * cols + nx;
                  if (counts[nIdx] >= 1 && !visited[nIdx]) {
                    visited[nIdx] = 1;
                    stack.push([nx, ny]);
                  }
                }
              }
            }

            if (score > bestScore) {
              bestScore = score;
              bestCells = comp;
            }
          }
        }

        if (bestScore < 35 || bestCells.length < 3) {
          resolve(null);
          return;
        }

        let minGx = cols;
        let maxGx = 0;
        let minGy = rows;
        let maxGy = 0;
        for (const [cx, cy] of bestCells) {
          if (cx < minGx) minGx = cx;
          if (cx > maxGx) maxGx = cx;
          if (cy < minGy) minGy = cy;
          if (cy > maxGy) maxGy = cy;
        }

        // 映射回原图坐标系并留足边距（保留左侧中文标签，防边缘切字）
        const spanX = Math.max(1, maxGx - minGx + 1);
        const spanY = Math.max(1, maxGy - minGy + 1);
        const padLeft = Math.max(2.2, spanX * 0.42);
        const padRight = Math.max(1.8, spanX * 0.28);
        const padTop = Math.max(1.8, spanY * 0.24);
        const padBottom = Math.max(1.8, spanY * 0.24);

        const sx0 = Math.max(0, Math.floor(((minGx - padLeft) * cellSize) / analyzeScale));
        const sy0 = Math.max(0, Math.floor(((minGy - padTop) * cellSize) / analyzeScale));
        const sx1 = Math.min(srcW, Math.ceil(((maxGx + 1 + padRight) * cellSize) / analyzeScale));
        const sy1 = Math.min(srcH, Math.ceil(((maxGy + 1 + padBottom) * cellSize) / analyzeScale));

        const cropW = sx1 - sx0;
        const cropH = sy1 - sy0;
        if (cropW < 24 || cropH < 24) {
          resolve(null);
          return;
        }

        // 将特写放大/标准化到长边 ~768px，让视觉模型看得一清二楚
        const targetMax = 768;
        const outScale = targetMax / Math.max(cropW, cropH);
        const outW = Math.max(120, Math.round(cropW * outScale));
        const outH = Math.max(120, Math.round(cropH * outScale));

        // 1. 原色高清特写
        const origCanvas = document.createElement('canvas');
        origCanvas.width = outW;
        origCanvas.height = outH;
        const origCtx = origCanvas.getContext('2d', { willReadFrequently: true });
        if (!origCtx) {
          resolve(null);
          return;
        }
        origCtx.imageSmoothingEnabled = true;
        origCtx.imageSmoothingQuality = 'high';
        origCtx.drawImage(img, sx0, sy0, cropW, cropH, 0, 0, outW, outH);
        const closeupOriginal = origCanvas.toDataURL('image/jpeg', 0.92);

        // 2. 平滑消除未点亮暗灰“8”底纹的纯净红光特写
        const cleanCanvas = document.createElement('canvas');
        cleanCanvas.width = outW;
        cleanCanvas.height = outH;
        const cleanCtx = cleanCanvas.getContext('2d');
        if (!cleanCtx) {
          resolve({ closeupOriginal, closeupClean: closeupOriginal });
          return;
        }

        const imgData = origCtx.getImageData(0, 0, outW, outH);
        const px = imgData.data;
        for (let i = 0; i < px.length; i += 4) {
          const r = px[i];
          const g = px[i + 1];
          const b = px[i + 2];
          const redness = r - Math.max(g, b);
          if (redness < 38 || r < 98) {
            px[i] = 10;
            px[i + 1] = 12;
            px[i + 2] = 16;
          } else {
            const t = Math.min(1, (redness - 38) / 105);
            const smooth = t * t * (3 - 2 * t);
            px[i] = Math.round(20 + smooth * 235);
            px[i + 1] = Math.round(12 + Math.max(0, t - 0.55) * 180);
            px[i + 2] = Math.round(16 + Math.max(0, t - 0.7) * 160);
          }
          px[i + 3] = 255;
        }
        cleanCtx.putImageData(imgData, 0, 0);
        const closeupClean = cleanCanvas.toDataURL('image/png');

        resolve({ closeupOriginal, closeupClean });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('无法解析所选图片'));
      }
    };
    reader.onerror = () => reject(new Error('图片文件读取出错'));
    reader.readAsDataURL(file);
  });
}
