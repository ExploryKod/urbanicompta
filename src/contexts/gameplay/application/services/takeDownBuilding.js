/**
 * Takes a building off the map with the people who die in it: demolished as the player would (BulldozeBuildingAtTile: a company's books are closed first), which frees the place. They die only once it is down: a refused
 * demolition kills nobody, and throws.
 * @param {{ getGameCity: () => object | null, bulldozeBuildingAtTile: (params: object) => Promise<{ refused?: string }>, killCitizens: (citizens: Array<{ id: string }>, turn: number) => Promise<void>, recordAccidentDeaths: (count: number) => void }} deps
 * @param {{ row: { x: number, y: number }, instanceId: string, dead: Array<{ id: string }>, turn: number }} loss
 */
export async function takeDownBuilding({ getGameCity, bulldozeBuildingAtTile, killCitizens, recordAccidentDeaths }, { row, instanceId, dead, turn }) {
  const city = getGameCity();
  if (!city) throw new Error('there is no city on screen to take the building off');
  const outcome = await bulldozeBuildingAtTile({ city, x: row.x, y: row.y, meshInstanceId: instanceId });
  if (outcome.refused) throw new Error(`the demolition was refused (${outcome.refused})`);
  await killCitizens(dead, turn);
  recordAccidentDeaths(dead.length);
}
