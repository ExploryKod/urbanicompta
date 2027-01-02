# De la tente à la maison

Construit le 2026-12-26. Ce document explique la règle et ses raisons ; le plan d'origine, avec ce qui a été décidé par le joueur, est dans `TENTS_AND_HOUSES.plan.md`. Les chiffres vivent dans
`HousingFinanceCatalog.js`, `FiscalRateCatalog.js` (réglages de départ), `ConstructionSiteCatalog.js` et `ImmigrationCatalog.js`. Ce sont de premières valeurs, calculées et pas encore jouées.

## En une phrase

**Une tente est gratuite, une vraie maison se paie** : pour chaque foyer, le joueur décide s'il loue ou s'il achète, avec l'argent de qui, et avec quel risque. Rien ne se décide tout seul.

## La tente

- C'est une maison de **niveau 0** (`TENT_LEVEL`), bâtie par les fondateurs, habitée tout de suite, pour les trois catégories.
- Elle n'ouvre que les métiers indispensables. On y est plus fragile, et elle compte contre le prestige (`realHomes`).
- Ni loyer, ni taxe d'habitation, ni coopérative, ni niveau 2. Y vivre ne fait jamais partir personne : sans argent, une tente reste une tente, et le jeu continue.

## La vraie maison

Son commerce ne tourne que si quelqu'un y habite (`hasMakers`, `houseLevel.js`) : vide, elle n'achète, ne fabrique et ne transforme rien. Ce qu'elle avait commencé attend les habitants suivants.

- Un chantier de professionnels prend la **place** de la tente (`replaces`) ; les habitants y restent jusqu'à la livraison. Il coûte environ 218 € : 40 € de terrain, versés à la ville, et 178 € de travaux.
- Le chantier dit **qui paie** (`payer`, `null` : la ville) et la part de la ville (`subsidyPercent`), figés à la commande. Il est facturé jour après jour.

### Les planches : bûcheron, scierie, bâtisseurs

Une vraie maison demande **6 planches et 2 pierres** (`SITE_KINDS.house.goods`) ; une tente ne demande rien. Une planche ne se ramasse pas dans la nature : il faut la faire (`TIMBER_CHAIN`).

- **Deux bois, deux métiers.** Le **bûcheron** (`Lumberjack-Industry`) abat des troncs, le « bois brut » (`wood`) des chantiers, de la scierie et de l'export. Le **boisilleur** (`Lumberjack`) fait le
  « bois de chauffage » (`firewood`), que seules les maisons brûlent. Avant, un seul bien servait à tout : l'hiver et les chantiers se disputaient la même bûche sans que le joueur puisse le voir.
- **La scierie** (`Sawmill`) tire deux planches d'un tronc : 10 troncs, 20 planches par mois, soit trois maisons. Un bûcheron suffit à la nourrir. Elle a deux clients : les
  chantiers, et l'atelier de meubles, qui prend 10 planches pour 10 meubles et les lui achète sur place ou à l'entrepôt. Rien n'est réservé aux chantiers : si les meubles prennent tout, il faut une seconde scierie.
- **La chaîne existe dès la tente.** Bûcheron, scierie et boisilleur sont des lieux de travail de niveau 0, que les fondateurs peuvent bâtir. Leurs trois métiers, Bûcheron (`bucheronnage`), Boisilleur
  (`boisillage`) et Travail du bois pour la scierie (`travail-du-bois`), sont connus des artisans dès la tente ; les fondateurs n'ont que les deux premiers. S'il fallait une maison de niveau 1 pour l'apprendre, il faudrait des planches pour savoir faire des planches.
- **Sans entrepôt.** La scierie achète ses troncs au bûcheron, et le chantier ses planches à la scierie, au vendeur le plus proche, entrepôt compris (`buysFromProducers` sur l'entrée d'une recette,
  `HubServing.listSellers`). L'entrepôt demande une maison de niveau 1 : l'exiger bloquerait la première. C'est aussi moins cher, comme le circuit court de la nourriture. Le bûcheron garde ses priorités de clients.
