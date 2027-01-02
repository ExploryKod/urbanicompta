# Immigration, explorateur et prestige

Décidé et construit le 2026-12-26. Ce document explique la règle et ses raisons ; les chiffres vivent dans `src/shared/population/ImmigrationCatalog.js` et `HouseMovesCatalog.js`. Ce sont de premières valeurs, à
régler en jouant.

## En une phrase

**Personne ne vient dans une ville dont il n'a pas entendu parler** : d'abord un explorateur va le dire, puis le prestige de la ville s'en charge, et de plus en plus vite.

## Pourquoi

- Avant, une maison appelait un groupe d'elle-même dès qu'elle avait de la place. Le joueur ne savait ni qui venait, ni pourquoi, et n'y pouvait rien.
- Une maison vide montrait encore les comptes et le loyer de ceux qui l'avaient quittée, ou de ceux qui n'étaient pas arrivés.

## L'explorateur

- C'est un **poste des fondateurs** (`FounderPostCatalog.js`, une place, fermée tant que le joueur ne la demande pas) et une **activité libre** des citoyens sans emploi, dans chaque catégorie sociale (`FreeActivityCatalog.js`, aucun tant que le joueur
  n'en demande pas).
- **C'est le joueur qui décide de son départ**, depuis le premier onglet de la maison des fondateurs (`explorersPanel.js`), qui liste chaque explorateur du hameau. Il choisit d'avance pour combien de villes il se
  prépare (1 à 3, donc 2, 4 ou 6 repas), et un message le prévient quand le sac est plein. Il l'envoie, ou augmente le nombre de villes et attend encore. Pourquoi : quand il partait tout seul dès 2 repas,
  le joueur ne pouvait ni choisir ni comprendre ce qu'il attendait.
- **Son sac** (`explorerBag` sur la ligne de sa maison : repas, villes visées, ordre donné, prêt depuis quel jour) se remplit chaque jour de ce qui reste **une fois tout le monde nourri**. Ce qui est dedans ne
  s'abîme plus. Un sac par maison : il reste là quand le poste est fermé.
- L'ordre donné, il part le lendemain si une maison a une place à proposer que personne d'autre ne cherche à remplir, et si le Trésor peut lui payer **10 €**. `expeditionWait` dit ce qui manque : `food` (sac pas
  plein), `home`, `order` (il attend le joueur), `money`. S'il n'y a pas autant de places libres que de villes visées, il ne prend que les repas utiles et le reste demeure dans le sac.
- **Un groupe = 2 repas = 2 jours.** Il va dans une ville, y convainc un groupe qui **réserve** une maison, puis passe à la ville suivante ou rentre. Avec 2 repas il cherche un groupe, avec 4 deux,
  avec 6 trois (le maximum), et jamais plus que les places libres. Le groupe arrive 3 jours après avoir réservé.
- Son salaire est le même quel que soit le nombre de groupes : un long voyage coûte moins cher au Trésor.
- **Il n'est qu'à un endroit, et sa place l'attend.** Pendant le voyage il ne mange pas chez lui et ne tient aucun autre poste que celui d'explorateur, que personne ne reprend ; il compte toujours parmi les
  habitants de sa maison, donc aucun groupe ne peut s'installer à sa place. La fiche dit « 5/6 présents, 1 en voyage », et la carte ne montre plus son personnage jusqu'à son retour. Cela vaut pour tout citoyen qui part pour revenir : celui que la SCI envoie chercher
  des locataires quitte aussitôt ce qu'il faisait. Sa maison n'est pas comptée sans emploi. Un seul voyage à la fois par maison.
- **Chez les fondateurs, part celui dont le métier manque le moins** (`founderTrades.js`, `TravellerPolicy.js`) : d'abord qui n'a aucun poste, puis le dernier de la liste des métiers, le bûcheron avant l'hydraulique. Le
  panneau le nomme avant le départ. Envoyer un fondateur, c'est donc renoncer à ce qu'il faisait.
- **Son rôle finit avec son voyage.** Le jour du retour (`explorerBack`), une alerte le dit au joueur avec ce qu'il a trouvé, et la place d'explorateur se referme. Il reprend son ancien poste s'il est libre, sinon il cueille
  et chasse. Un nombre d'explorateurs que le joueur a laissé sans limite chez les habitants reste ouvert.
