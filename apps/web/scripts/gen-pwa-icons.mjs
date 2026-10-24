import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const LOGO = fileURLToPath(
  new URL("../public/brand/company-logo.png", import.meta.url),
);
const OUT = fileURLToPath(new URL("../public/icons/", import.meta.url));
const BG = "#14161a";

async function makeSquare(size, logoRatio, outName) {
  const width = Math.round(size * logoRatio);
  const resized = await sharp(LOGO).resize({ width }).png().toBuffer();
  const meta = await sharp(resized).metadata();
  await sharp({
    create: { width: size, height: size, channels: 4, background: BG },
  })
    .composite([
      {
        input: resized,
        top: Math.round((size - (meta.height ?? size)) / 2),
        left: Math.round((size - width) / 2),
      },
    ])
    .png()
    .toFile(OUT + outName);
  console.log("wrote", outName);
}

await mkdir(OUT, { recursive: true });
await makeSquare(512, 0.86, "icon-512.png");
await makeSquare(192, 0.86, "icon-192.png");
await makeSquare(512, 0.56, "icon-maskable-512.png");
