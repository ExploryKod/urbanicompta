/**
 * The kinds of hexagon of the world map, and what the player reads of each.
 *
 * - `sign`: its letter in the grid (`world/worldMapGrid.js`);
 * - `nature`: the goods such a land gives by itself;
 * - `worked`: the goods a country can take out of it. They are shown only where the country's city does sell them (TradeCatalog `offers`): coal is found in the hills of a city that sells coal.
 *
 * - `seeds`: the nature a hamlet is born with where it holds such a land, as the share of its tiles each kind of piece stands on (`SEEDED_KINDS`, naturePropCatalog.js). A hamlet's nature is the mean of its
 *   hexagons (`HamletLandPolicy.js`). A terrain that says none cannot be held by a hamlet.
 *
 * No hexagon holds a stock: what a hamlet has to take is the trees and the rocks of its own map, once born.
 * The figures: the land of the castle (five grasslands, two forests) gives a tree on 5 % of the tiles, a rock on 3 % and a bush on 3 %; the others are first values, to tune by playing. The hills and the
 * mountains keep enough trees and bushes to feed their founders.
 */
const terrain = (sign, name, description, nature = [], worked = [], seeds = null) => Object.freeze({ sign, name, description, nature: Object.freeze(nature), worked: Object.freeze(worked), seeds: seeds && Object.freeze(seeds) });

export const WORLD_TERRAINS = Object.freeze({
  sea: terrain('~', 'Mer', 'Les bateaux la traversent pour relier les ports.', ['fish']),
  lake: terrain('l', 'Lac', 'Une réserve d’eau douce au milieu des terres.', ['fish']),
  grassland: terrain('g', 'Prairie', 'Une terre ouverte et facile à cultiver.', ['wildGreens', 'fruit'], ['wheat', 'carrot', 'cabbage'],
    { tree: 0.015, fruitTree: 0.025, bush: 0.022, stone: 0.018, ironRock: 0.006, goldRock: 0.006 }),
  forest: terrain('f', 'Forêt', 'Des arbres serrés, du bois et du gibier.', ['wood', 'game', 'berries', 'honey'], ['wood', 'exoticWood'],
    { tree: 0.071, fruitTree: 0.004, bush: 0.05, stone: 0.018, ironRock: 0.006, goldRock: 0.006 }),
  hill: terrain('h', 'Collines', 'Un sol en pente, riche en pierre et en fer.', ['rock', 'iron'], ['coal'],
    { tree: 0.035, fruitTree: 0.01, bush: 0.035, stone: 0.05, ironRock: 0.02, goldRock: 0.008 }),
  mountain: terrain('m', 'Montagne', 'Un relief dur à franchir, qui cache des minerais.', ['rock', 'iron', 'gold'], ['coal', 'uranium'],
    { tree: 0.035, fruitTree: 0.005, bush: 0.035, stone: 0.04, ironRock: 0.03, goldRock: 0.025 }),
  coast: terrain('c', 'Plage', 'Une côte de sable, où l’on pêche et où l’on accoste.', ['fish'], ['petrol']),
  sand: terrain('d', 'Désert', 'Du sable à perte de vue, presque sans eau.', [], ['petrol']),
  cacti: terrain('s', 'Désert à cactus', 'Un peu de vie dans le sable.', ['pricklyPear'], ['petrol']),
});