- La paie va à son foyer, sans impôt ni cotisation. Elle est écrite au départ : une ligne de l'État (`exploration_pay`), une ligne du foyer (`household_exploration_pay`).

## Ce que la nature donne

- Chaque saison a sa nourriture sauvage (`WildFoodCatalog.js`), et **un arbre seul en donne toute l'année** : pousses et œufs au printemps, miel en été, gibier en automne et en hiver. S'y ajoutent les pousses des
  fleurs et des herbes, les figues de Barbarie des cactus (été, automne), les baies, les fruits et les poissons. Pourquoi : les deux cartes du jeu n'ont ni eau ni buisson, il n'y avait donc rien à manger de mars
  à août et six fondateurs y mouraient de faim, quel que soit le nombre de cueilleurs. La chasse reste une affaire d'automne et d'hiver.
- Cela suffit à une douzaine d'habitants. Au-delà, il faut des fermes.
- Un cueilleur rapporte au mieux 2 repas par jour en Facile, 1,5 en Moyen, 1 en Difficile et en Extrême. En Moyen, il faut **4 cueilleurs pour 6 habitants**. Cette nourriture se garde 2 à 4 jours dans une maison, quatre fois plus dans la réserve commune du grenier.
- Le sac d'un explorateur se remplit d'abord dans cette réserve. Sans elle, il prend un repas par jour sur la table, quitte à donner une petite faim ([FIRST_STAGES.md](FIRST_STAGES.md)).
- L'état de la cueillette (`GatheringPolicy.js` : personne, plus rien à portée, pas assez nombreux, assez) se lit sur la maison des fondateurs, sur leur carte de l'écran Travail et sous la barre de nourriture de
  l'économie.

## Le prestige

C'est un niveau de 0 à 6, **toujours déduit** de ce que la ville est aujourd'hui, par le serveur seul (`prestige_of`, `immigration.rs`). Chaque journée jouée donne aux écrans le niveau, les chiffres et les exploits
(`hamletPrestige.js`) : le JS ne recalcule rien. **Tout peut baisser.**

Un niveau demande **3 atouts au choix** sur 8 (`asks`, `enough`), et toujours deux **minimums** (`floors`). Il faut aussi tenir les niveaux précédents.

| Niveau | Nom | Minimum : habitants | Minimum : alimentation | Un groupe tous les | Groupes en attente |
|---|---|---|---|---|---|
| 0 | Inconnue | – | – | jamais | 0 |
| 1 | On en parle | 18 | 40 % | 10 jours | 0 |
| 2 | Connue | 30 | 40 % | 6 jours | 0 |
| 3 | Réputée | 54 | 50 % | 4 jours | 0 |
| 4 | Attirante | 90 | 50 % | 3 jours | 3 |
| 5 | Recherchée | 144 | 60 % | 2 jours | 6 |
| 6 | Convoitée | 210 | 60 % | 1 jour | 10 |

| Atout, par niveau | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| Habitants | 24 | 48 | 90 | 150 | 240 | 360 |
| Exploits (points) | 20 | 30 | 40 | 60 | 80 | 100 |
| Villes | 1 | 2 | 3 | 4 | 5 | 6 |
| Alimentation | 60 % | 70 % | 80 % | 85 % | 90 % | 95 % |
| Santé | 55 % | 60 % | 65 % | 70 % | 75 % | 80 % |
| Emploi | 40 % | 50 % | 60 % | 70 % | 80 % | 90 % |
| Confort | 15 % | 20 % | 30 % | 40 % | 50 % | 65 % |
| Vraies maisons | 20 % | 30 % | 45 % | 60 % | 75 % | 90 % |

- **Pourquoi 3 atouts au choix** : une ville est connue pour ce qu'elle réussit. Une ville pauvre peut l'être pour ses monuments et son commerce, une ville sans monument parce qu'on y vit bien. Avant, tout était demandé à la fois et
  toutes les villes se ressemblaient. Les seuils de chaque atout sont plus hauts qu'avant, puisqu'il en faut moins.
- **Pourquoi des minimums** : sans eux, un hameau de dix personnes ou une ville affamée deviendrait célèbre avec trois monuments.
- **Exploits** : les bâtiments remarquables (`FeatCatalog.js`), chacun compté **une fois** tant qu'il est debout : château gardé 40, centrale nucléaire 20, théâtre 15, hôpital 15, banque centrale 10, bibliothèque 10, cinéma 10. Sans le
  château on arrive à 80, donc le niveau 6 se gagne alors par d'autres atouts. La liste est dans le « ? » du panneau ; tout autre exploit vraiment remarquable s'y ajoutera.
