export interface ProcessedImageResult {
  dataUrl: string;
  width: number;
  height: number;
  qualityStatus: 'ok' | 'warning';
  qualityWarnings: string[];
}

/**
 * Compresses, optionally rotates/crops, and runs print-quality checks
 * (resolution, brightness, overexposure, blur, aspect ratio) on a student/parent photo.
 */
export async function processAndCheckPhoto(
  fileOrDataUrl: File | string,
  options: { rotation?: number; zoom?: number; offsetX?: number; offsetY?: number } = {}
): Promise<ProcessedImageResult> {
  const srcUrl =
    typeof fileOrDataUrl === 'string'
      ? fileOrDataUrl
      : await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('Could not read image file.'));
          reader.readAsDataURL(fileOrDataUrl);
        });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => reject(new Error('Invalid or unsupported image file.'));
    i.src = srcUrl;
  });

  const origW = img.naturalWidth;
  const origH = img.naturalHeight;
  const warnings: string[] = [];

  if (origW < 240 || origH < 240) {
    warnings.push(`Low resolution (${origW}×${origH}px). Recommended at least 300×360px for print.`);
  }

  const ratio = origW / Math.max(1, origH);
  if (ratio > 1.35 || ratio < 0.55) {
    warnings.push('Unusual aspect ratio for a passport portrait. Please crop if needed.');
  }

  // Resize to print-optimal max dimension (900px) while preserving aspect ratio
  const maxDim = 900;
  const scale = Math.min(1, maxDim / Math.max(origW, origH));
  const rotation = ((options.rotation || 0) % 360 + 360) % 360;
  const swapAxes = rotation === 90 || rotation === 270;

  const targetW = Math.round((swapAxes ? origH : origW) * scale);
  const targetH = Math.round((swapAxes ? origW : origH) * scale);

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  ctx.save();
  ctx.translate(targetW / 2, targetH / 2);
  if (rotation) ctx.rotate((rotation * Math.PI) / 180);
  const zoom = options.zoom || 1;
  ctx.scale(zoom, zoom);
  const drawW = Math.round(origW * scale);
  const drawH = Math.round(origH * scale);
  ctx.drawImage(
    img,
    -drawW / 2 + (options.offsetX || 0),
    -drawH / 2 + (options.offsetY || 0),
    drawW,
    drawH
  );
  ctx.restore();

  // Quality analysis on a small 120x120 sample for speed
  const sampleSize = 120;
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = sampleSize;
  sampleCanvas.height = sampleSize;
  const sCtx = sampleCanvas.getContext('2d');
  if (sCtx) {
    sCtx.drawImage(canvas, 0, 0, sampleSize, sampleSize);
    const { data } = sCtx.getImageData(0, 0, sampleSize, sampleSize);
    let lumSum = 0;
    const gray = new Float32Array(sampleSize * sampleSize);
    for (let p = 0; p < sampleSize * sampleSize; p++) {
      const r = data[p * 4];
      const g = data[p * 4 + 1];
      const b = data[p * 4 + 2];
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      gray[p] = l;
      lumSum += l;
    }
    const meanLum = lumSum / (sampleSize * sampleSize);
    if (meanLum < 45) {
      warnings.push('Photograph appears very dark. Retake in better lighting if possible.');
    } else if (meanLum > 228) {
      warnings.push('Photograph appears overexposed / washed out.');
    }

    // Simple Laplacian variance for blur estimation
    let lapSum = 0;
    let lapSqSum = 0;
    let count = 0;
    for (let y = 1; y < sampleSize - 1; y++) {
      for (let x = 1; x < sampleSize - 1; x++) {
        const idx = y * sampleSize + x;
        const lap =
          gray[idx - sampleSize] +
          gray[idx + sampleSize] +
          gray[idx - 1] +
          gray[idx + 1] -
          4 * gray[idx];
        lapSum += lap;
        lapSqSum += lap * lap;
        count++;
      }
    }
    const lapMean = lapSum / count;
    const variance = lapSqSum / count - lapMean * lapMean;
    if (variance < 60) {
      warnings.push('Photograph may be blurry. Verify sharpness before printing.');
    }
  }

  const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
  return {
    dataUrl,
    width: targetW,
    height: targetH,
    qualityStatus: warnings.length > 0 ? 'warning' : 'ok',
    qualityWarnings: warnings,
  };
}
