export interface IngestedPage {
  name: string;
  sourceFile: string;
  pageNum: number;
  dataUrl: string;
}

/**
 * Compresses an Image file or Canvas to crisp max-1200px JPEG (~100-150KB)
 * for 3x faster upload & Gemini Vision processing.
 */
async function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxDim = 1200;
      let { width, height } = img;
      if (Math.max(width, height) > maxDim) {
        const scale = maxDim / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas context unavailable"));
        return;
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Failed to read image: ${file.name}`));
    };
    img.src = url;
  });
}

/**
 * Renders multi-page PDF files directly in the browser using pdfjs-dist
 * (zero server-side PDF dependencies, super fast on Vercel!).
 */
async function renderPdfPages(file: File): Promise<IngestedPage[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise;
  const pages: IngestedPage[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const baseViewport = page.getViewport({ scale: 1.0 });
    const targetScale = Math.min(2.0, 1200 / Math.max(baseViewport.width, baseViewport.height));
    const viewport = page.getViewport({ scale: Math.max(1.2, targetScale) });

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) continue;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport }).promise;
    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);

    pages.push({
      name: `${file.name} (Page ${p}/${pdf.numPages})`,
      sourceFile: file.name,
      pageNum: p,
      dataUrl,
    });
  }

  return pages;
}

export async function ingestFilesInBrowser(files: File[]): Promise<IngestedPage[]> {
  const allPages: IngestedPage[] = [];
  for (const file of files) {
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".pdf") || file.type === "application/pdf") {
      const pdfPages = await renderPdfPages(file);
      allPages.push(...pdfPages);
    } else if (file.type.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(lower)) {
      const dataUrl = await compressImageFile(file);
      allPages.push({
        name: file.name,
        sourceFile: file.name,
        pageNum: 1,
        dataUrl,
      });
    }
  }
  return allPages;
}

/**
 * Runs async tasks with bounded concurrency (e.g., 3 students graded in parallel!)
 */
export async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
  onProgress?: (completed: number, total: number) => void
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  let completed = 0;

  async function runner() {
    while (nextIdx < items.length) {
      const curr = nextIdx++;
      results[curr] = await worker(items[curr], curr);
      completed++;
      onProgress?.(completed, items.length);
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => runner()
  );
  await Promise.all(workers);
  return results;
}
