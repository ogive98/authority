#!/usr/bin/env node

/**
 * Generate desktop icons from SVG
 * Requires: sharp, png-to-ico
 */

const fs = require('fs');
const path = require('path');
const ico = require('png-to-ico');

const BUILD_DIR = path.join(__dirname, '..', 'build');
const SVG_PATH = path.join(BUILD_DIR, 'icon.svg');

async function generateIcons() {
  let sharp;
  try {
    sharp = require('sharp');
  } catch (e) {
    console.log('Installing sharp...');
    const { execSync } = require('child_process');
    execSync('npm install sharp', { cwd: path.join(__dirname, '..'), stdio: 'inherit' });
    sharp = require('sharp');
  }

  const svg = fs.readFileSync(SVG_PATH);

  // Generate PNG for Linux
  console.log('Generating icon.png (512x512)...');
  await sharp(svg)
    .resize(512, 512)
    .png()
    .toFile(path.join(BUILD_DIR, 'icon.png'));

  // Generate ICO for Windows (multi-size)
  console.log('Generating icon.ico (multi-size)...');
  const sizes = [16, 32, 48, 64, 128, 256];
  const pngBuffers = [];
  for (const size of sizes) {
    const buffer = await sharp(svg).resize(size, size).png().toBuffer();
    pngBuffers.push(buffer);
  }
  const icoBuffer = await ico.imagesToIco(pngBuffers);
  fs.writeFileSync(path.join(BUILD_DIR, 'icon.ico'), icoBuffer);

  // Generate ICNS for Mac (simplified - just PNG for now)
  console.log('Generating icon.icns (using PNG as placeholder)...');
  await sharp(svg).resize(512, 512).png().toFile(path.join(BUILD_DIR, 'icon.icns'));

  console.log('✅ Icons generated in:', BUILD_DIR);
}

generateIcons().catch(console.error);
