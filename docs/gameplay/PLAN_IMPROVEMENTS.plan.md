# Plan d'amélioration

**Statut :** liste ouverte, à enrichir. Les n° 2 et 4 sont codées.

Chaque amélioration a sa section : le constat, ce qu'on veut, ce que cela touche, ce qui reste à décider. Une fois codée, ses choix et leurs raisons passent dans un document durable et sa section
se réduit à un lien.

| N° | Amélioration | État |
|---|---|---|
| 1 | [Compter dans le PIB ce que les habitants produisent pour eux-mêmes](#1-compter-dans-le-pib-ce-que-les-habitants-produisent-pour-eux-mêmes) | décidé, pas codé |
| 2 | [Les fondateurs tiennent les métiers de la tente](#2-les-fondateurs-tiennent-les-métiers-de-la-tente) | codé le 2026-12-31, pas encore joué |
| 3 | [Des cartes faciles, moyennes ou difficiles](#3-des-cartes-faciles-moyennes-ou-difficiles) | plus tard, pas à ce stade |
| 4 | [Des stocks en carrés partout, et le choix de leur source](#4-des-stocks-en-carrés-partout-et-le-choix-de-leur-source) | codé le 2026-12-31, pas encore joué |

## 1. Compter dans le PIB ce que les habitants produisent pour eux-mêmes

### 1.1 Le constat

Au premier rapport des statisticiens (juin de l'an 1, 6 habitants), le PIB est de **-88 € par an**, soit -14,67 € par habitant. C'est environ -44 € sur 6 mois, ramenés à une année.

- **Dans la réalité**, un PIB annuel négatif est possible en théorie, mais on n'en connaît pas pour un pays. Une entreprise ou un secteur peut avoir une valeur ajoutée négative, pas une
  économie entière. Le « PIB négatif » des informations est une **croissance** négative.
- **Dans le jeu**, la formule est la bonne (`domesticProductOf`, `HamletEconomyPolicy.js`) : la valeur ajoutée des entreprises, plus les salaires de l'administration. Mais elle ne lit que le journal, donc
  ce qui est payé. Au début, presque rien n'est vendu, et les entreprises ont déjà des charges.
- **Ce qui manque** : la vraie comptabilité nationale compte aussi les biens que les ménages produisent pour eux-mêmes, dont la cueillette, la chasse, la pêche et la construction de leur logement.

### 1.2 Ce qu'on veut

PIB = valeur ajoutée des entreprises + salaires de l'administration + **produit par les habitants pour eux-mêmes**.

| Production non payée | Quantité | Prix |
|---|---|---|
| Cueillette, chasse, pêche | les repas sauvages **mangés** (ce qui pourrit n'a servi à personne) | un prix de référence fixe du catalogue |
| Chantiers des bénévoles | les points de travail donnés pour rien | ce que l'entreprise de construction aurait facturé |

- **Une ligne à part** dans le panneau Économie, pour voir d'où vient le PIB.
- **Aucune écriture au journal** : aucun argent ne bouge. Ni la trésorerie, ni un bilan ne changent.
- **Pas de plancher à zéro** : une vraie crise peut encore donner un PIB négatif, et le joueur doit le voir.

### 1.3 Comment

- **Garder les quantités, pas les euros.** La table d'une maison (`mealTable`) ne retient que le dernier jour : il faut donc noter chaque jour les repas sauvages mangés et les points de travail bénévoles,
  additionnés par hameau et par mois. Le montant se calcule à la lecture.
- **Où** : dans la base de la partie, pour que ces quantités partent avec elle et entrent dans ses sauvegardes.
- **Les repas** : `mealsOfLastDay` (`HouseMealPolicy.js`) sépare déjà les repas sauvages de ceux du marché.
- **Les chantiers** : un chantier note déjà `companyWork`, les points donnés par les entreprises et facturés à la ville. Le reste du travail fait est bénévole.
- **Le prix d'un repas** : le catalogue a déjà des prix de référence au détail (`unitPriceAtStage('distributor', …)`), qui servent à la PPA. Les reprendre évite d'inventer un second prix.
- **Une seule définition du PIB** : le chiffre du jour, l'historique et la note de crédit doivent lire la même somme.
- **Le serveur Rust** joue aussi les repas et les chantiers : vérifier que les quantités sont notées de la même façon quand c'est lui qui joue le jour.

### 1.4 Ce que cela change ailleurs

- **Niveau d'économie de la ville** (`cityLevels.js`) : il se lit sur le PIB par habitant, et monterait donc plus tôt. Ses seuils sont à revoir.
- **Note de crédit** (`SovereignRatingPolicy.js`) : la dette pèserait moins face à un PIB plus grand.
- **IDH** : son revenu vient du PIB en PPA. Il ne change qu'une fois un marché ouvert, car la PPA l'attend.
- **PNB** : il part du PIB, et monte d'autant.
- **Historique et comparaison entre hameaux** (`ProductHistoryPolicy.js`) : les mois passés ont besoin de leurs quantités, y compris ceux d'une année purgée.
- **Textes** : l'aide `economy.gdp` et `economy.gdpOrigin` (« la somme de deux parts »), la dépêche `first-statistics`, et `PRODUCT_HISTORY.md`.

**Pas de double compte avec la cueillette payée** : l'aide versée par le Trésor est un transfert (65741), que le PIB ne compte pas. Un repas cueilli compte donc pareil, payé ou non.

### 1.5 Décidé

1. **Le prix d'un repas cueilli** : le prix de référence au détail d'un repas de base, le même pour tous les aliments sauvages.
2. **Les chantiers bénévoles** : comptés en même temps que la cueillette. Un mois de gros chantier fera monter le PIB, comme dans la réalité.
3. **La note de crédit** : le même PIB partout. À savoir : cette production ne rapporte pas d'impôt, donc elle n'aide pas la ville à rembourser.

### 1.6 Tests

Peu, et seulement l'essentiel :
- des repas cueillis et aucune vente donnent un PIB positif ;
- la trésorerie et les bilans ne bougent pas ;
- le PIB du jour et le dernier point de l'historique restent d'accord pour les mêmes mois.

## 2. Les fondateurs tiennent les métiers de la tente

**Codé le 2026-12-31**, côté JS et côté serveur Rust, pas encore joué. Les règles et leurs raisons sont dans [FIRST_STAGES.md](FIRST_STAGES.md) : les postes des fondateurs, la réserve commune du grenier, ce que rapporte un
cueilleur selon la difficulté.

À surveiller en jouant :
- la nourriture sauvage autour du camp suffit-elle pour un surplus en toute saison ?
- le jour où des habitants remplacent les fondateurs, les charges des entreprises montent d'un coup ;
- ouvrir les 6 postes du grenier aux commerçants avant le marché leur ôte leur cueillette.

## 3. Des cartes faciles, moyennes ou difficiles

**Plus tard, pas à ce stade.** Les cartes seront repensées, et chacune sera elle-même réputée facile, moyenne ou difficile.

- **Lien avec le §2** : la difficulté de la partie dit ce que rapporte un cueilleur, celle de la carte dirait ce que la nature offre autour du camp. Les deux s'ajouteront.
- **D'ici là**, l'amélioration 2 se règle sur les cartes actuelles et ne prévoit rien pour celles-ci.
- **À décider le moment venu** : ce qui rend une carte difficile (nourriture sauvage, eau, bois et pierre, place pour bâtir), et si le joueur choisit la carte et la difficulté séparément.

## 4. Des stocks en carrés partout, et le choix de leur source

Codé, pas encore joué. Règles et raisons : [Les stocks en carrés](STOCK_SQUARES.md).

**À régler en jouant** : les 3 mois de matières, les 6 mois de produits finis avant l'arrêt d'un atelier, et le crédit fournisseur des producteurs (3 mois).
