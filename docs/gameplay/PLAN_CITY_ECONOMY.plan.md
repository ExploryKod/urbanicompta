# Plan — une ville qui peut vivre avec peu d'aides

Écrit le 2026-12-29. Question de départ : la ville a-t-elle assez de débouchés pour n'utiliser que les aides qu'il faut, ou vit-elle un déficit éternel ?

## Ce qui a été mesuré

Source : quatre règlements mensuels de la ville de départ (66 habitants, difficulté facile), enregistrés le 2026-12-27 (`tests/parity/reference/prefab-months.json`). C'est court et antérieur aux changements des
28 et 29 décembre : des ordres de grandeur, pas des chiffres à régler au centime.

**Deux équilibres à ne pas confondre** :

- **celui de l'État** : ses recettes moins ses dépenses. Une aide lui coûte, mais l'argent reste en ville ;
- **celui de la ville entière** (État, habitants, entreprises) : ce qui entre de l'étranger moins ce qui sort pour de bon. C'est lui qui dit si la ville peut vivre.

La ville entière perdait environ **300 € par mois** :

| Fuite | Par mois |
|---|---|
| Commerce : 180 € d'achats à l'étranger, 31 € de ventes | −149 € |
| Entretien des routes pavées, payé à personne | −116 € |
| Autre entretien, payé à personne | −38 € |

- **Les aides ne sont pas la fuite** : loyers et chômage (environ 180 € par mois) restent en ville.
- **L'État** perd environ 146 € par mois hors impôts annuels. La taxe d'habitation le sauve, mais elle prend près des trois quarts du revenu annuel des habitants au taux facile (40 %), presque la moitié au taux
  normal (25 %). Elle a été payée sur leur épargne, donc elle ne peut pas se répéter.
- **La demande étrangère suffit** : jusqu'à 8 600 € par mois pour les neuf villes, surtout des biens avancés. Un bûcheron rapporte environ 22 € par mois pour 10 € de coût salarial.

## 1. L'entretien fait travailler la ville — *codé le 2026-12-29, pas encore joué*

- Le **dépôt de chantier** entretient les bâtiments de la ville : chacun de ses ouvriers présents en entretient pour `YARD_UPKEEP.eurosPerWorker` € par mois (15, `ConstructionSiteCatalog.js`), et le dépôt encaisse cette
  somme (`upkeep_revenue`, 704), une ligne par dépôt et par mois.
- L'entretien **ouvre des postes** au dépôt, en plus de ceux des chantiers. Sans cela l'argent aurait dormi dans sa caisse au lieu de devenir des salaires.
- Ce que le dépôt ne peut pas faire, faute de bras, est confié comme avant à des **artisans de l'extérieur** : cet argent quitte la ville. Une ville sans dépôt n'est donc pas bloquée, elle s'appauvrit.
- 15 € par ouvrier : au-dessus des 10 € que coûte un artisan (8 € et 25 % de cotisations), pour que le dépôt paie aussi son loyer.
- Qui paie l'entretien n'a pas changé, ni ce qui arrive quand il n'est pas payé : le bâtiment s'use.
- Règle : `DepotStaffingPolicy.js` et `SettleProducerCharges.js`, `depots.rs` et `producer.rs`.

## 2. Les biens d'atelier s'exportent — *codé le 2026-12-29, pas encore joué*

- Les voisins voulaient des pots, des amphores, de l'huile et des meubles (environ 1 400 € par mois au plus), mais aucun négociant ne les vendait. Ils ont maintenant leur accord d'export : `dealPotExport`,
  `dealAmphoraExport`, `dealOil`, `dealFurniture`.
- Ce sont des ateliers simples : ils ouvrent l'export plus tôt que les biens décorés.
- **À vérifier en jouant** : combien d'accords une maison de négociants prépare par mois. Si c'est trop peu, c'est elle qui limite les exportations, et non la demande.

