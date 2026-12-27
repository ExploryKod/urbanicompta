import { afterEach, describe, expect, it } from '@jest/globals';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLocalGame } from '../../desktop/localGame.mjs';

/** A program that speaks as the Rust one does, in pieces of a few bytes, and dies when it is told to. */
const PROGRAM = `#!${process.execPath}
let held = Buffer.alloc(0);
process.stdin.on('data', (chunk) => {
  held = Buffer.concat([held, chunk]);
  for (;;) {
    const end = held.indexOf(10);
    if (end < 0) return;
    const { path, length } = JSON.parse(held.subarray(0, end).toString());
    if (held.length < end + 1 + length) return;
    const body = held.subarray(end + 1, end + 1 + length).toString();
    held = held.subarray(end + 1 + length);
    if (path[0] === 'die') process.exit(3);
    const reply = Buffer.from(path[0] === 'nothing' ? '' : path[0] + ':' + body);
    const bytes = Buffer.concat([Buffer.from(JSON.stringify({ status: 200, length: reply.length }) + '\\n'), reply]);
    for (let at = 0; at < bytes.length; at += 5) process.stdout.write(bytes.subarray(at, at + 5));
  }
});
`;

describe('the program beside the desktop window', () => {
  const folder = mkdtempSync(join(tmpdir(), 'urbanicompta-local-'));
  let game;
  afterEach(() => {
    game.stop();
    rmSync(folder, { recursive: true, force: true });
  });

  it('gives each request its own answer, and starts again after it died', async () => {
    const program = join(folder, 'program.cjs');
    writeFileSync(program, PROGRAM);
    chmodSync(program, 0o755);
    const said = [];
    game = createLocalGame({ program, catalogs: 'c', database: 'd', log: (text) => said.push(text) });
    const ask = async (path, text = '') => (await game.ask('POST', [path], Buffer.from(text))).body.toString();

    expect(await Promise.all([ask('a', 'Été à la forêt'), ask('nothing'), ask('b', 'x'.repeat(2000)), ask('c')])).toEqual(['a:Été à la forêt', '', `b:${'x'.repeat(2000)}`, 'c:']);

    const lost = await Promise.allSettled([ask('die'), ask('after')]);
    expect(lost.map(({ status }) => status)).toEqual(['rejected', 'rejected']);
    expect(said.at(-1)).toContain('the program ended (3)');
    expect(await ask('again', '!')).toBe('again:!');
  });
});