- **Pourquoi des paliers et non une somme** : une première version additionnait les habitants et 12 par ville partenaire. Le prestige se lisait comme un nombre d'habitants, et le nombre rattrapait tout le reste.
- Les six fondateurs seuls restent au niveau 0 : les premiers groupes viennent de l'explorateur.
- **Villes** : celles avec qui l'on a **vraiment échangé** depuis moins d'un an (`lastTradedTurn` de la relation, `isTradingWith`). Une relation ouverte ne compte pas : le jeu les ouvre toutes le premier jour.
- Alimentation, santé, emploi et confort sont lus sur les colons, pas sur les fondateurs. L'emploi se lit parmi ceux qui peuvent en avoir besoin : ni les riches ni les **invalides** sans poste n'y comptent.
- **Vraies maisons** : la part des colons qui ne vivent pas sous une tente ([TENTS_AND_HOUSES.md](TENTS_AND_HOUSES.md)).
- À partir du niveau 4, la ville crée une **demande de logement**, et quelques groupes arrivent **riches**, là où une maison peut vite atteindre le niveau 3.

## Le pécule des arrivants

Chaque arrivant apporte de l'argent de l'étranger sur le compte de son foyer, pour acheter avant sa première paie. Construit le 2027-01-01, en Rust seulement.

| Prestige | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|---|
| Par personne | 8 € | 12 € | 16 € | 24 € | 32 € | 40 € | 48 € |

- **Pourquoi** : un groupe ordinaire arrivait avec rien. Il ne pouvait rien acheter avant sa paie, et jamais s'il restait sans emploi ni allocation.
- **8 €** est le juste nécessaire : le salaire de départ d'un mois. Le prestige compté est celui du **jour de l'arrivée**, pas de la réservation.
- La ville ne paie rien. C'est de l'argent venu d'ailleurs, converti par la banque centrale comme la fortune des groupes riches, qui n'ont pas de pécule en plus.
- Ce n'est pas un **revenu** : le délai « Aucun revenu » court quand même. Ceux qui partent remportent ce qu'il en reste.
- Chiffres : `UNKNOWN_CITY_NEST_EGG` et `nestEgg` (`ImmigrationCatalog.js`) ; écriture `immigration_nest_egg` (`bring_nest_egg`, `mortgages.rs`). Premières valeurs, à régler en jouant.

## Les trois niveaux du HUD

Prestige, **économie** et **santé** sont affichés en permanence en haut de l'écran (`cityLevelsHud.js`), chacun de 0 à 6. Au survol, ou d'un appui (qui le garde ouvert), un panneau montre tous
les facteurs : ce que demande le niveau suivant, puis ceux qui ne comptent que plus haut. L'économie et la santé suivent la même
règle de paliers (`LevelPolicy.js`, seuils dans `CityLevelCatalog.js`) et ne font qu'informer : elles ne changent rien au jeu. Rien n'est enregistré, les niveaux sont relus chaque jour.

- **Économie** : le nombre de travailleurs, la part des habitants qui ont un emploi, puis dès le niveau 3 la production par habitant. Celle-ci n'est connue qu'après six mois de comptes.
- **Santé** : la santé physique, la santé mentale et la part des habitants qui ne sont pas malades. Sans colon elle n'est pas mesurée, et le HUD montre une icône à la place du chiffre.

### Les besoins, avant les niveaux