- **À savoir** : la satisfaction d'un partenaire est tenue bien par bien. Un bien qu'il demande et qu'on ne lui livre jamais refroidit donc avec le temps : le jour où on commence à le fabriquer, il en commande
  moins et le paie moins cher. La relation, elle, n'est pas rompue pour cela. À revoir si un bien jamais produit ne devait pas refroidir.

## 3. Alléger la taxe d'habitation — *codé le 2026-12-29, pas encore joué*

- Taux par défaut : **8 %** de la valeur locative au lieu de 25 % ; facile 10 % (40 % avant), difficile 5 % (15 %), extrême 2 % (5 %). Environ deux mois des revenus mesurés, au lieu de la moitié ou des trois quarts de l'année.
- **Ce que cela coûte à l'État** : dans la ville de départ en facile, 675 € par an au lieu de 2 700 €, soit environ 170 € de moins par mois. Avec les dépenses mesurées, l'État perdrait alors environ 90 € par mois. La
  ville entière, elle, n'y perd rien : l'argent reste chez les habitants.
- **À régler en jouant** : les foyers gardent plus d'argent, donc l'aide au logement (100 % du loyer au départ, environ 60 € par mois) est la première aide à baisser. Sinon, remonter la taxe.
- Voir `RENTAL_VALUE_AND_HOUSING_TAX.md`, `FiscalRateCatalog.js` et `DifficultyPresetCatalog.js`.

## 4. Corriger les prix de la mine — *codé le 2026-12-29, pas encore joué*

- Fer, pierre et or étaient chacun vendus comme s'ils portaient tout le salaire des mineurs. Une mine vendait environ 220 € par mois pour 41 € de salaires.
- Un producteur de plusieurs biens partage maintenant ses salaires et son entretien entre eux, **selon ce que vaut la production du mois** aux valeurs de base du catalogue (`costShareOf`, `cost_share` en Rust). À parts
  égales, la pierre aurait payé autant que l'or.
- Prix de référence : pierre 6,19 → **0,80 €**, fer 12,37 → **2,69 €**, or 24,76 → **16,14 €**. Seule la mine est concernée. Ce qui est fait d'or coûte donc moins cher aussi.

## 5. Montrer ce qui entre et sort de la ville — *codé le 2026-12-29, pas encore joué*

- **Bulle du budget** (à côté du Trésor) : venu de l'extérieur, parti à l'extérieur, solde de la ville, sur les mêmes douze mois que le budget.
- **Économie, onglet Commerce extérieur** : le détail par mois ou par année, avec son « ? ».
- Règle : `ExternalBalancePolicy.js`, une somme de lignes du journal, jamais un second compteur. Un paiement entre deux comptes de la ville s'annule ; ce qui reste est venu de l'extérieur ou y est parti. Les prêts de villes
  partenaires sont à part : un prêt n'est pas un gain. Un type d'écriture sans contrepartie qui n'est rangé nulle part empêche le jeu de démarrer.
- Le test vérifie sur la ville de départ que ce bilan explique tout son argent au centime, hors dotation de départ.

## Pour reprendre

1. Jouer quelques mois avec un dépôt et un atelier de pots, et regarder l'emploi au dépôt et les premières ventes.
2. **Simulations de la ville de départ** (`tests/parity/prefabMonth*.test.js`, plusieurs minutes chacune) : non rejouées. Leurs enregistrements datent du 2026-12-27, et les tests Rust
   `prefab_month` et `prefab_months` qui les rejouaient sont retirés depuis le 2027-01-01. À faire avant une mise en ligne, avec l'accord du joueur.
3. Refaire la mesure de la fuite, sur ces nouveaux enregistrements ou dans l'onglet Commerce extérieur, la comparer au tableau du haut, puis régler les chiffres : 15 € d'entretien par ouvrier, taux de la taxe, aide au logement.

## Limites connues

- L'entretien des routes est encore écrit au compte des aides aux ménages (`subsidy_housing`, 65741) et compté sous « Entretien des maisons » au tableau des aides. Il lui faudrait son propre type.
- Le dépôt touche l'argent à la fin du règlement : il paie ses salaires du mois suivant avec.
