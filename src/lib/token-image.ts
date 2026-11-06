/** Decode locally, crop the central square, and persist a bounded-size image. */
export async function cropTokenImage(file: File): Promise<string> {
  if (!file.size || (file.type && !file.type.startsWith("image/"))) {
    throw new Error("请选择有效的图片文件。");
  }
  let source: ImageBitmap | HTMLImageElement;
  let objectURL: string | undefined;
  try {
    try {
      source = await createImageBitmap(file, {
        imageOrientation: "from-image",
      });
    } catch {
      objectURL = URL.createObjectURL(file);
      const img = new Image();
      img.src = objectURL;
      await img.decode();
      source = img;
    }
    try {
      const width =
        source instanceof HTMLImageElement ? source.naturalWidth : source.width;
      const height =
        source instanceof HTMLImageElement
          ? source.naturalHeight
          : source.height;
      if (!width || !height) throw new Error("Empty image");
      const side = Math.min(width, height);
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 512;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(
        source,
        (width - side) / 2,
        (height - side) / 2,
        side,
        side,
        0,
        0,
        512,
        512,
      );
      return canvas.toDataURL("image/webp", 0.86);
    } finally {
      if (typeof ImageBitmap !== "undefined" && source instanceof ImageBitmap)
        source.close();
    }
  } catch {
    throw new Error("无法读取这张图片，请尝试 JPG、PNG 或 WebP 文件。");
  } finally {
    if (objectURL) URL.revokeObjectURL(objectURL);
  }
}

export async function prepareTokenImage(file: File) {
  const [header, encoded] = (await cropTokenImage(file)).split(",");
  const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
  const type = header.match(/^data:([^;]+)/)?.[1] || "image/webp";
  const extension = type === "image/png" ? "png" : type === "image/jpeg" ? "jpg" : "webp";
  return new File([bytes], `token.${extension}`, { type });
}
