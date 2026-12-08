const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const resDir = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'res');

const fullIconSvg = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 136 136">
    <defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#00B4FF"/><stop offset="1" stop-color="#0A4BD9"/></linearGradient></defs>
    <rect width="136" height="136" rx="28" fill="url(#b)"/>
    <path d="M37 56h62l8 54H29l8-54Zm18-2c0-15 9-25 23-25s23 10 23 25" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M51 79c11 14 23 14 34 0" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round"/>
  </svg>`
);

const roundIconSvg = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 136 136">
    <defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#00B4FF"/><stop offset="1" stop-color="#0A4BD9"/></linearGradient></defs>
    <circle cx="68" cy="68" r="68" fill="url(#b)"/>
    <path d="M37 56h62l8 54H29l8-54Zm18-2c0-15 9-25 23-25s23 10 23 25" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M51 79c11 14 23 14 34 0" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round"/>
  </svg>`
);

// Adaptive icon foreground: full-bleed blue gradient with white bag centered inside the 66% safe zone
const fgIconSvg = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
    <defs><linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#00B4FF"/><stop offset="1" stop-color="#0A4BD9"/></linearGradient></defs>
    <rect width="200" height="200" fill="url(#b)"/>
    <g transform="translate(32, 32)">
      <path d="M37 56h62l8 54H29l8-54Zm18-2c0-15 9-25 23-25s23 10 23 25" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M51 79c11 14 23 14 34 0" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round"/>
    </g>
  </svg>`
);

const densities = [
  { name: 'mdpi', legacy: 48, fg: 108 },
  { name: 'hdpi', legacy: 72, fg: 162 },
  { name: 'xhdpi', legacy: 96, fg: 216 },
  { name: 'xxhdpi', legacy: 144, fg: 324 },
  { name: 'xxxhdpi', legacy: 192, fg: 432 },
];

(async () => {
  for (const d of densities) {
    const dir = path.join(resDir, `mipmap-${d.name}`);
    await sharp(fullIconSvg).resize(d.legacy, d.legacy).png().toFile(path.join(dir, 'ic_launcher.png'));
    await sharp(roundIconSvg).resize(d.legacy, d.legacy).png().toFile(path.join(dir, 'ic_launcher_round.png'));
    await sharp(fgIconSvg).resize(d.fg, d.fg).png().toFile(path.join(dir, 'ic_launcher_foreground.png'));
  }

  const splashDirs = fs.readdirSync(resDir).filter((name) => name.startsWith('drawable'));
  for (const dirName of splashDirs) {
    const splashPath = path.join(resDir, dirName, 'splash.png');
    if (!fs.existsSync(splashPath)) continue;
    const meta = await sharp(splashPath).metadata();
    const w = meta.width || 480;
    const h = meta.height || 800;
    const iconSize = Math.round(Math.min(w, h) * 0.28);
    const iconBuf = await sharp(fullIconSvg).resize(iconSize, iconSize).png().toBuffer();
    await sharp({
      create: { width: w, height: h, channels: 4, background: { r: 15, g: 23, b: 42, alpha: 1 } },
    })
      .composite([{ input: iconBuf, gravity: 'center' }])
      .png()
      .toFile(splashPath);
  }

  console.log('Generated all aptPOS Android launcher icons and splash screens!');
})();
