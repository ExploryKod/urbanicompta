# Les premiers stades de la ville

Ce que la ville traverse avant de tenir debout, et pourquoi les règles sont ainsi. Construit le 2026-12-26, côté JS et côté serveur Rust. Les chiffres sont de premières valeurs, à régler en jouant : ils vivent
dans les catalogues cités, jamais dans le code.

## Le problème résolu

Les artisans arrivaient avant leur travail, puisqu'ils devaient le bâtir eux-mêmes. Sans emploi payé, ils repartaient. Trois causes : les postes allaient tous à la même maison, le tutoriel appelait les habitants
d'abord, et les fondateurs ne savaient bâtir que des tentes et un dépôt.

## Les stades

| Stade | Ce qui se passe | Ce qui pousse au suivant |
|---|---|---|
| 1. Le campement | On chasse, on cueille, on boit l'eau des mares. Personne n'a de salaire. | L'eau brute rend malade |
| 2. Le travail d'avance | Les fondateurs bâtissent le dépôt, la citerne, puis les tentes | Personne ne connaît le hameau : il faut un explorateur |
| 3. Les premiers salaires | Dépôt et citerne paient, presque entièrement avec le trésor | Le trésor ne se remplit pas, et il reste moins de cueilleurs |
| 4. La première chaîne | Champ, grenier, marché, puis les commerçants | Les ventes font vivre des entreprises |
| 5. Les cotisations | Un percepteur et des salariés : les allocations deviennent possibles | La ville peut réduire ses aides |

## Bâtir d'avance (`AMATEUR_LIMITS`, `ConstructionSiteCatalog.js`)

Les fondateurs, et les habitants à leur temps libre, bâtissent la **première** citerne, le premier grenier, le premier marché et **deux** champs, en plus des tentes et du dépôt. Au-delà, c'est le dépôt : sinon il
n'aurait pas de clients.

## L'embauche partagée (`WorkerAllocationPolicy.js`)

À niveau égal, les maisons donnent **un travailleur chacune à leur tour**. Chaque foyer garde ainsi des salariés et des cueilleurs. Le niveau le plus bas reste servi d'abord.

## Les causes de départ s'ajoutent (`DepartureCauseCatalog.js`, `DeparturePacePolicy.js`)

- Chaque cause a sa durée quand elle est seule : aucun emploi 30 jours, aucun revenu au foyer 30 jours, aucun repas 10 jours, aucune eau 10 jours.
- Quand il y en a plusieurs, **tous les comptes vont plus vite** : × 1,5 à deux, × 2 à trois, × 2,5 à quatre. Les durées seules ont été allongées pour que ce cumul garde un sens.
- **Des malades** dans la maison comptent comme une cause de plus, mais ne font partir personne à eux seuls.
- **Aucun revenu** se compte par foyer, pas par personne : un salaire, une allocation, une pension ou la paie d'un explorateur suffit (`HouseholdIncomeCatalog.js`). Un mois de grâce le précède, celui d'une paie.
- La **difficulté** règle la patience : × 1,5 en Facile, × 1 en Moyen, × 0,75 en Difficile, × 0,5 en Extrême.

La fiche d'une maison, onglet Habitants, montre une barre par raison : ce qui est écoulé et ce qui reste avant le départ.

## Allocations et cotisations

Pas d'allocation sans cotisations, et pas de cotisations sans **percepteur** ni **salarié** : l'une paie l'autre. Une allocation retient les gens (le compte « aucun emploi » avance d'autant moins vite que le taux est
haut, sans jamais s'arrêter : `MAX_RELIEF_PERCENT`) et compte comme un revenu.

## L'eau (`MealCatalog.js`, `HouseMealPolicy.js`)

1. **Eau filtrée** : celle de la citerne, pour toute la maison.
2. **Eau brute** : ceux qui cueillent la rapportent dans le même voyage, chacun pour six personnes, si un point d'eau est à portée. Une corvée à part aurait pris des bras qui manquent déjà.
3. **Jus** : ce que donnent les fruits et les légumes mangés (`juicePercent` dans les catalogues des biens).

Manquer d'eau agit comme la faim : on travaille moins, puis on part. La soif ne tue pas. Une **mare** a été posée sur les deux cartes, au milieu de l'île ; elle donne aussi du poisson.

## Les maladies de l'eau (`OutbreakCatalog.js`, `RunOutbreaks.js`)

Un foyer qui boit de l'eau brute a, chaque mois, une chance sur quatre d'avoir une crise de dysenterie : deux malades au lit cinq jours, ni travail ni cueillette. Un mort au plus, une crise sur cinq. Les fondateurs
tombent malades mais n'en meurent pas. L'eau filtrée arrête tout.

## Ce que le joueur en lit

- **Tutoriel** : routes, dépôt, citerne, deux maisons d'artisans et une de savants, champs, grenier et marché, puis les commerçants (`TutorialCatalog.js`).
- **Dépêches des stades** (`src/composition/cityStages.js`) : premiers salaires, eau qui rend malade, première chaîne à lancer, foyers jaloux de leurs voisins, maison sans travail pour elle, salaires sans percepteur.
  Sauf la maladie, elles ne parlent qu'à une ville qui a encore des tentes.
- **Écran Approvisionnement, onglet Cycles** : une pastille par saison (ce qui a été chassé et cueilli, et pourquoi rien ne l'a été) et une par sorte de champ, grisée tant qu'il n'y en a pas, avec ses mois de pousse, de
  récolte et de vente.

## L'historique des saisons (`foodSeasons`, `FoodSeasonPolicy.js`)

Une ligne par hameau et par saison, complétée une fois par jour côté joueur, après la journée, que ce soit le navigateur ou le serveur qui l'ait calculée. Un hiver à cheval sur deux années est une seule saison. Les
causes d'une mauvaise saison sont comptées en jours : `nobody` (personne ne cueille), `nothing` (la nature n'a plus rien), `short` (trop peu de monde), `sick` (des malades). Une nouvelle cause (sécheresse, feu,
maisons qui effraient le gibier) s'ajoute là, et ses mots dans `FoodCyclesView.js`. Ce que donne une récolte est écrit sur le champ par celui qui la calcule (`harvestWork.gave`).