- **Le prix d'une planche** part de celui du bûcheron tant qu'aucun entrepôt ne vend de troncs, puis de celui de l'entrepôt (`PriceBook`). Une ville sans scierie peut aussi attendre : on vit longtemps sous la tente.
- **Une maison a une cheminée**, et ses habitants peuvent l'équiper ; une tente n'a que son feu dehors ([HOUSE_EQUIPMENT.md](HOUSE_EQUIPMENT.md)).
- **Le confort attend les murs.** Sous une tente, on mange, on boit et on fait du feu ; les objets et l'éclairage sont des besoins de vraie maison (`needsWalls` sur le besoin, `hasNeed` dans `houseLevel.js`, `demand_of` côté
  serveur). Une tente n'en achète donc pas et sa fiche ne les montre pas. Le boisilleur sert dès le premier jour ([FIRST_STAGES.md](FIRST_STAGES.md), « Le feu ») : le tutoriel l'ouvre avec la citerne, et la dépêche
  `homes-without-firewood` le rappelle.

| Qui paie | Propriétaire | Le risque |
|---|---|---|
| La SCI, avec un capital de la ville ; le foyer **loue** | la SCI | l'apport ne revient pas au Trésor |
| La SCI, avec ses bénéfices gardés ; le foyer **loue** | la SCI | aucun pour la ville ; les fondateurs vivent avec moins |
| Les habitants, avec un **prêt de la ville** | les habitants | trois mensualités manquées : habitants et argent perdus |
| Les habitants, avec un **prêt de la banque** | les habitants | les habitants partent ; c'est la banque qui perd l'argent |
| Les habitants, **comptant** | les habitants | aucun : la ville a touché le prix avant de bâtir |
| Des arrivants riches | eux | ils partent avec leur fortune si la ville déçoit |

**À qui est une maison** se lit dans le journal (`info_house_title`, `HouseTitlePolicy.js`) : sans titre, elle est à la SCI. Une maison revenue à la ville loge ses habitants sans loyer jusqu'à ce qu'elle soit cédée.

## Les quatre chemins

Les conditions sont calculées une seule fois (`HomeOfferPolicy.js`, `HousingLoanOfferPolicy.js`) : l'écran montre celles que l'ordre vérifie. Un chemin fermé reste visible, avec ce qui manque, pour que le joueur attende en
connaissance de cause. Le revenu retenu est le **plus faible** des derniers mois : un seul bon mois n'engage personne.

- **Louer** : un revenu de `RENT_INCOME_MULTIPLE` fois le loyer, et un **dépôt de garantie** de `RENT_DEPOSIT_MONTHS` loyers. La SCI doit avoir de quoi bâtir ; sinon un bouton ouvre la somme à lui apporter. Le dépôt est une
  dette de la SCI (1655, 2755 côté foyer) : il est rendu au départ, moins les loyers dus. Un groupe qui arrive dans une maison vide de la SCI laisse aussi le sien, autant que son argent le permet.
- **Prêt de la ville** : voir plus bas.
- **Prêt de la banque** : plus long, plus cher (taux directeur et `HOUSE_LOAN_SPREAD`), et la banque regarde son capital et ses réserves comme pour tout prêt. Elle porte la perte ; la ville récupère les murs. Une banque qui ferme
  solde ses prêts : la maison revient alors à la ville.
- **Comptant** : le foyer garde `CASH_PURCHASE_KEPT_MONTHS` mois de revenu. Pour une maison à bâtir, c'est une **vente sur plan** : la ville touche le prix, puis paie le chantier. Chantier abandonné, prix rendu.

Un locataire peut racheter la maison où il vit, par les trois mêmes moyens, s'il ne doit aucun loyer.

## Le prêt de la ville

- L'**enveloppe** (`mortgageFund`) est un réglage. Ce qui en est prêté se déduit du journal (2748, et 6542 pour les pertes). La part pas encore prêtée est retirée de ce que la ville peut dépenser : le HUD montre
  l'argent **disponible**, et le résumé du budget dit ce qui est bloqué.
