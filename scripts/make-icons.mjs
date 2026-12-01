// Renders the app icon SVG to the PNG sizes the PWA manifest needs.
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const svg = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
<rect width="512" height="512" ${pad ? '' : 'rx="112"'} fill="#15171a"/>
<g transform="translate(256 256) scale(${pad ? 0.72 : 0.92}) translate(-256 -256)">
<path d="M222 104 140 408h56l82-304z" fill="#c8f560"/>
<path d="M330 104 248 408h56l82-304z" fill="#5ec8e5"/>
</g></svg>`;

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [name, size, pad] of [['pwa-192.png', 192, false], ['pwa-512.png', 512, false], ['pwa-maskable-512.png', 512, true], ['apple-touch-icon.png', 180, true]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:#15171a}</style><img src="data:image/svg+xml;base64,${Buffer.from(svg(pad)).toString('base64')}" width="${size}" height="${size}">`);
  writeFileSync(`public/${name}`, await page.screenshot({ omitBackground: false }));
}
await browser.close();
console.log('icons written');
