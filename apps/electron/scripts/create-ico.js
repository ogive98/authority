#!/usr/bin/env node

/**
 * Create a minimal valid ICO file from PNG
 * ICO format: 6 byte header + 16 byte entry + image data
 */

const fs = require('fs');
const path = require('path');

const BUILD_DIR = path.join(__dirname, '..', 'build');
const PNG_PATH = path.join(BUILD_DIR, 'icon.png');

function createIco(pngBuffer) {
  // ICO Header: Reserved(2) + Type(2) + Count(2)
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);  // Reserved
  header.writeUInt16LE(1, 2);  // Type (1 = ICO)
  header.writeUInt16LE(1, 4);  // Count (1 image)

  // ICO Entry: Width(1) + Height(1) + Colors(1) + Reserved(1) + Planes(2) + BitCount(2) + Size(4) + Offset(4)
  const entry = Buffer.alloc(16);
  entry.writeUInt8(0, 0);      // Width (0 = 256)
  entry.writeUInt8(0, 1);      // Height (0 = 256)
  entry.writeUInt8(0, 2);      // Color palette
  entry.writeUInt8(0, 3);      // Reserved
  entry.writeUInt16LE(1, 4);   // Color planes
  entry.writeUInt16LE(32, 6);  // Bits per pixel
  entry.writeUInt32LE(pngBuffer.length, 8);   // Size of image data
  entry.writeUInt32LE(22, 12); // Offset to image data (6 + 16)

  return Buffer.concat([header, entry, pngBuffer]);
}

async function main() {
  const { execSync } = require('child_process');
  let sharp;
  try {
    sharp = require('sharp');
  } catch (e) {
    execSync('npm install sharp', { cwd: path.join(__dirname, '..'), stdio: 'inherit' });
    sharp = require('sharp');
  }

  const svg = fs.readFileSync(path.join(BUILD_DIR, 'icon.svg'));

  // Generate 256x256 PNG
  const pngBuffer = await sharp(svg).resize(256, 256).png().toBuffer();

  // Create ICO
  const icoBuffer = createIco(pngBuffer);
  fs.writeFileSync(path.join(BUILD_DIR, 'icon.ico'), icoBuffer);

  console.log('✅ icon.ico created (256x256)');
}

main().catch(console.error);
