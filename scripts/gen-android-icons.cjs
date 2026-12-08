const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const resDir = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'res');

// Legacy rounded-square Android icon (full-bleed gradient + crisp white aptPOS mark)
const fullIconSvg = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192">
    <defs>
      <linearGradient id="b" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#00B4FF"/>
        <stop offset="50%" stop-color="#007BFF"/>
        <stop offset="100%" stop-color="#0A4BD9"/>
      </linearGradient>
      <filter id="s" x="-15%" y="-15%" width="130%" height="135%">
        <feDropShadow dx="0" dy="3" stdDeviation="3.5" flood-color="#06287A" flood-opacity="0.32"/>
      </filter>
    </defs>
    <rect x="8" y="8" width="176" height="176" rx="42" fill="url(#b)"/>
    <g transform="translate(36, 36) scale(0.88)" filter="url(#s)">
      <path d="M37 56h62l8 54H29l8-54Zm18-2c0-15 9-25 23-25s23 10 23 25" fill="none" stroke="#fff" stroke-width="9.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M51 79c11 14 23 14 34 0" fill="none" stroke="#fff" stroke-width="8.5" stroke-linecap="round"/>
    </g>
  </svg>`
);

// Legacy circular Android icon
const roundIconSvg = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192">
    <defs>
      <linearGradient id="b" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#00B4FF"/>
        <stop offset="50%" stop-color="#007BFF"/>
        <stop offset="100%" stop-color="#0A4BD9"/>
      </linearGradient>
      <filter id="s" x="-15%" y="-15%" width="130%" height="135%">
        <feDropShadow dx="0" dy="3" stdDeviation="3.5" flood-color="#06287A" flood-opacity="0.32"/>
      </filter>
    </defs>
    <circle cx="96" cy="96" r="88" fill="url(#b)"/>
    <g transform="translate(36, 36) scale(0.88)" filter="url(#s)">
      <path d="M37 56h62l8 54H29l8-54Zm18-2c0-15 9-25 23-25s23 10 23 25" fill="none" stroke="#fff" stroke-width="9.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M51 79c11 14 23 14 34 0" fill="none" stroke="#fff" stroke-width="8.5" stroke-linecap="round"/>
    </g>
  </svg>`
);

// Official Android Adaptive Icon Foreground (108dp canvas, TRANSPARENT background, glyph centered inside 66dp safe zone)
const fgIconSvg = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 108 108">
    <defs>
      <filter id="s" x="-20%" y="-20%" width="140%" height="145%">
        <feDropShadow dx="0" dy="2" stdDeviation="2.2" flood-color="#052169" flood-opacity="0.35"/>
      </filter>
    </defs>
    <g transform="translate(27, 27) scale(0.397)" filter="url(#s)">
      <path d="M37 56h62l8 54H29l8-54Zm18-2c0-15 9-25 23-25s23 10 23 25" fill="none" stroke="#fff" stroke-width="9.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M51 79c11 14 23 14 34 0" fill="none" stroke="#fff" stroke-width="8.5" stroke-linecap="round"/>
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

  console.log('Generated exact Android Adaptive Launcher Icons!');
})();
