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
| 2. Le travail d'avance | Les fondateurs bâtissent la citerne, un champ, un marché, les premières tentes ; chacun tient sans salaire le poste de son métier | Personne ne connaît le hameau : il faut un explorateur |
| 3. Les premiers salaires | Les habitants prennent les postes des fondateurs, payés presque entièrement avec le trésor | Le trésor ne se remplit pas, et il reste moins de cueilleurs |
| 4. La première chaîne | Champ, marché, puis les commerçants : le marché achète directement aux champs | La récolte ne tient pas jusqu'à la suivante |
| 5. La réserve | Le grenier garde la récolte et fournit le marché toute l'année | Les ventes font vivre des entreprises |
| 6. Les cotisations | Un percepteur et des salariés : les allocations deviennent possibles | La ville peut réduire ses aides |

### Plusieurs départs doivent marcher

Choisir son départ fait partie du plaisir : ni les règles ni les textes n'imposent un ordre. Deux façons opposées, et tout ce qui est entre les deux :

- **L'économie d'abord** : eau filtrée, champ et marché tenus par les six fondateurs, sans explorateur pendant longtemps. Les premiers habitants trouvent des réserves et restent.
- **Les habitants d'abord** : l'explorateur part tôt. La ville grandit vite, mais les artisans doivent travailler aux champs sans tarder, sinon la faim les fait partir.

Le prix est toujours le même : un fondateur parti en voyage est un fondateur de moins au travail.

## Bâtir d'avance (`SITE_KINDS`, `ConstructionSiteCatalog.js`)

