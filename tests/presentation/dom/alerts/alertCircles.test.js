/**
 * @jest-environment jsdom
 */
import { expect, test } from '@jest/globals';
import { createAlertCircles } from '../../../../src/presentation/dom/alerts/AlertCircles.js';

test('a few circles are on show; once one has been read, the next of the queue takes its place, until the last', () => {
  // jsdom has no such function: a wide screen.
  window.matchMedia = () => ({ matches: false });
  document.body.innerHTML = '<div id="alert-circles" hidden></div>';
  const circles = createAlertCircles(document.getElementById('alert-circles'), { isPaused: () => false, goToBuilding: () => {}, stands: () => false });
  for (let at = 1; at <= 8; at += 1) {
    circles.addEvent({ id: `event-${at}`, title: `n°${at}`, icon: '🔔', tone: 'info', pressing: false, seconds: 60, line: { text: `n°${at}` } });
  }
  const shown = () => [...document.querySelectorAll('.alert-circle')].map(({ title }) => title);
  const waiting = () => document.querySelector('.alert-circles__waiting')?.textContent ?? null;
  const readFirst = () => {
    document.querySelector('.alert-circle').click();
    document.querySelector('.alert-card__close').click();
  };

  expect(shown()).toEqual(['n°8', 'n°7', 'n°6', 'n°5', 'n°4', 'n°3']);
  expect(waiting()).toBe('+2');
  readFirst();
  expect(shown()).toEqual(['n°7', 'n°6', 'n°5', 'n°4', 'n°3', 'n°2']);
  for (let left = 7; left > 0; left -= 1) readFirst();
  expect([shown(), waiting()]).toEqual([[], null]);
  circles.destroy();
});
