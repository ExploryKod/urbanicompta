import { describe, expect, test, jest, beforeEach } from '@jest/globals';

const tellPlayer = jest.fn();
jest.unstable_mockModule('../../../src/presentation/dom/alerts/playerMessages.js', () => ({ tellPlayer }));

const { showPlacementNeedsNotification } = await import('../../../src/presentation/dom/shell/BuildingNotifications.js');

// What a building needs, said when it is picked, is noise for a building the catalog did not ask to
// raise it for — `placementNotice` is the opt-in, off by default.
describe('what a building needs is only said for a building type that declares placementNotice', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('an industry that declares placementNotice says its needs', () => {
    showPlacementNeedsNotification('Factory-Furniture');
    expect(tellPlayer).toHaveBeenCalledTimes(1);
  });

  test('a house has needs too (its own business), but stays silent: it never declared placementNotice', () => {
    showPlacementNeedsNotification('House-Blue');
    expect(tellPlayer).not.toHaveBeenCalled();
  });
});
