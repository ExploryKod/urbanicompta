import { describe, expect, test } from '@jest/globals';
import { AlertBoard, EVENT_SECONDS } from '../../../../src/presentation/dom/alerts/AlertBoard.js';

const problem = (id, count, tone = 'warning', pressing = false) => ({ id, title: id, icon: '🔧', tone, pressing, count, lines: [{ text: id }] });
const event = (id, text, tone = 'info', more = {}) => ({ id, title: id, icon: '🔔', tone, pressing: false, seconds: EVENT_SECONDS, line: { text }, ...more });

describe('The circles of alert', () => {
  test('a problem stays until it is solved, whatever the time', () => {
    const board = new AlertBoard();
    board.setProblems([problem('no-road', 1)]);
    board.elapse(EVENT_SECONDS * 10);
    board.read('no-road');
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
    board.elapse(EVENT_SECONDS, ['arrival']);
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

  test('the queue: the pressing first, then the latest; what has been read leaves its place, and a problem that is not solved comes back behind the others', () => {
    const board = new AlertBoard();
    const queue = () => board.list().map(({ id }) => id);
    board.setProblems([problem('stock', 1), problem('debts', 1, 'urgent', true)]);
    board.addEvent(event('arrival', 'six', 'good'));
    board.addEvent(event('booking', 'a house', 'good'));
    expect(queue()).toEqual(['debts', 'booking', 'arrival', 'stock']);
    board.read('debts');
    board.read('booking');
    expect(queue()).toEqual(['arrival', 'stock', 'debts']);
    board.setProblems([problem('stock', 1), problem('debts', 2, 'urgent', true)]);
    expect(queue()).toEqual(['debts', 'arrival', 'stock']);
  });

  test('the time of what waits for its turn does not go by', () => {
    const board = new AlertBoard();
    board.addEvent(event('arrival', 'six'));
    board.addEvent(event('booking', 'a house'));
    board.elapse(EVENT_SECONDS, ['arrival']);
    expect(board.list()).toMatchObject([{ id: 'arrival', remaining: 1 }]);
  });

  test('what must be read stays until it is, and the same words said twice are one line', () => {
    const board = new AlertBoard();
    const failure = event('error', 'the save failed', 'urgent', { pressing: true, seconds: null });
    board.addEvent(failure);
    board.addEvent(failure);
    board.elapse(EVENT_SECONDS * 10);
    expect(board.list()).toMatchObject([{ count: 1, remaining: null, unread: true }]);
    board.read('error');
    expect(board.list()).toEqual([]);
  });

  test('of what comes together, the most serious comes first', () => {
    const board = new AlertBoard();
    board.setProblems([problem('stock', 1), problem('collapse', 1, 'urgent')]);
    expect(board.list().map(({ id }) => id)).toEqual(['collapse', 'stock']);
  });
});
