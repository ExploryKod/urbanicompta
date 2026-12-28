import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createLog, createNotes, pageLine } from '../../desktop/playLog.mjs';
import { logText } from '../../src/shared/diagnostics/logText.js';

describe('the log of the desktop application', () => {
  let folder;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'urbanicompta-log-'));
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    jest.restoreAllMocks();
    rmSync(folder, { recursive: true, force: true });
  });

  it('counts a repeated line instead of writing it again, and writes an event each time', () => {
    const { file, log, end } = createLog(folder, 'urbanicompta 1.2.3', () => new Date(2026, 11, 28, 14, 5, 33));
    for (let i = 0; i < 85; i += 1) log('tick skipped', { date: `day ${i}` });
    log('[play] game saved', { date: 'day 85', everyTime: true });
    log('[play] game saved', { date: 'day 86', everyTime: true });
    end();

    const lines = readFileSync(file, 'utf8').trim().split('\n').map((line) => line.replace('2026-12-28 14:05:33 ', ''));
    expect(lines).toEqual([
      'urbanicompta 1.2.3',
      '{day 0} tick skipped',
      '{day 9} (×10) tick skipped',
      '{day 85} [play] game saved',
      '{day 86} [play] game saved',
      '(×85 in all, the last at 2026-12-28 14:05:33 {day 84}) tick skipped',
    ]);
  });

  it('keeps the last 10 launches, and leaves the notes alone', () => {
    const notes = createNotes(join(folder, 'notes'), '1.2.3');
    notes.hold(new Uint8Array([1]));
    notes.write({ text: 'Le puits est vide', date: 'day 3', screen: '/game/1' });
    for (let second = 0; second < 12; second += 1) createLog(folder, 'launch', () => new Date(2026, 0, 1, 0, 0, second));

    const logs = readdirSync(folder).filter((name) => name.endsWith('.log')).sort();
    expect(logs).toHaveLength(10);
    expect(logs[0]).toBe('2026-01-01_00-00-02.log');
    expect(readFileSync(join(folder, 'notes/notes.md'), 'utf8')).toContain('Le puits est vide');
  });

  it('refuses a note without its picture', () => {
    const notes = createNotes(join(folder, 'notes'), '1.2.3');
    expect(() => notes.write({ text: 'a', date: 'b', screen: 'c' })).toThrow('no picture');
    expect(existsSync(join(folder, 'notes'))).toBe(false);
  });

  it('reads the game date a page puts in front of its lines', () => {
    const from = { sourceId: 'app://urbanicompta/assets/game.js', lineNumber: 7 };
    expect(pageLine({ level: 'error', message: '{day 201} [GameLoop] failed\n  at x', ...from })).toEqual({ text: '[page] error: [GameLoop] failed\n  at x', date: 'day 201', everyTime: false });
    expect(pageLine({ level: 'info', message: '{day 201} [play] saved', ...from })).toEqual({ text: '[play] saved', date: 'day 201', everyTime: true });
    expect(pageLine({ level: 'warning', message: 'blocked', ...from }).text).toBe('[page] warning: blocked (app://urbanicompta/assets/game.js:7)');
    expect(pageLine({ level: 'info', message: 'chatter', ...from })).toBeNull();
  });

  it('writes the cause of an error, never "[object Object]"', () => {
    // As Dexie makes its errors: no stack of their own.
    const closed = Object.assign(Object.create(Error.prototype), { name: 'DatabaseClosedError', message: 'Database has been closed' });
    expect(logText(closed)).toBe('DatabaseClosedError: Database has been closed');
    const text = logText(new Error('the day failed', { cause: closed }));
    expect(text).toContain('the day failed');
    expect(text).toContain('caused by DatabaseClosedError: Database has been closed');
    expect(logText({ error: closed })).toContain('Database has been closed');
  });
});
