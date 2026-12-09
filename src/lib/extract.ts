// Browser-side text extraction for uploaded documents.
export const MAX_BYTES = 8 * 1024 * 1024;
export const MAX_MEDIA_BYTES = 50 * 1024 * 1024;
export const isMedia = (name: string) => /\.(png|jpe?g|gif|webp|svg|mp4|webm|mov|m4v|mp3|wav|m4a|ogg)$/i.test(name);
export const MAX_CHARS = 60000;
export const ACCEPT = ".pdf,.docx,.txt,.md,.csv,.png,.jpg,.jpeg,.gif,.webp,.svg,.mp4,.webm,.mov,.m4v,.mp3,.wav,.m4a,.ogg";

export async function extractText(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  let text = "";
  if (isMedia(name)) return "";
  if (/\.(txt|md|csv)$/.test(name)) {
    text = await file.text();
  } else if (name.endsWith(".docx")) {
    const mammoth = await import("mammoth");
    text = (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
  } else if (name.endsWith(".pdf")) {
    const pdfjs = await import("pdfjs-dist");
    const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    const pages = Math.min(pdf.numPages, 100);
    for (let i = 1; i <= pages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      text += content.items.map((it) => ("str" in it ? it.str : "")).join(" ") + "\n";
    }
  } else {
    throw new Error("Formato no soportado");
  }
  return text.replace(/\s+\n/g, "\n").trim().slice(0, MAX_CHARS);
}
