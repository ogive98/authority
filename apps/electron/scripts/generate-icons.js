#!/usr/bin/env node

/**
 * Generate desktop icons from SVG
 * Requires: sharp, png-to-ico
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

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

  // Generate ICO for Windows (256/48/32/16 via png-to-ico)
  console.log('Generating icon.ico (multi-size)...');
  const icoModule = await import('png-to-ico');
  const pngToIco = icoModule.default ?? icoModule;
  const tmpPng = path.join(os.tmpdir(), `authority-icon-${process.pid}.png`);
  await sharp(svg).resize(256, 256).png().toFile(tmpPng);
  try {
    const icoBuffer = await pngToIco(tmpPng);
    fs.writeFileSync(path.join(BUILD_DIR, 'icon.ico'), icoBuffer);
  } finally {
    fs.rmSync(tmpPng, { force: true });
  }

  // Generate ICNS for Mac (simplified - just PNG for now)
  console.log('Generating icon.icns (using PNG as placeholder)...');
  await sharp(svg).resize(512, 512).png().toFile(path.join(BUILD_DIR, 'icon.icns'));

  console.log('✅ Icons generated in:', BUILD_DIR);
}

generateIcons().catch(console.error);
