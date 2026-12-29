# Plan : les premiers stades de la ville

Statut (2026-12-26) : **accepté et codé**, pas encore joué. Les règles en place et leurs raisons : `FIRST_STAGES.md`. Ajouts du joueur : la santé entre dans le cumul des causes, et un écran « Cycles ».

- **[décidé]** : le joueur l'a demandé.
- **[proposé]** : chiffre ou règle avancé par Claude, à confirmer.

## Le problème

Les artisans arrivent avant leur travail, puisqu'ils doivent le bâtir eux-mêmes. Sans emploi payé, ils partent au bout de 15 jours. Trois causes trouvées dans le code :

1. **Les postes vont tous à la même maison.** `allocateWorkers` vide une maison avant de passer à la suivante de même niveau. Vérifié avec la vraie règle : deux tentes, deux dépôts sans chantier, les deux postes
   vont à la première tente. La seconde part, alors qu'un seul emploi l'aurait gardée.
2. **Le tutoriel fait venir les habitants d'abord** : trois maisons d'artisans, puis le dépôt, puis les champs, puis le commerce, et l'eau en dernier.
3. **Les fondateurs ne savent bâtir que les tentes et le dépôt** (`SITE_KINDS`).

Ce qui existe déjà : une tente ouvre les métiers de bâtisseur, fermier, eau, vente et stockage ; un explorateur en voyage ne compte pas comme sans emploi ; sans percepteur, ni cotisations ni allocations.

## 1. Bâtir d'avance

- **[décidé]** Les fondateurs peuvent bâtir la citerne, le grenier, le marché et les champs, en plus du dépôt et des tentes.
- **[décidé]** Tout le **niveau 0**, sans nombre maximum : un fondateur qui perçoit les impôts ne bâtit pas, donc la main-d'œuvre gratuite se tarit d'elle-même et le dépôt prend le relais.
- Temps : 7 journées de bâtisseur pour chacun de ces bâtiments, 10 pour un dépôt, 4 pour une tente (3,5 jours, 5 jours et 2 jours à deux bâtisseurs).

## 2. L'embauche partagée

- **[proposé]** À niveau égal, les maisons donnent un travailleur chacune à leur tour. Le niveau le plus bas reste servi d'abord.
- Attendu avec deux tentes d'artisans, deux dépôts, une tente de savants et une citerne : chaque foyer a au moins un salaire, même sans chantier ouvert.

## 3. Les causes de départ se cumulent

- **[décidé]** Nouvelle cause, **aucun revenu au foyer** (salaire, allocation, pension, paie d'explorateur), distincte du manque de travail.
- **[décidé]** Les causes s'additionnent et raccourcissent la patience. Le catalogue porte les degrés, repris par les niveaux de difficulté.
- **[proposé]** Chaque cause a son délai quand elle est seule. Plus il y en a, plus tous les compteurs vont vite.

| Cause seule | Aujourd'hui | Proposé |
|---|---|---|
| Aucun emploi | 15 jours | 30 jours |
| Aucun revenu | n'existe pas | 30 jours |
| Aucun repas | 10 jours | 10 jours |
| Aucune eau | n'existe pas | 10 jours |

| Causes en même temps | 1 | 2 | 3 | 4 |
|---|---|---|---|---|
| Vitesse des compteurs | × 1 | × 1,5 | × 2 | × 2,5 |

| Difficulté | Facile | Moyen | Difficile | Extrême |
|---|---|---|---|---|
| Patience | × 1,5 | × 1 | × 0,75 | × 0,5 |

Le délai de l'emploi doit s'allonger : un foyer sans emploi est presque toujours sans revenu, donc avec 15 jours et le cumul il partirait en 10 jours, plus vite qu'aujourd'hui. Avec ces chiffres : 20 jours en moyen,
30 en facile. Si la faim s'ajoute : 5 jours et 7,5 jours.

## 4. Chômage et cotisations

- **[décidé]** Pas d'allocation sans cotisations, et pas de cotisations sans percepteur **ni salaire**. Aujourd'hui seul le percepteur est exigé.
- **[décidé]** Une allocation retient les gens. **[proposé]** Le compteur « aucun emploi » avance d'autant moins vite que le taux est haut (à 60 %, 40 % de la vitesse), et l'allocation compte comme un revenu.
- **[décidé le 2026-12-29]** La ville peut payer la cueillette avec le trésor, sans cotisations : une aide à part, pas une allocation. Voir « Partager le trésor » dans FIRST_STAGES.md.

## 5. L'eau

*Remplacé le 2026-12-29 : l'eau brute vient toute seule et ne manque qu'en cas de sécheresse, la soif pèse moins que la faim. Voir « L'eau » dans FIRST_STAGES.md.*

- **[décidé]** Stade 1 : on puise l'eau brute (étendues d'eau, fruits), sans salaire. Stade 2 : la citerne tenue par un savant donne une eau filtrée.
- **[proposé]** Celui qui cueille rapporte l'eau dans le même voyage : une corvée à part prendrait des bras qui manquent déjà (4 cueilleurs pour 6). Il faut donc au moins un habitant libre dans le foyer, ou la citerne.
- **[proposé]** Sans point d'eau à portée, les fruits, les baies et les figues en donnent un peu.
- **[décidé]** Le manque d'eau agit comme la faim : travail plus faible, puis départ.
- **[décidé]** Il faut des points d'eau sur les cartes : aujourd'hui aucune des deux n'en a. Une case d'eau donne aussi du poisson.

## 6. Les maladies de l'eau

- **[décidé]** Boire de l'eau brute donne des crises de dysenterie : peu de morts, mais des malades qui ne travaillent pas. L'eau filtrée les arrête.
- **[proposé]** Chaque mois, un foyer qui a bu de l'eau brute a 1 chance sur 4 d'avoir une crise : 2 malades pendant 5 jours, ni travail ni cueillette. Un mort au plus par crise, 1 crise sur 5.
- **[proposé]** Les fondateurs tombent malades mais n'en meurent pas. Aujourd'hui ils sont hors de toute maladie.

## 7. Le tutoriel et les dépêches

Nouvel ordre **[proposé]** : routes, **dépôt**, **citerne**, puis deux maisons d'artisans et une de savants, champs, grenier et marché, et enfin la maison de commerçants.

| Moment | Ce que dit la dépêche |
|---|---|
| Départ | Préparez le travail **avant** d'appeler les habitants |
| Premier salaire | La ville paie presque tout avec son trésor : cela ne durera pas |
| Première crise de dysenterie | L'eau brute rend malade : il faut une citerne et des savants |
| Trop de salariés, plus assez de cueilleurs | Lancez la première chaîne : ferme, grenier, marché |
| Des foyers sans salaire à côté de foyers payés | Ils envient leurs voisins et veulent un vrai travail |
| Maison de commerçants posée sans grenier ni marché | Ils n'auront pas de travail ; ils peuvent partir comme explorateurs |
| Premiers salaires, pas de percepteur | Les cotisations deviennent possibles, donc les allocations |

## Ordre de construction

1. Embauche partagée. 2. Chantiers des fondateurs. 3. Causes cumulées, revenu, difficulté. 4. Allocations. 5. Eau brute, soif, cartes. 6. Maladies. 7. Tutoriel et dépêches. 8. Écrans, aide « ? », documentation.
