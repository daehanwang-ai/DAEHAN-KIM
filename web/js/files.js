// Fotos y PDF: se reducen en el teléfono antes de enviarse, para que la página siga siendo ligera.
import { Problem } from "./logic.js";

async function decode(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } catch {
    throw new Problem("image", "No se pudo abrir la imagen. Usa un archivo JPG o PNG.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function paper(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff"; // un PNG transparente quedaría negro al pasar a JPG
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, context };
}
async function jpegUnder(limit, draw) {
  for (const scale of [1, 0.8, 0.62, 0.48]) {
    const canvas = await draw(scale);
    for (const quality of [0.84, 0.74, 0.62]) {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= limit) return { bytes: new Uint8Array(await blob.arrayBuffer()), w: canvas.width, h: canvas.height };
    }
  }
  throw new Problem("image", "La imagen es demasiado grande. Prueba con otra.");
}

/** JPG de [side] píxeles como máximo y menos de [limit] bytes: { bytes, w, h }. */
/** Texto de un CSV. Excel lo guarda en UTF-8 o en la codificación de Windows, según la versión. */
export async function readTextFile(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0x50 && bytes[1] === 0x4B) throw Object.assign(new Error("Es un libro de Excel. En Excel elige Guardar como, tipo CSV, y sube ese archivo."), { friendly: true });
  if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder("utf-16le").decode(bytes);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1252").decode(bytes); }
}

export async function compressImage(file, { side, limit }) {
  const image = await decode(file);
  const fit = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight));
  return jpegUnder(limit, (scale) => {
    const { canvas, context } = paper(image.naturalWidth * fit * scale, image.naturalHeight * fit * scale);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  });
}

export const PDF_BYTES = 8 * 1024 * 1024;
export const PDF_PAGES = 10;

/** Muchos teléfonos no muestran un PDF dentro de una página: se guarda también una imagen de cada hoja. */
export async function readPdf(file) {
  if (file.size > PDF_BYTES) throw new Problem("pdf", "El PDF pesa más de 8 MB. Expórtalo con menor calidad e inténtalo de nuevo.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const folder = globalThis.semexPdfjs ?? new URL("../vendor/pdfjs/", import.meta.url).href; // la demostración lo toma de otro sitio
  const pdfjs = await import(`${folder}pdf.min.mjs`).catch(() => { throw new Problem("offline"); });
  pdfjs.GlobalWorkerOptions.workerSrc = `${folder}pdf.worker.min.mjs`;
  // pdf.js se queda con los bytes que recibe: se le da una copia
  const task = pdfjs.getDocument({ data: bytes.slice(), isEvalSupported: false, standardFontDataUrl: `${folder}standard_fonts/` });
  try {
    const pdf = await task.promise;
    const pages = [];
    for (let n = 1; n <= Math.min(pdf.numPages, PDF_PAGES); n++) {
      const page = await pdf.getPage(n);
      const natural = page.getViewport({ scale: 1 });
      const width = natural.width > natural.height ? 1800 : 1400;
      pages.push(await jpegUnder(600_000, async (scale) => {
        const viewport = page.getViewport({ scale: (width / natural.width) * scale });
        const { canvas, context } = paper(viewport.width, viewport.height);
        await page.render({ canvasContext: context, viewport }).promise;
        return canvas;
      }));
    }
    return { pages, pdf: { name: file.name, bytes }, total: pdf.numPages };
  } catch (error) {
    if (error.friendly) throw error;
    throw new Problem("pdf", error.name === "PasswordException" ? "El PDF tiene contraseña. Guárdalo sin contraseña y vuelve a subirlo." : "No se pudo abrir el PDF. Vuelve a exportarlo e inténtalo de nuevo.");
  } finally {
    task.destroy();
  }
}
