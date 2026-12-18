// Browser-side OCR for fictional Producer intake examples in staging.
const assets = new URL("./ocr/", import.meta.url);
const IMAGE_LIMIT = 5 * 1024 * 1024;
const PIXEL_LIMIT = 16_000_000;
let library;

function loadLibrary() {
  if (!library) {
    library = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = new URL("tesseract.min.js", assets).href;
      script.onload = () => resolve(window.Tesseract);
      script.onerror = () => {
        script.remove();
        library = null;
        reject(new Error("OCR library unavailable"));
      };
      document.head.append(script);
    });
  }
  return library;
}

export async function readProducerPhoto(file, signal) {
  if (!["image/png", "image/jpeg"].includes(file.type) || file.size > IMAGE_LIMIT || !file.size) {
    throw new Error("Unsupported image");
  }
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  try {
    if (bitmap.width * bitmap.height > PIXEL_LIMIT) throw new Error("Image too large");
    const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  } finally {
    bitmap.close();
  }

  const tesseract = await loadLibrary();
  signal.throwIfAborted();

  let worker;
  let rejectPending;
  const stop = () => {
    rejectPending(signal.reason);
    if (worker) void worker.terminate();
  };
  const cancelled = new Promise((resolve, reject) => { rejectPending = reject; });
  signal.addEventListener("abort", stop, {once: true});
  const work = async () => {
    worker = await tesseract.createWorker(["hin", "eng"], 1, {
      workerPath: new URL("worker.min.js", assets).href,
      corePath: new URL("tesseract-core-lstm.wasm.js", assets).href,
      langPath: assets.href,
      workerBlobURL: false,
      cacheMethod: "none",
    });
    try {
      signal.throwIfAborted();
      const {data} = await worker.recognize(canvas);
      return data.text.trim();
    } finally {
      await worker.terminate();
    }
  };
  try {
    return await Promise.race([work(), cancelled]);
  } finally {
    signal.removeEventListener("abort", stop);
    canvas.width = 0;
  }
}
