// Reduce una foto a JPG para guardarla en Firestore (mismos límites que PhotoCompressor en Android).
const MAX_BASE64_LENGTH = 880_000;
export const VOC_PHOTO_PX = 1280;
export const POST_IMAGE_PX = 1920;

const READ_ERROR = "No se pudo leer la imagen. Usa un archivo JPG o PNG.";

async function decode(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } catch {
    throw new Error(READ_ERROR);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function compress(file, maxPx) {
  const image = await decode(file);
  for (let side = maxPx; side >= 640; side *= 0.8) {
    const scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext("2d");
    // Un PNG transparente quedaría negro al pasar a JPG
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.75, 0.65, 0.5]) {
      const data = canvas.toDataURL("image/jpeg", quality).split(",")[1];
      if (data && data.length <= MAX_BASE64_LENGTH) return { mime: "image/jpeg", data, width: canvas.width, height: canvas.height };
    }
  }
  throw new Error("La imagen es demasiado grande. Prueba con otra.");
}