- Un groupe signe s'il a touché un salaire deux mois de suite et si la mensualité ne dépasse pas la part de son revenu que le joueur fixe (`HousingLoanOfferPolicy.js`).
- La mensualité est payée en entier ou pas du tout. **Trois manquées de suite** : tout le foyer part (`mortgageUnpaid`), son argent rembourse ce qu'il peut, la ville perd le reste et récupère la maison vide.
- Le joueur peut reporter trois mensualités : le prêt dure plus longtemps.
- **Le cercle dangereux est voulu** : des impayés font partir des habitants, donc des impôts et des ventes, donc des emplois. L'écran dit ce que coûte l'argent de la ville, combien de prêts sont en retard et combien
  d'emprunteurs n'ont qu'un salaire, pour que ce soit un risque pris et non subi.

## La SCI

- L'apport de la ville est une **participation** (`company_capital_paid`, aucune part), pour ne garder qu'une forme simple à expliquer.
- Elle garde la part de bénéfice que le joueur fixe (`ownerRetentionRate`), 0 % au départ.
- « Chercher des locataires » : quelqu'un sans emploi part comme un explorateur, payé par elle (`tenant_search_pay`), pour **une** maison précise (`expedition.placeId`), avec les repas du sac de sa maison d'abord. Il part aussitôt : c'est déjà un ordre du joueur.

## Les arrivants riches

Des riches sont un **pari sur la ville** : ils paient tout eux-mêmes, mais exigent un niveau de vie et un métier.

- **Ils viennent** à partir du prestige 4, un groupe sur dix, puis sept, puis quatre (`wealthyEvery`), et seulement s'il existe une **vraie maison vide** où tout est réuni pour atteindre vite le niveau 3
  (`WealthyHomePolicy.js`). Sinon, c'est un groupe ordinaire qui vient. Une maison vide ne consomme rien et ne dit donc pas si elle serait bien servie : la route et l'entrepôt se lisent sur elle, les besoins et les
  services aussi chez les voisins habités, à 8 cases au plus.
- **Ils achètent** la maison comptant, à la SCI ou à la ville. Leur fortune (`immigration_fortune`) vient de l'étranger et passe par la banque centrale.
- **Ils refusent les basses besognes** : seuls les métiers ouverts par une maison de niveau 3 leur conviennent (`wouldWorkAs`). En attendant, ils vivent de leur fortune : ni chômage, ni cueillette, ni chantier, et ils ne
  comptent pas comme chômeurs. Une maison qui redescend perd ces métiers, comme toute maison.
- **Déçus, ils repartent tous** avec ce qui leur reste (cause `disappointed`) : six mois sans atteindre le niveau 3, ou six mois à ce niveau sans que l'un d'eux ait un métier, ou dès que la fortune passe sous 100 € sans
  métier. Le compte (`awaiting`) repart quand l'attente change. Leur maison revient à la ville.
- Personne d'autre ne s'installe chez eux : à six, leur maison ne dépasse pas le niveau 3.

**Pourquoi** : une première version les laissait vivre sans rien faire tant que la fortune durait. Ils n'apportaient alors aucun choix au joueur.

## Où c'est

- Écran : Administrateur, « Maisons et SCI » (`admin/housing/`) : un plan de la ville avec ses seules maisons, une couleur par statut, puis une carte par maison (`housing/homesPlan.js`). Un clic remplace le plan par la fiche de la
  maison : « Où ils en sont », puis « Décider » (`houseFileModel.js` pour les mots et les chiffres, `houseFileView.js` pour le dessin). Le bouton « Vraie maison » ou « Logement » d'une fiche sur la carte ouvre la même.
  Tout passe par `housingDesk.js`.
- On part de **chaque maison**, et non de la SCI ou des prêts : l'ancien écran par caisse obligeait à deviner à qui servait l'argent.
- Le passé d'une maison (arrivée, bail, prêt, incidents) se lit dans le journal (`HouseStoryPolicy.js`), rien n'est stocké.
- Dépêches de guidage : `housingGuidance.js`, chacune une fois.
- Le joueur commande dans le navigateur (JS seul). Ce qui se joue tout seul existe des deux côtés : `sites.rs`, `mortgages.rs`, `immigration.rs`, comparés par les scénarios `sites`, `town`, `producer` et `ledger`.

## Limites à lever

- La SCI ne reçoit de la ville ni prêt ni capital avec dividende.
- Les ordres du joueur (louer, prêter, acheter) vivent encore dans le navigateur, comme ses autres actions.
