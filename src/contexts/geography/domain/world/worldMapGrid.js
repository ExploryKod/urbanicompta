/**
 * The world, drawn by hand: change a letter and the map changes.
 *
 * One line per row of hexagons, two signs per hexagon: its terrain, then the country that holds it (the `letter` of `WorldCountryCatalog.js`). Water belongs to nobody.
 * The rows that begin with a space are shifted half a hexagon to the right, as on the map: a hexagon touches the two nearest of the row above and of the row below.
 *
 * The terrains (`WorldTerrainCatalog.js`):
 *
 *   ~ sea    l lake    g grassland    f forest    h hill    m mountain    c beach    d sand    s sand with cacti
 *
 * The castle is the hexagon { q: 0, r: 0 }, where `WORLD_GRID_ORIGIN` says (columns and rows counted from 0). The edge of the grid is sea.
 */
export const WORLD_GRID_ORIGIN = Object.freeze({ column: 16, row: 12 });

export const WORLD_GRID = `
~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~
 ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ fO fO fO ~~ ~~ ~~ ~~ fP fP fP mP mP fP ~~ ~~ ~~ fS fS fS fS ~~ ~~ ~~ ~~ ~~
~~ ~~ ~~ ~~ gV gV fV fV fO fO mO mO fO fP fP fP fP mP mP mP mP fS fS fS fS fS fS fS gF gF ~~ ~~ ~~
 ~~ ~~ ~~ gV gV gV gV fO fO mO mO mO fO fC gC gC gP hP mP mP mS hS fS fS fS l~ l~ fF fF gF gF ~~ ~~
~~ ~~ hV gV gV gV hV hV fO fO mO fO fO gO gC gC gC hC hP mP mS hS hS fS fS l~ l~ fF fF gF gF ~~ ~~
 ~~ ~~ hV hV gV gV hV hO gO fO fO gO gO gO gC gC hC hC hC mP hS hS gS gS gS fS fS fF gF gF gF gF ~~
~~ ~~ gV hV hV gV gV gV ~~ ~~ gO gO gO gO gO fC hC hC hC hC hB gB gB gB gS fS fS fF gF gF gF gF ~~
 ~~ gV gV hV hV gV gV ~~ ~~ ~~ ~~ gO gO gO fO fC hC mC mC hB gB gB gB gB gB fB fF gF gF gF gF ~~ ~~
~~ gV gV hV gV gV gV ~~ ~~ ~~ ~~ ~~ gO gO ~~ fC fC mC hC gC gB gB ~~ ~~ gB gB gB gF hF gF gF ~~ ~~
 ~~ gV hV hV gV gV gV ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ fW gW gW gW gW gW ~~ ~~ ~~ ~~ gB gF gF hF gF ~~ ~~ ~~
~~ gV hV gV gV gV gV ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ fW gW gW gW gW gW ~~ ~~ ~~ ~~ ~~ gB gF gF ~~ ~~ ~~ ~~
 ~~ gV gV gV gV gV ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ gW fW gW gW gW hW ~~ ~~ ~~ ~~ ~~ ~~ gF ~~ ~~ ~~ ~~ ~~
~~ ~~ hV gV gV gV ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ gW gW gW gW gW fW hW gW ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~
 ~~ ~~ hV hV gV gV ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ hW gW fW gW gW fW hW ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~
~~ ~~ gV hV gV gV ~~ ~~ cO gO ~~ ~~ ~~ ~~ ~~ hW mW gW gW gW ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ gA gA gA ~~ ~~
 ~~ ~~ gV gV gV cV ~~ ~~ gO gO ~~ ~~ ~~ ~~ ~~ hW hW gW gW ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ fA hA hA gA gA ~~
~~ ~~ ~~ gV cV ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ hW gW gW ~~ ~~ ~~ ~~ ~~ ~~ ~~ fA fA hA mA hA gA ~~
 ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ hW gW ~~ ~~ ~~ cM gM gM ~~ ~~ gA gA gA hA gA ~~
~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ cM gM hM hM gM ~~ ~~ gA gA gA ~~ ~~
 ~~ ~~ ~~ cD cD ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ cM gM gM ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~
~~ ~~ cD dD sD cD cD cD ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~
 ~~ ~~ dD dD dD dD dD dD dD cD ~~ ~~ ~~ cD cD cD cD ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ cU cU cU cU ~~ ~~ ~~
~~ ~~ dD mD mD dD sD dD dD dD dD cD cD dD gD sD dD cD cD cD ~~ ~~ ~~ cU cU cU dU dU dU dU dU ~~ ~~
 ~~ ~~ ~~ dD mD mD dD dD sD dD dD dD dD dD dD dD sD dD dD dD cD cD cU cU dU sU dU mU mU dU dU ~~ ~~
~~ ~~ ~~ ~~ dD dD dD dD dD dD dD dD sD dD l~ l~ dD dD dD sD dD dD sU dU dU dU mU mU dU dU ~~ ~~ ~~
 ~~ ~~ ~~ ~~ ~~ ~~ dD dD dD sD dD dD ~~ ~~ dD dD dD dD dD dD ~~ dD dU dU dU dU sU dU dU ~~ ~~ ~~ ~~
~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~ ~~
`;

/**
 * The rivers, from the spring to the water they reach: hexagons that touch each other, the last one water (the first too, for a river that leaves a lake). None crosses a hamlet or a city.
 * @type {ReadonlyArray<ReadonlyArray<readonly [number, number]>>} [q, r]
 */
export const WORLD_RIVER_COURSES = Object.freeze([
  // From the mountains of Piceta, past the castle, to the eastern sea
  [[3, -4], [3, -3], [3, -2], [3, -1], [3, 0], [3, 1], [3, 2]],
  // From the heights of Olivea to its gulf
  [[-1, -8], [-2, -8], [-3, -7], [-4, -6]],
  // Out of the lake of Silvania
  [[12, -8], [11, -7], [10, -6], [10, -5], [9, -4]],
  // Through the western hills
  [[-9, -7], [-10, -7], [-11, -7]],
  // The river of Ateli
  [[11, 4], [12, 4], [13, 4], [14, 4]],
  // Out of the oasis of the south
  [[-7, 12], [-6, 12], [-5, 11], [-4, 10], [-3, 9]],
  // Through the sands of the south-east
  [[5, 12], [6, 12], [7, 12], [8, 12]],
]);
