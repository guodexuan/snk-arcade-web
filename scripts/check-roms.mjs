#!/usr/bin/env node
import { existsSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const targetDir = resolve(process.argv[2] || './roms');
const gamesPath = resolve(new URL('../public/games.json', import.meta.url).pathname);
const games = JSON.parse(readFileSync(gamesPath, 'utf8'));

console.log(`检查目录: ${targetDir}`);
console.log(`预设机台数: ${games.length}\n`);

const requiredBios = [...new Set(games.map((g) => g.bios).filter(Boolean))];
let missingCount = 0;

console.log('=== 基板 BIOS ===');
for (const bios of requiredBios) {
  const fullPath = resolve(targetDir, bios);
  if (existsSync(fullPath)) {
    const kb = (statSync(fullPath).size / 1024).toFixed(1);
    console.log(`  [OK]   ${bios} (${kb} KB)`);
  } else {
    missingCount += 1;
    console.log(`  [MISS] ${bios}`);
  }
}

console.log('\n=== 街机 ROM ===');
for (const game of games) {
  const fullPath = resolve(targetDir, game.rom);
  if (existsSync(fullPath)) {
    const mb = (statSync(fullPath).size / (1024 * 1024)).toFixed(2);
    console.log(`  [OK]   ${game.rom.padEnd(16)} ${game.title} (${mb} MB)`);
  } else {
    missingCount += 1;
    console.log(`  [MISS] ${game.rom.padEnd(16)} ${game.title}`);
  }
}

console.log(`\n检查完成：缺失 ${missingCount} 个文件。`);
if (missingCount > 0) {
  process.exitCode = 1;
}
