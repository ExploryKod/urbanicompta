# Les stocks en carrés : matières, produits et sources

Codé le 2026-12-31, pas encore joué ni réglé. Mêmes règles dans le navigateur et sur le serveur.

## Les règles

### Une industrie garde ses matières et ses produits

- **Matières** : un atelier, un élevage ou une centrale achète d'avance ce que sa recette use en **3 mois** (`MATERIAL_RESERVE_MONTHS`). La quantité d'une recette est achetée même sans argent (à crédit, comme avant) ;
  la réserve au-delà, seulement avec ce que l'entreprise peut dépenser. Une matière ne se gâte pas dans l'atelier.
- **Produits** : un atelier garde **6 mois** de sa production (`OUTPUT_ROOM_MONTHS`). Au-delà, il **s'arrête** jusqu'à une vente. Un champ n'a pas de plafond : une récolte entière y a toujours sa place.
- **Les comptes** : une matière achetée est une charge 601 (`material_purchase`). Ce qui reste en fin de mois est un actif, compte 31 contre 6031 (`od_stock_up_material`, `od_stock_down_material`), à part des
  marchandises et des produits finis. Une liquidation vend les deux.
- **Les commerces d'une maison** achètent toujours au moment de l'usage : ils n'ont pas de réserve.

### La fiche dit où en est la production

Le **Résumé** d'un lieu de travail montre sa recette (ce qu'il prend → ce qu'il donne), son avancée et le prochain jour où il donne, ou ce qui l'arrête : la route, le personnel, la ressource à portée, la place, une matière.

| Rythme | Exemples | Ce que dit la barre |
|---|---|---|
| Une production par mois | scierie, mine, élevage | les jours du mois passés |
| Un peu chaque jour | citerne | les jours du mois passés ; chaque jour donne sa part, selon qui travaille ce jour-là |
| Une chaîne d'étapes | ateliers | les jours passés sur toute la chaîne |
| Une récolte par an | champs | l'année qui avance, puis les journées de travail données pendant le mois de récolte |

- Les quantités sont celles du personnel **présent**. S'il en manque, la fiche dit aussi ce que ferait l'équipe complète.
- Une récolte est annoncée pour une **année ordinaire** : la fiche ne dévoile pas le climat de l'année.
- Rien n'est enregistré : tout se lit du bâtiment et du catalogue, avec les mêmes formules que la production (`ProductionProgressPolicy.js`, `DescribeProduction.js`).

### Chaque carré peut être réservé à une source

Par défaut un carré est **ouvert** : il prend de toute source. Le joueur peut le garder pour une seule, ou le **fermer**.

| Stock | Sources possibles |
|---|---|
| Grenier, entrepôts | producteurs, autre grenier ou entrepôt, importation |
| Marché, un stock par besoin | producteurs (là où il achète en circuit court), grenier ou entrepôt |
| Matières d'une industrie | grenier ou entrepôt, et producteurs quand la recette le permet |
| Réserve de nourriture d'une maison | cueillette, marché |
| Autres besoins d'une maison | marché : ouvert ou fermé |
| Eau filtrée d'une maison | la citerne seule : douze carrés à regarder, rien à réserver ni à fermer |

- **Rien n'est jeté** : ce qu'un carré contient y reste jusqu'à son usage ou sa vente. La règle porte sur ce qui entre.
- Une source remplit d'abord ses carrés, puis les carrés ouverts. Les ordres de stockage d'un entrepôt (plafond, priorité) restent valables en plus.
- Une source qui ne livre rien laisse ses carrés vides : l'écran le dit.

### Ce qui se perd, et ce qui ne se vend pas

Sous le stock d'une ferme, d'un atelier, d'un entrepôt, d'un marché ou d'une maison, deux groupes de cases :

- **Lot par lot** : ce qui est là, séparé selon le temps qu'il lui reste. Un trait orange sous la case : bientôt périmé (il lui reste moins d'un quart de sa vie). Le même trait marque les carrés du stock.
- **Perdu depuis la dernière production** : des cases en pointillés, qui ne prennent pas de place. Elles restent le temps d'un cycle de production du bien (un an pour une récolte, un mois pour les œufs ou la nourriture sauvage).

Un clic sur une case donne la raison :

| | Raisons |
|---|---|
| Perdu | périmé ; pas de place (une maison pleine laisse la cueillette dans la nature) |
| Invendu | pas de route, hors période de vente, pas d'acheteur à portée, acheteurs écartés, à l'arrêt, sans bras ou déjà servis, trop cher, en attente du prochain passage |

- Un bien périmé garde la raison qui l'empêchait de partir **la veille** : c'est une **vente ratée**, et le joueur sait laquelle corriger.
- Une fois la période de vente fermée, la raison gardée est celle qui a bloqué la vente pendant la période : « hors période » ne dirait rien.
- Un atelier plein s'arrête : il ne perd rien, donc aucune case.

### La réserve d'une maison est commune

La cueillette et les paniers du marché partagent une seule place, d'**un mois de repas**. Ce qui est mangé le jour même ne prend pas de place : une réserve pleine de paniers n'arrête donc pas la cueillette du jour.
Une maison sans aucun carré pour la cueillette ne rapporte rien chez elle, mais porte encore à la réserve commune du grenier. Une maison toute fermée ne vit plus que de cette réserve commune : l'écran prévient de la faim.

## Pourquoi

| Choix | Raison |
|---|---|
| Un nombre de carrés par source, pas leur position | Les unités ne sont pas rangées une à une : une position serait inventée. L'écran les dispose, le jeu compte. |
| Des carrés, pas des unités, sur la ligne | Une maison gagne et perd des habitants : un tiers de sa réserve reste un tiers. |
| Un atelier plein s'arrête | Il payait des matières pour des produits que personne n'achetait. |
| Les ateliers seulement ont un plafond de produits | Une récolte vient une fois par an : un plafond en détruirait une partie. |
| Un bien reste dans un carré réservé à une autre source | Le jeter ou le déplacer punirait un essai du joueur. |

## Où c'est écrit

- **Catalogue** : `reserveMonths` sur l'entrée d'une recette, `outputRoom` sur une production (`buildingEconomy.js`) ; lus par `materialStock.js`.
- **La règle** : `src/shared/stock-squares/` (les stocks d'un type et leurs sources, le calcul de la place) et `StockRoomPolicy.js` (d'où vient ce qui est là, par les lots) ; serveur : `stock_places.rs`.
- **Sur la ligne du bâtiment** : `stockPlaces`, `{ [stock]: { [source]: carrés, closed: carrés } }`. Le reste est ouvert.
- **L'écran** : `stockPlacesFormat.js`, `stockPlacesView.js`.
- **Les pertes et les invendus** : calculés en Rust seulement (`losses.rs`), gardés sur la ligne (`losses`, `unsold`) ; mots, durées et seuil dans `LossCauseCatalog.js` ; écran : `DescribeStockLots.js`, `stockLotsFormat.js`, `stockLotsView.js`.