Le premier indicateur, **Besoins**, dit combien de besoins sont couverts pour tout le monde (`2/3`). Son panneau (`needGauges.js`) a **une barre par besoin** : nourriture, eau, chauffage
(`CityNeedCatalog.js`, `CityNeedPolicy.js`, lu par `DescribeCityNeeds.js`, rien n'est enregistré).

- **Une seule barre** répond à deux questions : sa longueur dit qui est couvert (le bout rouge : ceux qui ne le sont pas), sa couleur dit combien de temps tient la réserve. Les jours et le nombre d'habitants sont
  aussi écrits, la couleur n'est jamais seule à le dire.
- **La réserve** est tout ce qui est là, divisé par ce que la ville consomme en un jour, si plus rien ne rentre. Sous 3 jours elle est orange, sauf si la cueillette et la chasse du jour nourrissent tout le monde.
- **Seulement ce qui peut arriver dans les maisons** (`outOfReach`, `DescribeCityNeeds.js`) : sans marché qui travaille, les paniers d'un grenier et les bûches d'un entrepôt ne comptent pas, et la barre dit combien attendent
  et pourquoi. Avant, elle annonçait 35 jours de réserve à une ville où la moitié des gens n'avait pas mangé.
- **Nourriture** : maisons, marchés, greniers. Une récolte encore chez le producteur ne compte pas. Sous la barre, les repas de la veille par provenance, cueillette et marchés ensemble ; la cueillette n'est dite en panne que si la
  ville n'a pas d'autre réserve.
- **Eau** : l'eau filtrée des maisons et des citernes. Qui boit de l'eau brute est couvert, d'une teinte plus claire. L'eau et le bois sont donnés pour un mois entier : le reste du mois compte dans la réserve.
- **Chauffage** : maisons (tentes comprises), marchés, entrepôts, et le boisilleur pour les maisons qu'il livre. Le bois de chauffage des entrepôts compte, puisque c'est là qu'il attend l'hiver et que rien
  d'autre ne s'en sert (les chantiers et les ateliers prennent du bois brut ou des planches, d'autres biens). Les jours de réserve suivent les mois à venir : ceux où l'on ne brûle rien passent sans rien coûter. Hors du froid, personne ne manque de rien : la barre montre la part
  du prochain froid déjà en réserve, et le besoin ne compte pas dans le `2/3`.
- **Un besoin plus petit qu'une unité** (`MonthlyNeedPolicy.js`, `consume` côté serveur) : six habitants usent 0,6 bougie par mois. Une bougie s'ouvre entière et ce qu'il en reste (`ahead`, dans la fiche de la
  maison) sert les mois suivants : trois bougies en cinq mois. Arrondir chaque mois vers le bas faisait qu'une petite maison ne brûlait jamais rien. La règle vaut pour le bois, l'éclairage et les objets. Un mois sans
  bois n'est ni dû ni rattrapé.
- **Pas de logement** : personne ne vit sans toit dans le jeu, la barre serait toujours pleine. Elle viendra si l'on décide qu'il existe des sans-abri.

### Le chauffage suit les saisons, et le bois se garde à l'abri

- **Un habitant brûle** 0,25 bûche par mois en hiver, 0,15 en automne, rien au printemps ni en été (`amountBySeason` du besoin, `buildingEconomy.js`). Le total de l'année est celui d'avant (1,2 bûche) : il faut
  autant de boisilleurs, mais il faut s'y prendre à l'avance.
- **Un seul besoin, deux lectures** : `monthlyAmountOf` pour ce qui se passe un mois donné (consommation, commandes des marchés, fiche de la maison) ; `amount`, la moyenne de l'année, pour ce qui se compte à
  l'année (bilan d'approvisionnement, coût de la vie, ouverture du commerce). Les salaires ne sautent donc pas d'une saison à l'autre.
- **Le bois de chauffage pourrit dehors** : 6 mois chez le boisilleur, 36 à l'abri d'un entrepôt ou d'un marché (`shelfLifeFactorByGood`, `keepingFactorOf`). Ce qui est coupé au printemps et reste dehors est perdu avant l'hiver.
  Le facteur est propre au bois : l'entrepôt ne garde pas le pain plus longtemps pour autant.
- **Le marché est un abri aussi** : le bois y arrive avec son âge. Sans cela, une bûche de l'été se vendrait en hiver au prix de ce qui va périr, et le marché y perdrait.
- **Le marché achète au boisilleur, sans entrepôt**, comme il achète aux champs (`buysFromProducers`) : la première vraie maison est chauffée avant que la ville sache tenir un entrepôt. Il achète toute l'année, car il
  compte ce que les maisons brûleront avant que le bois ne pourrisse, mois par mois (`directPurchaseCap`, `purchase_cap`), et non le besoin du jour, nul en été. Sa part directe s'arrête à la moitié de l'étal
  (30 bûches) : une grande ville garde donc un entrepôt pour l'hiver.
