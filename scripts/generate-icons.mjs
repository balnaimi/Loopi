import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const svgPath = path.join(root, 'build', 'icon.svg');
const svg = await readFile(svgPath);
await sharp(svg, { density: 300 }).resize(512, 512).png().toFile(path.join(root, 'build', 'icon.png'));
console.log('Wrote build/icon.png (512x512).');
