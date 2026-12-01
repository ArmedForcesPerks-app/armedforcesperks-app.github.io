// The Near me map check's pictures as text in the job log, and back. GitHub keeps the pictures
// under the run's Artifacts too, but some tools can only read a run's log, not its downloads.
// Same format as the app repo's scripts/large-screen-check.py, so either one can read the other's.
//
//   node tools/near-map-check/pictures.mjs print <folder>             prints every picture in it
//   node tools/near-map-check/pictures.mjs read <saved log> <folder>  writes them back out as PNGs

import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const NAME = /^[a-z0-9-]+\.png$/;
const [mode, from, to] = process.argv.slice(2);

if (mode === 'print' && from) {
  const names = await readdir(from).catch(() => []);
  if (!names.length) console.log(`No pictures in ${from}.`);
  for (const name of names.filter((n) => NAME.test(n)).sort()) {
    const text = (await readFile(join(from, name))).toString('base64');
    const lines = [`===== screenshot ${name} begin =====`];
    for (let i = 0; i < text.length; i += 1000) lines.push(text.slice(i, i + 1000));
    lines.push('===== screenshot end =====');
    process.stdout.write(`${lines.join('\n')}\n`);
  }
} else if (mode === 'read' && from && to) {
  let text = await readFile(from, 'utf8');
  try {
    text = JSON.parse(text).logs_content ?? text; // a log saved from GitHub's API as JSON
  } catch {
    // a plain log
  }
  await mkdir(to, { recursive: true });
  let name = null;
  let parts = [];
  for (const raw of text.split(/\r?\n/)) {
    // trim() first: GitHub's saved logs start some lines with an invisible byte-order mark.
    const line = raw.trim().replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z /, '');
    const begin = line.match(/^===== screenshot ([a-z0-9-]+\.png) begin =====$/);
    if (begin) {
      [name, parts] = [begin[1], []];
    } else if (line === '===== screenshot end =====' && name) {
      // Only plain names like phone-light-1-first-visit.png, so nothing can land outside the folder.
      await writeFile(join(to, name), Buffer.from(parts.join(''), 'base64'));
      console.log(join(to, name));
      name = null;
    } else if (name) {
      parts.push(line);
    }
  }
} else {
  console.error('Usage: pictures.mjs print <folder>  |  pictures.mjs read <saved log> <folder>');
  process.exitCode = 2;
}