- **Aucun effet sur le prix du boisilleur** : il vend au coût de sa coupe plus sa marge. La décote d'invendu (`unsoldRiskDiscount`) ne pèse que sur ceux qui achètent pour revendre (entrepôt, grenier, marché), pour tous les
  biens : un producteur n'a rien acheté, vend au fil de sa production, et ce qui pourrit chez lui est déjà sa perte.

## Les demandeurs de logement

- Quand toutes les maisons sont prises, les groupes attendent, **par catégorie sociale**. Une maison qui se construit est alors remplie **le jour même**.
- La liste est gardée sur la maison des fondateurs (`applicants`). Le groupe suivant rejoint la file la plus courte.
- Une ville qui perd du prestige perd les derniers de la file la plus longue.

## Une maison vide ne garde rien

- **Ceux qui partent emportent leur argent** (`SettleEmigration.js`) : leur part du compte courant et de l'épargne, tout quand la maison se vide. La banque rend d'abord l'épargne (`withdrawal`, `withdrawal_paid`), puis
  l'argent quitte la ville (`emigration_transfer`, compte 467). La banque centrale le convertit à la clôture du mois, contre ses réserves de change, comme tout argent qui part à l'étranger.
- Elle dit **pourquoi ses derniers habitants sont partis** : toutes les difficultés du foyer ce jour-là (`movedOut.causes`), pas seulement celle qui a déclenché le départ. Sur sa fiche, et au survol de son icône.
- Il reste **les murs et le capital de l'entreprise** de la maison.
- **Le premier loyer est celui du premier mois entier** : `livedInSince` dit depuis quel jour un foyer habite la maison. Un foyer arrivé en cours de mois ne doit rien pour ce mois.
- Cet argent n'est ni un revenu ni une dépense du foyer : l'épargne du mois l'ignore.

## Le deuil

Une maison qui perd un habitant (maladie, suicide, accident au travail) est en deuil `MOURNING_DAYS` jours, comptés depuis son dernier décès : aucun groupe ne la réserve ni ne s'y installe, et une réservation
déjà faite est perdue, comme pour une maison en détresse. La ligne garde le dernier jour de décès (`lastDeaths`), le deuil en est déduit (`MourningPolicy`, `immigration.rs`). Une maison dont personne n'a
survécu n'a personne pour porter le deuil : elle reprend un groupe. La maison des fondateurs n'est pas concernée, puisque personne ne s'y installe.
Sur la carte, une pierre tombale est affichée au-dessus d'une maison en deuil (filtre « Alertes ») ; la survoler dit combien de jours il reste.

## Ce que le joueur voit

- Sur la maison : qui a réservé, d'où il vient et quand il arrive ; l'explorateur absent, sa destination et son retour ; ce qui retient celui qui est prêt. En bas du panneau du prestige, tous les explorateurs, maison par maison.
- Le bouton **Historique** sur l'accueil de la maison : qui est arrivé, qui est parti, à quelle date et pourquoi. Il est tenu dans le navigateur (table `houseMoves`, écrite par `composition/houseMoves.js` après chaque jour,
  qu'il soit calculé par le JS ou par le serveur). Les décès y sont aussi, avec leur cause (maladie, suicide, accident). La fiche d'accueil d'une maison vide ne montre que le dernier départ.
- Un message quand un explorateur est prêt, un autre quand une place est réservée, une dépêche quand il faut un explorateur, quand un groupe part et quand le prestige change.
- Le panneau Prestige du HUD montre ses facteurs, qui va arriver et qui attend une maison. Le rapport du conseiller principal n'en parle pas : ce sont deux fonctions séparées. Il dit seulement, au thème du
  logement, quand des places restent libres faute d'explorateur.
- Sur la carte, l'explorateur s'en va avec ses provisions et revient.

## Le serveur

`urbanicompta-rs/urbanicompta-core/src/immigration.rs` suit les mêmes règles, et trois scénarios comparent les deux côtés : `tests/parity/town.test.js` (arrivées, prestige, files d'attente, voyages), `founders.test.js` (repas
et sac), `ledger.test.js` (paie, argent emporté, premier loyer).

## Limites connues

- Les **parts de société** (261) d'un foyer qui se vide restent attachées à la maison : les vendre demande un acheteur, ou un rachat par la ville.
- Un explorateur convainc toujours quelqu'un s'il reste une place : ni la distance ni la ville visitée ne comptent encore.
