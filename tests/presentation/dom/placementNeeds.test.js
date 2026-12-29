import { describe, test, expect } from '@jest/globals';
import { describePlacementNeeds, describeActivitySupplyGap } from '../../../src/presentation/dom/shell/BuildingNotifications.js';

// What the player is told when picking a building to place, read from that building's own catalog entry.
describe('describePlacementNeeds', () => {
  test('a raw-material producer names the natural resource it draws on', () => {
    const message = describePlacementNeeds('Lumberjack');
    expect(message).toContain('Boisilleur requiert : ');
    expect(message).toMatch(/Sapin.*à moins de 6 cases/);
  });

  test('a workshop names where its supplies come from', () => {
    // Both also buy from who makes them.
    expect(describePlacementNeeds('Factory-Furniture')).toMatch(/requiert : Scierie ou Entrepôt à moins de 12 cases pour planches/);
    expect(describePlacementNeeds('Sawmill')).toMatch(/requiert : Bûcheron ou Entrepôt à moins de 12 cases pour bois brut/);
  });

  test('a building that depends on nothing says nothing', () => {
    expect(describePlacementNeeds('WaterTank')).toBeNull();
  });

  test('a house running its own business names what it buys for it, same as a workshop', () => {
    const message = describePlacementNeeds('House-Blue');
    expect(message).toContain('Commerçants requiert : ');
    expect(message).toMatch(/Entrepôt.*pour bois/);
    expect(message).toMatch(/Entrepôt.*pour pot décoré/);
    expect(message).toMatch(/Entrepôt.*pour livre/);
  });
});

describe('describeActivitySupplyGap', () => {
  test('names the hub to build when none is reachable', () => {
    expect(describeActivitySupplyGap({ inputCategory: 'pot', role: 'hub', fromMaker: false, status: 'no-hub' })).toBe(
      'Entrepôt nécessaire pour pot'
    );
    expect(describeActivitySupplyGap({ inputCategory: 'plank', role: 'hub', fromMaker: true, status: 'no-hub' })).toMatch(/^Scierie ou Entrepôt nécessaire/);
  });

  test('names the industry to build when the hub is reachable but nothing supplies it', () => {
    expect(describeActivitySupplyGap({ inputCategory: 'pot', role: 'hub', fromMaker: false, status: 'no-supplier' })).toBe(
      'Atelier de pots nécessaire pour pot'
    );
  });
});
