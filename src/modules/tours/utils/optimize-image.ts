import sharp from "sharp";
import * as fs from "fs";

export async function optimizeImageInPlace(filePath: string) {
  const tempPath = filePath + ".tmp";

  await sharp(filePath)
    .resize(1200) // max width, keeps aspect ratio
    .jpeg({
      quality: 75, // 🔥 major size reduction
      mozjpeg: true,
    })
    .toFile(tempPath);

  fs.unlinkSync(filePath);      // remove original
  fs.renameSync(tempPath, filePath); // replace with optimized
}
