// Shrinks a photo to a small JPEG (data URL) so it can be stored in Firestore without Firebase Storage.
export async function toJpeg(file, maxSide, quality, maxChars) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, maxSide / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    let q = quality, out = c.toDataURL('image/jpeg', q);
    while (out.length > maxChars && q > 0.3) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
    if (out.length > maxChars) throw new Error('too_big');
    return out;
  } finally { URL.revokeObjectURL(url); }
}
