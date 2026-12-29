import { describe, expect, test } from '@jest/globals';
import { AlertBoard, EVENT_SECONDS } from '../../../../src/presentation/dom/alerts/AlertBoard.js';

const problem = (id, count, tone = 'warning') => ({ id, title: id, icon: '🔧', tone, count, lines: [{ text: id }] });
const event = (id, text, tone = 'info') => ({ id, title: id, icon: '🔔', tone, line: { text } });

describe('The circles of alert', () => {
  test('a problem stays until it is solved, whatever the time', () => {
    const board = new AlertBoard();
    board.setProblems([problem('no-road', 1)]);
    board.elapse(EVENT_SECONDS * 10);
    board.dismiss('no-road');
    expect(board.list().map(({ id, remaining }) => [id, remaining])).toEqual([['no-road', null]]);
    board.setProblems([]);
    expect(board.list()).toEqual([]);
  });

  test('an event goes after its time, which starts again when another of its kind comes and stops while it is read', () => {
    const board = new AlertBoard();
    board.addEvent(event('arrival', 'six'));
    board.elapse(EVENT_SECONDS - 1);
    board.addEvent(event('arrival', 'twelve'));
    board.elapse(EVENT_SECONDS - 1);
    expect(board.list()[0]).toMatchObject({ count: 2, lines: [{ text: 'twelve' }, { text: 'six' }] });
    board.elapse(EVENT_SECONDS, 'arrival');
    expect(board.list()).toHaveLength(1);
    board.elapse(1);
    expect(board.list()).toEqual([]);
  });

  test('a circle asks to be seen once: when it comes and when it holds more, not when a problem comes and goes from day to day', () => {
    const board = new AlertBoard();
    board.setProblems([problem('stock', 2)]);
    expect([...board.takeUnseen()]).toEqual(['stock']);
    board.setProblems([problem('stock', 2)]);
    board.setProblems([]);
    board.setProblems([problem('stock', 2)]);
    expect([...board.takeUnseen()]).toEqual([]);
    board.setProblems([problem('stock', 3)]);
    expect([...board.takeUnseen()]).toEqual(['stock']);
    board.setProblems([]);
    board.elapse(EVENT_SECONDS);
    board.setProblems([problem('stock', 1)]);
    expect([...board.takeUnseen()]).toEqual(['stock']);
  });

  test('the most serious comes first', () => {
    const board = new AlertBoard();
    board.addEvent(event('arrival', 'six', 'good'));
    board.addEvent(event('collapse', 'the mill', 'urgent'));
    board.setProblems([problem('stock', 1)]);
    expect(board.list().map(({ id }) => id)).toEqual(['collapse', 'stock', 'arrival']);
  });
});
