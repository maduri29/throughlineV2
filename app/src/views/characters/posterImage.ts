export const posterHue = (id: string) =>
  [...id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 360;

export const posterMonogram = (title: string) =>
  title
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("") || "?";

export async function processPosterImage(file: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 10 * 1024 * 1024)
    throw new Error("Choose a JPG, PNG or WebP image under 10 MB.");
  const bitmap = await createImageBitmap(file);
  const canvas = Object.assign(document.createElement("canvas"), { width: 480, height: 640 });
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Image processing unavailable");
  const s = Math.max(480 / bitmap.width, 640 / bitmap.height);
  ctx.drawImage(
    bitmap,
    (480 - bitmap.width * s) / 2,
    (640 - bitmap.height * s) / 2,
    bitmap.width * s,
    bitmap.height * s,
  );
  bitmap.close();
  return canvas.toDataURL("image/webp", 0.8);
}