Les fondateurs, et les habitants à leur temps libre, bâtissent les tentes et tous les bâtiments de **niveau 0** (ceux où travaillent les habitants d'une tente) : dépôt, citerne, grenier, marché, fermes, bûcheron, scierie, boisilleur. Il n'y a pas de
nombre maximum : c'est leur temps qui limite. Un fondateur tient un seul poste, et celui qui perçoit les impôts ne bâtit pas. Quand la ville a besoin de percepteurs, les bras gratuits manquent et le dépôt prend le relais.

Le relais est automatique : dès que plus personne n'est affecté à bâtir gratuitement, l'entreprise vient sur ces chantiers et le dépôt embauche ([CONSTRUCTION_SITES.md](CONSTRUCTION_SITES.md)). Le joueur le règle donc par
l'ordre des priorités de l'écran Travail, sans choisir chantier par chantier.

## Un métier par fondateur (`FounderTradeCatalog.js`, `founderWorkplaces.js`, `FounderPostPolicy.js`)

Chaque fondateur arrive avec **un métier, pour la vie** (`trade` sur le citoyen). Lui seul peut tenir, sans salaire, un poste libre qui le demande. Construit le 2026-12-31, un métier chacun depuis le 2027-01-01, JS et serveur Rust.

| Métier | Ce qu'il fait tourner |
|---|---|
| Hydraulique | la citerne |
| Fermier | un champ ou un élevage |
| Vente | le marché |
| Bâtisseur-artisan | le dépôt de chantier |
| Boisilleur | le bois de chauffage |
| Bûcheron | le bûcheron, jamais la scierie |

- **Pourquoi** : une citerne restait vide tant qu'aucun habitant n'était venu, alors que les fondateurs l'avaient bâtie. Un métier chacun, et non tous les métiers pour tous : le joueur choisit qui il retire d'où.
- **Un seul par métier** : à la citerne, un fondateur sur deux postes donne la moitié de l'eau, soit 60 habitants. C'est assez pour commencer. L'eau se filtre **chaque jour**, selon qui est là (`everyDay`).
- **Deux lieux pour un même métier** (un champ de blé et un élevage) : il va là où il y a le plus de postes à tenir, dans la priorité la plus haute. L'ordre du catalogue est celui du besoin d'une ville qui commence.
- **Pas le grenier** : son métier vient avec les commerçants. Jusque-là, pas de réserve commune, et le sac de l'explorateur se remplit de ce qui reste au campement.
- **Cueillir, bâtir en amateur, percevoir et explorer sont des activités**, pas des métiers : n'importe quel fondateur les fait.
- **S'il meurt, son métier part avec lui**, jusqu'à ce que des habitants l'apportent.
- **Sans salaire, tant qu'il mange et boit assez.** Au degré « Faim », ou dès que la soif pèse sur le travail, les fondateurs quittent ces postes, et tous ceux qui n'ont rien d'autre à faire cueillent, même au-delà du nombre
  réglé par le joueur. La petite faim les ralentit (90 %) sans les arrêter : c'est un choix du joueur, pas une erreur.
- **L'habitant passe d'abord** : la distribution embauche les habitants, puis place les fondateurs dans ce qui reste. Dès qu'un habitant du métier arrive, le fondateur rend le poste. Lui attend un salaire : sans emploi ni revenu
  il part, un fondateur non.
- **Fermés au départ** (`FOUNDER_WORK`, limite 0) : rien ne change sans le joueur, les dépêches lui disent quand les ouvrir. Il peut ouvrir aux fondateurs un poste qu'il ferme aux habitants : les deux réglages sont à part.
- **Leur maison doit être reliée à une route**, comme celle de tout le monde.
- **Nommés, jamais embauchés** (`appointedFrom`, et `founders` dans une équipe du dépôt) : ni paie, ni bulletin, ni cotisation. Seuls les percepteurs et les nommés à la banque centrale sont payés (`foundersInOffice`).
- **Le poste reste vacant sur le marché du travail**, et la compétence reste à la seule catégorie de la tente : les chiffres du chômage et les salaires n'en sont pas faussés.
- **Au dépôt de chantier**, ils comptent aussi pour l'entretien des bâtiments (`YARD_UPKEEP`) : c'est du travail fait dans la ville, donc de l'argent qui n'en sort pas.
- **Le revers** : une entreprise tenue par des fondateurs n'a pas de salaires à payer. Le jour où des habitants les remplacent, ses charges montent d'un coup.

## La réserve commune de cueillette (`WildReservePolicy.js`)

La nourriture sauvage se perd en 2 à 4 jours dans une maison. Au grenier, elle se garde **quatre fois plus longtemps**.

- **Qui la remplit** : chaque maison garde les repas du jour, porte le reste au grenier tant que quelqu'un y travaille et qu'il y a de la place, puis cueille pour ses deux jours d'avance. Sans personne au grenier, plus rien
  n'entre, mais ce qui y est reste et se mange.
- **À qui elle sert** : d'abord aux sacs des explorateurs, puis à qui ne trouve rien chez lui, pas même un panier du marché. Un sac ne passe pas avant une maison dont quelqu'un a faim.
- **Commune à toutes les maisons** qui cueillent. Il y en a une par hameau, sur la ligne d'un de ses greniers, et elle est perdue si ce grenier est démoli.
- **Ni achetée ni vendue** : aucune écriture, aucun bien du grenier. Les récoltes passent d'abord : elle ne prend que les places qu'elles laissent.
- **Huit jours de repas au plus** pour toute la ville (`WILD_RESERVE_DAYS`) : elle aide à démarrer et à passer un creux, elle ne remplace pas les champs.

## Ce que rapporte un cueilleur dépend de la difficulté (`FORAGER_PORTIONS_BY_DIFFICULTY`)

Un seul chiffre par partie, le même pour les fondateurs et les habitants. Il est lu sans valeur de secours. Pour six fondateurs, quand la nature autour a de quoi :

| Cueilleurs sur six | Facile (2 repas) | Moyen (1,5 repas) | Difficile et Extrême (1 repas) |
|---|---|---|---|
| 6 | 6 repas de reste | 3 de reste | rien de reste |
| 5 | 4 de reste | 1,5 de reste | petite faim |
| 4 | 2 de reste | rien de reste | faim |
| 3 | rien de reste | petite faim | faim |

- **Extrême ne descend pas sous 1 repas** : un cueilleur ne se nourrirait plus lui-même, et la partie serait perdue d'avance.
- **En Difficile**, un seul fondateur peut quitter la cueillette. Le grenier attend donc les récoltes, et le premier bâtiment utile est la citerne. Une maison d'habitants où deux personnes travaillent a faim tant qu'aucun marché
  ne la nourrit : les champs y sont urgents.
- **Pas encore vérifié** : que les cartes actuelles aient assez de nourriture sauvage pour un surplus en toute saison.

## L'embauche partagée (`WorkerAllocationPolicy.js`)

À niveau égal, les maisons donnent **un travailleur chacune à leur tour**. Chaque foyer garde ainsi des salariés et des cueilleurs. Le niveau le plus bas reste servi d'abord.

## Le circuit court : le marché achète aux champs (`buysFromProducers`)

Un marché n'a pas besoin d'un grenier pour vendre. Pendant le mois de vente d'un champ, il lui achète directement, au prix du producteur. Rien n'oblige à bâtir un grenier : **ce sont les saisons qui le rendent
nécessaire**, et non une règle de construction.

- **Pourquoi le grenier finit par s'imposer** : un champ vend un mois par an, le marché n'a que 240 places pour la nourriture et n'en donne que la moitié à une même denrée (`MARKET_DIRECT_SHARE`), et le blé ne s'y garde
  que 6 mois, contre 24 au grenier. Les denrées fragiles se perdent encore plus vite.
- **Ce que ça coûte** : un intermédiaire de moins, donc moins cher. L'écart est la marge du grenier (`priceThrough`, `ValueChainCatalog.js`) : le blé
  revient à 1,69 € environ en circuit court, à 2,03 € par le grenier, avant l'effet de la rareté.
- **Combien le marché achète** (`StallStockPolicy.js`, `stall.rs`) : ce que les maisons mangeront avant que la denrée ne se gâte, jamais plus. Au grenier, il ne demande que les denrées qui lui manquent.
- **Qui est servi d'abord** : une seule liste par champ, celle de l'onglet Clients, où le grenier est un client comme les autres. Par défaut, les marchés puis le grenier. Le joueur peut inverser l'ordre ou écarter
  l'un des deux (`resolveSaleOrder`). Un grenier classé avant un marché prend tout tant qu'il a de la place et de quoi payer.
- **La provenance suit la denrée jusqu'au repas** (`CircuitCatalog.js`) : `direct`, `hub` (passée par un grenier), `import` ou `unknown`. Elle se lit sur le lot (`circuitOf`). Elle est gardée sur chaque livraison
  (`circuits`, table de traçabilité) et sur ce que mange chaque maison (`lastConsumption.takenByCircuit`), pour de futures statistiques ou une préférence d'achat. Le joueur la voit dans le stock du marché, les
  ressources d'une maison et les ventes d'un champ.
- **Pour une autre denrée** : ajouter `buysFromProducers` à l'entrée du distributeur dans `buildingEconomy.js`. C'est le cas du bois de chauffage. Sa provenance suit
  d'elle-même, qu'elle soit mangée repas par repas ou usée une fois par mois (`lotsOnceUsedUp`, `use_up` côté serveur ; `takenByCircuit` dans la fiche de chaque besoin).
- **Comment le joueur l'apprend** : l'étape `reserve` du tutoriel, ou la dépêche `granary-needed` dans une partie libre. Le texte est commun (`reserveStory.js`) et ses mois et ses prix viennent des catalogues.

## Le grenier : une maison entière y travaille (`roomByStaff`)

Le grenier ouvre **6 postes** dès sa construction, soit une maison de commerçants : ils ne partent plus faute d'emploi en attendant le marché. Chaque employé présent ouvre une
part égale des places (`stockRoomOf`, `resourceRoleQueries.js` ; côté serveur, `Building::room`) : 480 places chacun, 2 880 à six. Un malade n'en ouvre pas.

- **Le marché et le grenier se bâtissent l'un sans l'autre**, dans n'importe quel ordre et en n'importe quel nombre. Rien n'est refusé, le joueur est averti (`chainGapQueries.js`, lien `vital` du catalogue) : un marché
  sans grenier n'a pas de réserve entre deux récoltes, un grenier sans marché n'a pas de débouché. C'est dit en choisissant le bâtiment, dans la barre des rappels tant que cela dure, et avant de démolir le dernier de l'un ou de
  l'autre. Un chantier compte comme un bâtiment. Démolir un grenier ne détruit plus ses marchés : ils se fournissent dans un autre, ou attendent le prochain.
- **Rien n'est perdu quand un employé part** : le grenier garde ce qu'il contient, mais n'accepte plus rien tant qu'il dépasse ses places ouvertes. Ce qu'il garde ainsi n'est jamais dit « en trop ».
- Les plafonds par denrée (en %) se calculent sur les places ouvertes : une seule denrée ne remplit pas un petit grenier.
- L'onglet Stockage dessine tout le bâtiment : les places fermées ont leur couleur, le signe des sans-emploi, et la légende dit combien d'employés manquent.
- **Une place fermée n'est ni pleine ni gardée** (`hubRoomStateOf`, `closedRoom`) : quand seuls les bras manquent, l'icône de la carte, le titre du stock, les ordres et le motif d'une vente ratée
  (`hub_short_staffed`) disent « faute de bras ». « Plein » ne se dit que d'un grenier dont toutes les places bâties sont prises.
- Le joueur libère des bras pour le marché par les priorités et les limites de l'écran Travail. À priorité égale, le marché et le grenier embauchent à tour de rôle : le marché a donc son vendeur.
- **Ce que cela coûte** : à six, le grenier paie 64 € par mois (salaires de départ, cotisations, entretien) pour une marge de 0,30 à 0,36 € par panier. Il lui faut environ 200 habitants à nourrir pour s'équilibrer, contre
  environ 45 avec un seul employé. Sous ce nombre il vit de son capital, puis de crédit, puis doit ses salaires. L'ancienne règle (un poste, les autres à mesure que la ville grandit) évitait cela ; elle a été
  retirée pour garder les commerçants. À surveiller en jouant.
- **Le joueur est prévenu** (dépêche `granary-carried`, `CompanyCoveragePolicy.js`) : au début d'un mois, quand la ville porte au moins la moitié des charges du grenier sur les deux derniers mois, une fois par an au plus.
  Elle donne ce pourcentage, ce que tiennent encore la caisse du grenier et le trésor, le nombre d'habitants qu'il faudrait, et invite à bâtir le marché s'il manque et à faire grandir la ville. Rien n'est financé
  d'office : le grenier vit de son capital de départ, et de l'aide mensuelle si le joueur lui en fixe une (`CITY_BUILDINGS.md`).

## Les causes de départ s'ajoutent (`DepartureCauseCatalog.js`, `DeparturePacePolicy.js`)

- Chaque cause a sa durée quand elle est seule : aucun emploi 30 jours, aucun revenu au foyer 30 jours, aucun repas 10 jours, aucune eau 20 jours.
- Quand il y en a plusieurs, **tous les comptes vont plus vite** : × 1,5 à deux, × 2 à trois, × 2,5 à quatre. Les durées seules ont été allongées pour que ce cumul garde un sens.
- **Aucun emploi** ne compte pas dans une maison dont tous les habitants sont **invalides** : ils ne peuvent tenir aucun poste. Un seul habitant capable de travailler suffit pour que le compte coure. Sans pension
  ni autre argent, ils partent tout de même faute de revenu.
- **Des malades** dans la maison comptent comme une cause de plus, mais ne font partir personne à eux seuls.
- **Aucun revenu** se compte par foyer, pas par personne : un salaire, une allocation, une pension, une cueillette payée ou la paie d'un explorateur suffit (`HouseholdIncomeCatalog.js`). Un mois de grâce le précède, celui d'une paie.
- La **difficulté** règle la patience : × 1,5 en Facile, × 1 en Moyen, × 0,75 en Difficile, × 0,5 en Extrême.

La fiche d'une maison, onglet Habitants, montre une barre par raison : ce qui est écoulé et ce qui reste avant le départ.

## Allocations et cotisations

Pas d'allocation sans cotisations, et pas de cotisations sans **percepteur** ni **salarié** : l'une paie l'autre. Une allocation retient les gens (le compte « aucun emploi » avance d'autant moins vite que le taux est
haut, sans jamais s'arrêter : `MAX_RELIEF_PERCENT`) et compte comme un revenu.

## Partager le trésor : la cueillette libre ou payée (`GatheringAidCatalog.js`)

Cueillir nourrit la maison mais ne rapporte rien : on n'y vend rien. Certains le font librement, d'autres ont besoin d'une motivation. Le joueur choisit donc, dès le début, dans l'écran Services : la cueillette reste **libre**
(0 €, le réglage de départ) ou le **trésor** la paie, tant d'euros par mois à chaque habitant qui cueille (`gatheringAid`, dans les taux du hameau).

- **Pourquoi** : un champ ne récolte qu'une fois par an, la patience se compte en jours. Avec des mois de cinq jours, en Moyen, le premier groupe partait au 23e jour, bien avant la première récolte.
- **Ce que cela change** : la cueillette payée compte comme un emploi et comme un revenu pour toute la maison, donc ces deux causes de départ s'arrêtent. La faim, elle, fait toujours partir.
- **Le revers** : le trésor fond et rien ne revient. L'écran Services dit ce que coûte le montant choisi et combien de mois le trésor tiendrait.
- **Un seul coffre pour tout** : la cueillette seule semble bon marché, mais le même trésor paie les vraies maisons (le capital de la SCI, ou les prêts aux habitants) et le capital de départ de chaque entreprise. La dépêche
  et l'écran Services comptent donc aussi ce que coûterait de remplacer toutes les tentes (`describeHomesToBuild`) : le prix moins le terrain, qui revient à la ville, moins ce que la SCI a déjà (ou plus son découvert,
  que le capital comble d'abord), plus le capital de la coopérative de chaque maison.
- **Le vrai risque est le temps** : les dépenses partent dès le premier mois, alors que l'argent du commerce, dont la ville a besoin pour vivre avec peu d'aides, est long à venir. Le trésor doit tenir jusque-là. La dépêche le dit,
  et donne son nombre de mois comme un maximum.
- **Qui est payé** : les habitants sans emploi qui cueillent pendant leur temps libre, les valides d'abord. Pas les fondateurs, ni ceux qui bâtissent en amateur. Qui est payé pour cueillir ne touche pas d'allocation chômage ; les
  autres sans-emploi de la maison gardent la leur.
- **Trésor vide** : ce qui est dû est noté comme les autres paies de la ville (`StateArrearsCatalog.js`) et versé plus tard. En attendant, aucun argent n'entre : le compte « aucun revenu » avance.
- **Dans les comptes** : une aide de la ville aux ménages (65741, comme l'aide au logement), avec sa propre ligne dans le livret, et non une allocation : elle ne demande ni percepteur ni cotisations.

## La faim, puis la famine (`HUNGER_STAGES`, `MealCatalog.js`)

La faim se lit sur les **repas manqués pendant les 10 derniers jours**, personne par personne. Elle a des degrés, et chacun est stable : une maison reste au degré que ses repas permettent.

| Degré | Repas manqués sur 10 | Forme au travail | Compte parmi ceux qui ne mangent pas assez | Fondateurs qui cueillent, pour six (en Moyen) |
|---|---|---|---|---|
| 🟢 Bien nourri | 0 à 1 | 100 % | non | 4 |
| 🟡 Petite faim | 2 à 4 | 90 % | non | 3 |
| 🟠 Faim | 5 à 7 | 60 % | oui | 2 |
| 🔴 Grande faim | 8 à 9 | 30 % | oui | 1 |
| ⚫ Famine | 10 | 0 % | oui | 0 |

- **Pourquoi** : avant, un repas effaçait trois jours de faim. Avec la moitié des repas, six personnes ne sentaient rien ; avec un peu moins, elles mouraient. Il n'y avait pas d'entre-deux, donc pas de tension.
- **Le choix du joueur** : avec trois cueilleurs au lieu de quatre, trois fondateurs travaillent au lieu de deux, à 90 % de leur forme. Descendre plus bas ne rapporte presque rien. La petite faim est donc un choix, la famine une erreur.
- **La cueillette garde au moins 75 %** de sa force, même en famine : c'est ce qui permet d'en sortir. Quatre cueilleurs relèvent un campement affamé.
- **Partir ou mourir** se compte à part (`hunger`), en jours sans repas ; un repas en efface deux. Qui mange au moins un repas sur trois n'y arrive jamais.
- **Le sac de l'explorateur** se remplit d'abord dans la réserve commune. Ce qui y manque se remplit aussi avec quatre cueilleurs : un repas par jour lui est laissé, pris sur la table de la maison, tant que personne ne mange trop peu. Avant, quatre cueilleurs rapportaient
  juste assez pour six, et le sac restait vide.
- **Disette et pénurie** (`HungerCauseCatalog.js`) disent pourquoi on a faim (pas d'argent, rien à acheter), le degré dit à quel point. Les deux s'affichent ensemble.
- **Tout le monde est concerné**, avec ou sans salaire. Le travail non payé (cueillir, bâtir) et l'impôt des fondateurs sont réduits du pourcentage du degré. Aux postes payés, on compte des personnes
  entières : l'équipe perd des bras certains jours, juste assez pour que la part perdue soit la bonne au fil des jours (`handsLost`). Un employé seul à 60 % manque quatre jours sur dix ; en famine, personne ne vient. La soif compte de
  même (`THIRST_STAGES`), et c'est le pire des deux qui pèse.
- **Le salaire reste dû** à qui manque de force (`employees.weakened`), à la différence d'un malade (`absentSources`) : couper la paie d'un affamé l'empêcherait d'acheter à manger. C'est l'entreprise qui perd, en produisant moins.
- **Le risque** : un marché ou un grenier dont les employés sont en famine s'arrête, et la famine s'aggrave. On en sort par la cueillette, qui garde 75 %, et par les départs.
- **Exception** : les fondateurs nommés à la banque centrale y restent, comme pour la maladie.

Vérifié par calcul sur les deux cartes, sur deux ans, quel que soit le mois de départ, avec des mois de 5, 10 et 30 jours : en Moyen, quatre cueilleurs nourrissent les six fondateurs en toute saison.

## L'eau (`MealCatalog.js`, `HouseMealPolicy.js`)

1. **Eau filtrée** : celle que la maison garde, livrée par la citerne. Elle sert aussi loin qu'elle va ; le reste du besoin se prend aux mares.
2. **Eau bouillie** : celle des mares, passée sur le feu de la maison, aussi loin que va son bois.
3. **Eau brute** : celle des mares, pour tout le monde. Personne n'a à aller la chercher et aucune distance ne compte.
4. **Jus** : ce que donnent les fruits et les légumes mangés (`juicePercent` dans les catalogues des biens), quand les mares sont à sec.

- **Un stock dans la maison, bu chaque jour** (`drunkDaily` dans `buildingEconomy.js`, `FeedHouses.js` ; serveur : `meals.rs`) : la citerne remplit la réserve jusqu'à un mois d'avance, sans passer par un marché. La maison
  ouvre les mètres cubes un par un ; ce qui reste de celui qui est entamé est sur sa table (`tap`). Avant, le besoin se jugeait une fois par mois, tout ou rien : une citerne ouverte le 3 ne servait qu'au mois suivant, et une maison
  servie à moitié ne buvait que de l'eau brute.
- **Deux lectures** : la carte du service dit combien d'habitants n'ont bu que de l'eau filtrée ; en la choisissant, la réserve se voit en mètres cubes, carré par carré ([STOCK_SQUARES.md](STOCK_SQUARES.md)).
- **Les fondateurs ne paient aucun service** (`paysServices: false` sur leur catégorie, `housePaysServices` ; serveur : `pays_services`) : eau, énergie, médecin... La ville paie tout le prix à l'entreprise, comme une subvention de
  100 %. Ils sont les seuls. La plupart n'ont aucune paie : sans cela la citerne ne leur livrait rien, et ils buvaient l'eau des mares à côté d'elle. Les autres maisons paient les leurs, et une maison sans argent n'a pas d'eau filtrée.
- **L'eau brute ne manque qu'en cas de sécheresse** : l'été d'une année désastreuse (`pondsDryIn` dans `ClimateCatalog.js`), annoncé en janvier par la dépêche de l'année. La citerne, qui puise dans le sol, coule encore.
- **Elle rend malade, mais ne retient aucune maison** : aucun niveau ne demande l'eau d'une citerne. La citerne évite les maladies, améliore la santé et protège de la sécheresse.
- **La soif pèse moins que la faim** (`THIRST_STAGES`) : 90 % de la forme après 5 jours, 70 % après 15, et un départ après 20 jours quand rien d'autre ne presse. Elle ne tue pas.
- **Pourquoi** : avant, ceux qui cueillaient rapportaient l'eau. Une maison où tout le monde avait un emploi n'avait donc plus rien à boire, et la réussite faisait partir les habitants.

Une **mare** a été posée sur les deux cartes, au milieu de l'île ; elle donne du poisson.

## Le feu (`CITIZEN_HEAT_BY_SEASON`, `HouseMealPolicy.js` ; serveur : `meals.rs`)

Chaque maison, tente comprise, allume un feu chaque jour. Les mêmes bûches chauffent et font bouillir l'eau.

- **Ce qu'une personne brûle par mois** : 0,25 bûche en hiver, 0,15 en automne, 0,10 le reste de l'année. Hors saison froide, seuls ceux qui n'ont pas d'eau filtrée en brûlent : la citerne économise du bois.
- **À la main** : la corvée de bois (`wood` dans `FREE_ACTIVITIES`, le poste `founder-wood` chez les fondateurs) est une activité à part de la cueillette. Chacun en chauffe deux (`PEOPLE_WARMED_BY_A_WOOD_GATHERER`) : de quoi
  commencer, jamais de quoi tenir une ville.
- **De vrais arbres** : un arbre donne dix bûches, à tous au même rendement, et quitte la carte une fois vidé, avec son gibier et ses pousses. Le ramassage ne touche que les arbres sauvages à portée, jamais ceux qu'un
  bâtiment a plantés. Une ville qui attend trop peut donc manquer de bois ; un bâtiment achète une parcelle de forêt dès qu'il compte sur moins d'un an de coupe. Le joueur a refusé le « bois mort » qui ne coûterait rien.
- **Le boisilleur livre lui-même** les maisons à 12 cases (`deliversToHouses` sur son entrée de producteur ; `deliver_own_output` dans `turn.rs`), avant que les marchés n'achètent. Une ville sans marché se chauffe donc.
  Les maisons paient à la livraison, à son prix de vente. Les marchés et l'entrepôt prennent le reste, pour les maisons plus lointaines et pour l'hiver. Règle écrite en Rust seulement.
- **La ville paie les bûches des fondateurs** (`cityPaidGoods` sur leur catégorie, `house_pays_for`), avec leurs services, à la fin du mois. La plupart n'ont aucune paie : sinon ils auraient froid à côté du boisilleur.
- **Une réserve pour l'hiver** : chaque maison garde quelques bûches d'avance, et le feu d'une vraie maison en brûle moins et protège mieux ([HOUSE_EQUIPMENT.md](HOUSE_EQUIPMENT.md)).
- **La partie commence en mars** (`FOUNDING_MONTH`, `TimeCalendar.js`) : six mois avant qu'il faille chauffer. À six, il faut manger, bâtir et fendre du bois ; commencer en janvier, c'était commencer dans le froid. La première
  dépêche dit tout de suite combien de bûches il faudra, et `winter-coming` le rappelle le 1er août à une ville qui n'a pas fait sa réserve.
- **Sans assez de feu** en automne ou en hiver, les jours de froid s'ajoutent (`fire.cold`) ; un jour bien chauffé en efface deux, et le printemps les efface tous.

## Les maladies de l'eau et du froid (`OutbreakCatalog.js`, `RunOutbreaks.js`)

| Cause | Risque par mois et par foyer | Maladie |
|---|---|---|
| Eau brute | 25 % | dysenterie : deux au lit cinq jours, une crise sur cinq tue |
| Eau bouillie | 3 % | la même |
| Eau filtrée | aucun | |
| 2 jours de froid | 60 % | rhume : trois malades travaillent à 60 %, trois jours |
| 5 jours de froid | 50 % | bronchite : deux au lit quatre jours |
| 10 jours de froid | 40 % | pneumonie : un au lit huit jours, une sur quatre tue |
| Bien chauffé, en automne et en hiver | selon le feu | rhume ou pneumonie ([HOUSE_EQUIPMENT.md](HOUSE_EQUIPMENT.md)) |

Un mort au plus par crise, le plus faible. Les fondateurs tombent malades mais n'en meurent pas. Ce sont des premières valeurs, à régler en jouant.

## Le château : le déconstruire ou le garder

Le premier choix de la partie, possible aussi n'importe quel jour après, depuis la fiche du château : **une ressource tout de suite, ou une ressource pour plus tard**. Le joueur peut revenir sur son choix : un château gardé se déconstruit quand on veut, et un château à déconstruire se garde **tant qu'aucun mur n'est tombé** (en cliquant dessus, pendant le chantier ou après l'avoir annulé). Les deux réponses ont des boutons identiques : l'écran ne pousse vers aucune. Chiffres : `CastleCatalog.js` et `castleRuin.js` (ce que contient chaque pan de mur) ; règle : `castle.rs`.

- **Déconstruire** ouvre un vrai chantier (`dismantling`), gratuit, tenu par les **fouilleurs** : un poste à part (`DIGGER_POST`), réservé aux **fondateurs**, de deux à six. Les bâtisseurs n'y vont jamais, et les autres chantiers
  n'attendent pas après lui : il n'a donc ni priorité ni place dans l'onglet « Chantiers ». Le poste n'existe que le temps des fouilles, fermé au départ comme celui de l'explorateur ; il se referme avec elles et chacun reprend ce qu'il faisait.
- **Il tombe en six paliers** (`CASTLE_STAGES`, `Stages` dans `sites.rs`). À deux, un palier est un mois de travail. Chacun donne un mois de vivres et d'eau à **toute la ville**, habitants venus ensuite compris, et ses
  murs laissent un tas de **pierre et de bois** (`Castle-Rubble`) que les autres chantiers prennent **avant** la nature, à n'importe quelle distance : ce qui est déjà taillé épargne les arbres.
- **Plus de bras, plus vite et davantage** : chaque fouilleur au-delà de deux accélère le travail et ajoute 20 % à tout ce que le palier donne, en proportion du travail fait ces jours-là. À six : deux mois de travail et
  10,8 mois de vivres. Le prix est ailleurs : pendant ce temps, ils ne cueillent pas, n'explorent pas et ne bâtissent rien d'autre, et le château ne nourrit personne avant son premier palier. Le joueur lit ces chiffres avant de choisir.
- **Les vivres s'ajoutent** : un palier atteint avant la fin du précédent prolonge la réserve (`spans`, `castle.rs`). Le grenier passe en dernier : on mange d'abord ce qu'on a cueilli, puis les paniers du marché.
  Sinon les marchés ne vendraient plus rien, et la première chaîne ne démarrerait pas.
- **Jamais les deux avantages** : rien n'est donné avant le premier palier, et c'est lui qui rend le choix définitif. Quand les vivres venaient dès la décision, il suffisait de n'y mettre personne, de manger six
  mois, puis de garder le château et son prestige.
- **Son eau est mauvaise** : dans **chaque maison** qui en boit, deux malades après un mois passé à en boire, puis deux autres après trois. Plus la ville est peuplée, plus il y a de malades, et hors du campement les plus faibles peuvent en mourir.
  Une maison qui n'a bu que de l'eau filtrée est épargnée. Ces jours-là sont fixés, pas tirés au sort : le tirage ordinaire de l'eau brute ne s'y ajoute pas.
- **Garder** le château en fait un **exploit** de la ville : 40 points d'un coup dans la barre « Exploits » du **prestige** (`FeatCatalog.js`, `is_kept`), de quoi tenir cet atout jusqu'au niveau 3. Voir [IMMIGRATION_AND_PRESTIGE.md](IMMIGRATION_AND_PRESTIGE.md). C'est un gain pour plus tard.
  Il vaut tant que le château est debout, même sans réponse du joueur, et cesse dès la décision de déconstruire. Le **tourisme**, annoncé au joueur, n'existe pas encore dans le jeu : c'est la prochaine étape.
- La décision et chaque palier sont des lignes informatives du journal (`info_castle_dismantled`, `info_castle_kept`, `info_castle_stage` avec ses jours de vivres), gardées par la purge ; rien d'autre ne les stocke, et la
  dernière décision l'emporte. Annuler le chantier garde les paliers atteints et perd le travail de celui qui est commencé. Ce que les écrans affichent vient du serveur, chaque jour (`castle_facts`, `hamletCastle.js`).

## Ce que le joueur en lit

- **Tutoriel** (`TutorialCatalog.js`) : fondateurs bâtisseurs (l'écran Travail y est expliqué), routes, citerne et bûches, que des fondateurs font tourner, grenier, qui attend ses commerçants, premières maisons, dépôt, champs, marché.
- **Dépêches des stades** (`src/composition/cityStages.js`) : premiers salaires, eau qui rend malade, première chaîne à lancer, foyers jaloux de leurs voisins, maison sans travail pour elle, salaires sans percepteur.
  Sauf la maladie, elles ne parlent qu'à une ville qui a encore des tentes.
- **Les moments clés** (même fichier), dans l'ordre où une ville les rencontre :

| Dépêche | Quand | Ce qu'elle ouvre |
|---|---|---|
| `castle-found` | Tout au début, là où le château abandonné se dresse : les fondateurs le trouvent, et le trésor dedans | |
| `castle-choice` | Juste après : déconstruire le château, ou le garder (ci-dessous) | |
| `castle-kept` | Le joueur le garde : du prestige, et un jour peut-être du tourisme | |
| `castle-water-illness` | Après un mois, puis trois mois passés à en boire : deux malades à chaque fois dans chaque maison qui boit son eau | |
| `castle-stores-low` | Un mois de vivres ou moins, et plus personne pour le déconstruire | Travail |
| `starting-fortune` | Avant le premier jour : partager le travail, les six métiers, deux façons de commencer | Travail |
| `winter-coming` | Le 1er août, si des maisons n'ont pas fait leur réserve de bois | Travail |
| `first-equipment` | La première vraie maison habitée : sa cheminée, et ce qu'elle peut acheter | |
| `first-fire` | Le premier incendie ([FIRES.md](FIRES.md)) | |
| `granary-needed` | Un champ et un marché qui emploie (hors tutoriel, qui a son étape `reserve`) : le mois où la récolte manquera, les deux prix, qui les champs servent d'abord | |
| `share-treasure` | Des habitants cueillent sans être payés et un foyer sans salaire commence à se plaindre : ce que coûterait la cueillette payée, et combien de mois le trésor tiendrait | Services |
| `chain-works` | Un champ, un grenier et un marché qui emploient, deux foyers salariés, mais la ville n'est pas encore stable : ce qui manque | Travail, Services |
| `stable-city` | La même chaîne, **et** une récolte rentrée, de quoi manger jusqu'à la prochaine vente, personne au degré « Faim » ou pire (fondateurs compris), personne qui veut partir ni qui soit parti depuis trois mois (`stabilityOf`) | Finances, Commerce, Taxes, Services, Bâtiments et ville |
| `first-trade` | Une première ville voisine se met à commercer (voir ci-dessous) ; la dépêche liste ce qui peut se vendre et s’acheter | Commerce, Douanes, Prix, Marché |
| `trade-opens` | D’autres villes s’y mettent plus tard | Commerce |
| `city-gains` | Ville stable, et un mois où elle a reçu plus qu'elle n'a dépensé | Économie, Salaires, Patrimoine |
| `first-statistics` | L'économie se mesure pour la première fois (`MINIMUM_MEASURED_MONTHS`, le premier jour de juin) : le PIB, la dette, et où lire l'IDH. Une ville qui a déjà plus de comptes, comme celle de départ, ne la reçoit pas | Économie |
| `first-bank` | Une banque est debout | Banque centrale |
| `treasury-melting` | Moins de 4 mois de trésor au rythme du dernier mois (une fois par an) | Finances, Services, Commerce |
| `idle-hands` | 30 % de sans-emploi ou plus, une fois le marché bâti (une fois par an) | Services |

  La petite faim (90 % de la forme) n'empêche pas la ville d'être stable : c'est un choix du joueur. La stabilité se juge le premier jour d'un mois. La réserve compte les maisons, les marchés et les greniers, et ne nourrit que
  ceux que la cueillette ne nourrit pas. Avant, une chaîne qui avait ses bras suffisait : la ville était dite stable des mois avant sa première récolte, et la famine suivait, puisque l'embauche passe avant la cueillette.
- **Les écrans s'ouvrent peu à peu** (`openScreens.js`) : au début, seuls Rapport, Travail et Archives s'ouvrent. Les autres boutons sont grisés : le joueur voit ce qui viendra, et un appui lui dit qu'une dépêche préviendra. Un écran s'ouvre le jour où une dépêche le nomme, par une ligne `> finances : Ce qui entre, ce qui sort`.
  Il n'y a donc pas de liste de stades à tenir à côté des textes. Rien n'est gardé en plus : ce qui est ouvert se lit dans les dépêches de la partie. Tout est ouvert dans la ville de départ, dans l'éditeur, et pour
  qui coupe l'accompagnement.
- **Les groupes de dépêches** (`NewsCategoryCatalog.js`) : Accompagnement, Alertes, Vie de la ville, Villes voisines, chacun avec son icône dans le coin de la dépêche. Le joueur les coupe un par un (Paramètres,
  « Notifications en jeu », réglage de l'appareil). Une dépêche coupée est écrite quand même et va droit aux archives, sauf celle qui attend une réponse (un don). Le tutoriel ne se coupe pas.
- **Les cercles d'alerte** (`AlertCircles.js`, règles dans `AlertBoard.js`) : ce que la ville a à dire sans interrompre, en haut au milieu, sous les besoins et les niveaux de la ville. Un cercle par sorte, avec son nombre ; il bondit une seule fois, en arrivant ou quand son
  nombre grandit. Celui qu'il faut lire vite (`pressing` : bâtiment perdu, faillite, dettes, risque d'effondrement, chantier sans bâtisseurs, dépêche d'alerte) **pulse** jusqu'à ce que le joueur l'ouvre, et un événement de cette sorte ne part pas avant d'être lu. Un **problème** (sans route, sans travailleurs, stock plein, loyers dus…, `buildingProblems.js`, `reminderCatalog.js`) garde son anneau plein et reste jusqu'à ce qu'il soit résolu. Un **événement**
  (`CityEventCatalog.js` : arrivées, départs, bâtiment perdu, faillite…) vide son anneau en une minute, sauf en pause, puis se retrouve dans les Archives, onglet Événements (table `cityEvents`). Une
  dépêche qui revient chaque mois est un cercle elle aussi. Les événements ordinaires se coupent dans les Paramètres. **Il n'y a plus de toast** : une réponse à un geste du joueur (un refus), une erreur ou un conseil est un cercle aussi
  (`playerMessages.js`), sur une rangée à part, sous ceux de la ville et au-dessus des panneaux. **Rien n'est dit de ce que le joueur voit déjà**, filtres ou non : un chantier terminé (`circle: false`, il n'est que dans les
  Archives), une maison posée, un prêt signé sur sa fiche. Les icônes sur les bâtiments, qu'un filtre peut cacher, gardent leur cercle. La faim et le Trésor vide n'ont pas
  de cercle : leurs dépêches les disent.
  **Ils font la queue** : quatre cercles au plus sur un téléphone, six ailleurs, et « +3 » dit combien attendent. D'abord ceux qu'il faut lire vite, puis les plus récents. Un cercle lu laisse sa place au suivant, jusqu'au
  dernier ; un problème lu mais pas résolu repasse derrière tous ceux qui n'ont pas été lus. Le temps d'un événement qui attend ne s'écoule pas : rien ne part sans avoir été montré.
- **Les Archives** (`ArchivesPanel.js`) ont leur bouton dans la colonne de droite, sous celui du panneau administrateur : les dépêches déjà lues et les événements de la ville. Elles étaient une section de ce panneau, trop chargé.
- **Stock, produit, besoin, consommé** (`goodsTable.js`, `DescribeGoodsFlows.js`) : sous chaque besoin de la ville, sur les douze derniers mois joués ; sur la fiche d'une maison, pour la veille. Les aliments se comptent en repas,
  l'eau en mètres cubes, le feu en bûches. Le serveur raconte chaque jour ces chiffres en une ligne du registre (`goods_day`, `goods_day.rs`) ; l'écran les additionne et ne recalcule aucune règle. L'eau se lit par façon de la
  boire : un tiret remplace ce qui n'a pas de sens (l'eau brute n'est ni gardée ni produite).
- **Les habitants d'une maison** (`HouseholdPresencePolicy.js`) : présents, en voyage, en congé, au travail, sans emploi. Chacun n'est compté qu'une fois, dans cet ordre de priorité. Seul un décès ou un vrai départ libère une place.
- **Onglet Ressources naturelles** (`natureRow.js`, `NatureUsePolicy.js`) : chaque ligne dit, au survol ou au toucher, ce qu'il reste, ce que la ville prend par an (industrie, maisons), combien de temps le reste dure, et ce qu'il y avait au
  début de la partie (`natureAtStart`, sur la ligne du hameau : gardé par les sauvegardes, effacé avec la partie). L'industrie est comptée tous postes pourvus. Le bois des bûches n'est compté que dans les maisons, pas en plus chez le boisilleur.
- **« Bois bientôt épuisé »** : un cercle quand la carte tient moins longtemps que ce qu'un arbre planté met à pousser. La durée restante se lit aussi sous le chauffage de la ville.
- **Écran Approvisionnement, onglet Cycles** : une pastille par saison (ce qui a été chassé et cueilli, et pourquoi rien ne l'a été) et une par sorte de champ, grisée tant qu'il n'y en a pas, avec ses mois de pousse, de
  récolte et de vente.

## Quand une ville voisine commence à commercer (`TRADE_OPENING`, `TradeOpeningPolicy.js`, `trade_opening.rs`)

Personne ne commerce avec une ville qui vient de naître. Le premier jour de chaque mois, chaque ville voisine ouvre sa relation si les trois conditions sont réunies :

- **deux foyers de commerçants** habités, tentes comprises ;
- un **entrepôt commercial** debout ;
- **de quoi échanger avec elle** : un surplus qu'elle achète, ou un manque qu'elle comble.

Un **surplus** : au moins 10 unités en réserve, une fois mis de côté trois mois de ce que les habitants consomment. Un surplus passé compte aussi : les collectes des douze derniers mois, moins douze mois de consommation. Un
**manque** : moins d'un mois de ce que les habitants consomment, ou un atelier debout qui ne trouve pas ce qu'il lui faut (du charbon pour une centrale). Sous la tente, on mange, on boit et on fait du feu : les autres besoins (objets,
éclairage) viennent avec les vraies maisons.

Une relation ouverte le reste. Tant qu'elle ne l'est pas, la fiche de la ville (section Commerce) dit ce qui manque. Des commerçants sous tente suffisent pour que la relation s'ouvre, mais le métier « Négoce », qui fait
tourner l'entrepôt, vient avec leur première vraie maison : la dépêche le dit. Le don d'une ville et les prêts des villes partenaires demandent une relation ouverte, donc ces mêmes conditions.

## L'historique des saisons (`foodSeasons`, `FoodSeasonPolicy.js`)

Une ligne par hameau et par saison, complétée une fois par jour côté joueur, après la journée, que ce soit le navigateur ou le serveur qui l'ait calculée. Un hiver à cheval sur deux années est une seule saison. Les
causes d'une mauvaise saison sont comptées en jours : `nobody` (personne ne cueille), `nothing` (la nature n'a plus rien), `short` (trop peu de monde), `sick` (des malades). Une nouvelle cause (sécheresse, feu,
maisons qui effraient le gibier) s'ajoute là, et ses mots dans `FoodCyclesView.js`. Ce que donne une récolte est écrit sur le champ par celui qui la calcule (`harvestWork.gave`).
