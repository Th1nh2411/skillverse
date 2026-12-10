/**
 * Nén ảnh ngay trên máy trước khi tải lên (mẹo nhanh): thu về tối đa `maxSide` px cạnh dài và ≤ `maxBytes`,
 * xuất JPEG qua canvas. Ảnh đã đủ nhỏ và đúng loại thì giữ nguyên.
 */
export type CompressedImage = { blob: Blob; type: string; width: number; height: number };

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      // Safari cũ: rơi xuống <img>.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => undefined };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function compressImage(
  file: File,
  opts: { maxBytes: number; maxSide?: number; allowedTypes: string[] },
): Promise<CompressedImage> {
  const maxSide = opts.maxSide ?? 1600;
  const img = await decode(file);
  try {
    if (!img.width || !img.height) throw new Error("Không đọc được ảnh này.");
    const longSide = Math.max(img.width, img.height);
    if (longSide <= maxSide && file.size <= opts.maxBytes && opts.allowedTypes.includes(file.type)) {
      return { blob: file, type: file.type, width: img.width, height: img.height };
    }
    let scale = Math.min(1, maxSide / longSide);
    // Tối đa 4 vòng: giảm chất lượng trước, rồi mới thu nhỏ thêm.
    for (let round = 0; round < 4; round++) {
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Trình duyệt không xử lý được ảnh.");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img.source, 0, 0, w, h);
      for (const q of [0.86, 0.74, 0.6]) {
        const blob = await toBlob(canvas, "image/jpeg", q);
        if (blob && blob.size <= opts.maxBytes) return { blob, type: "image/jpeg", width: w, height: h };
      }
      scale *= 0.75;
    }
    throw new Error("Ảnh quá nặng. Thử ảnh khác.");
  } finally {
    img.close();
  }
}

/** Ảnh bìa cho clip: chụp khung hình đầu (≈0,1 giây) thành JPEG ≤ 1280px. Lỗi → null (clip vẫn đăng được). */
export function capturePoster(videoUrl: string, maxSide = 1280): Promise<Blob | null> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    let done = false;
    const finish = (b: Blob | null) => {
      if (done) return;
      done = true;
      v.removeAttribute("src");
      v.load();
      resolve(b);
    };
    const timer = setTimeout(() => finish(null), 5000);
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.onerror = () => finish(null);
    v.onloadeddata = () => {
      try {
        v.currentTime = Math.min(0.1, (Number.isFinite(v.duration) ? v.duration : 1) / 2);
      } catch {
        finish(null);
      }
    };
    v.onseeked = () => {
      try {
        const scale = Math.min(1, maxSide / Math.max(v.videoWidth, v.videoHeight, 1));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(v.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(v.videoHeight * scale));
        canvas.getContext("2d")?.drawImage(v, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (b) => {
            clearTimeout(timer);
            finish(b);
          },
          "image/jpeg",
          0.8,
        );
      } catch {
        finish(null);
      }
    };
    v.src = videoUrl;
  });
}

/** PUT lên URL ký, có tiến độ. */
export function putBlob(url: string, blob: Blob, headers: Record<string, string>, onPct?: (n: number) => void): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onPct?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("Tải lên không thành công. Thử lại.")));
    xhr.onerror = () => reject(new Error("Mất kết nối khi tải lên. Thử lại."));
    xhr.send(blob);
  });
}
