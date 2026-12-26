// Zero-dependency lint: syntax-check every shipped JavaScript file and
// parse the JSON manifests. Anything heavier belongs in a real
// toolchain; this is deliberately small so CI needs nothing beyond Node.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const targets = ['site/app.js', 'build.mjs'];
for (const entry of readdirSync('functions')) {
  if (entry.endsWith('.mjs')) targets.push(join('functions', entry));
}
for (const entry of readdirSync('scripts')) {
  if (entry.endsWith('.mjs')) targets.push(join('scripts', entry));
}

let failed = 0;
for (const target of targets) {
  try {
    execFileSync(process.execPath, ['--check', target], { stdio: ['ignore', 'pipe', 'pipe'] });
    console.log(`ok    ${target}`);
  } catch (error) {
    failed = 1;
    console.error(`FAIL  ${target}\n${error.stderr?.toString() ?? error.message}`);
  }
}

for (const jsonFile of ['molnos.json', 'package.json']) {
  try {
    JSON.parse(readFileSync(jsonFile, 'utf8'));
    console.log(`ok    ${jsonFile}`);
  } catch (error) {
    failed = 1;
    console.error(`FAIL  ${jsonFile}: ${error.message}`);
  }
}

if (failed) process.exit(1);
console.log('\nlint ok — syntax and JSON all clean');
