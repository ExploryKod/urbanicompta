# Plan : un calendrier par hameau

**Statut :** codé le 31 décembre 2026, sauf l'ouverture des hameaux (D4, pas encore décidée) ; pas encore joué. Ce qui est fait et pourquoi : `HAMLET_CLOCKS.md`.
Le §2 décrit l'état d'avant.

## 1. Le but

Comparer de **vrais** chiffres entre hameaux, à la même date, sans les faire tourner en même temps.

Chaque hameau a son propre calendrier : il commence au premier jour de l'an 1 et n'avance que quand on y joue. On compare alors juin de l'an 2 de l'un à juin de l'an 2 de l'autre, même si
le joueur les a vécus à des moments différents.

**Pourquoi ne pas les faire vivre tous ensemble.** Un hameau absent coûterait encore sa simulation : 400 à 550 ms par jour, plus environ 460 ms en fin de mois (`docs/plan/perf.gameplay.plan.md`,
mode développement). Les coûts s'additionnent. Avec un calendrier par hameau, un seul est calculé à la fois.

## 2. Ce qui existe

- **Une seule date pour toute la partie** : `gameSettings`/`clock` (`gameClock.js`), lue par la comptabilité, l'approvisionnement, l'emploi, la construction, le commerce et l'interface.
- **Seul le hameau visible est joué.** Un hameau quitté s'arrête, mais la date continue d'avancer : à son retour, le joueur y trouve un trou, sans production ni relevé.
- **Les hameaux ne s'ouvrent aujourd'hui que par un code de triche** (`unlockAllHamlets`, `applyCheatCode.js`). Il n'y a donc aucune partie à ménager.
- **Déjà rangés par hameau** : bâtiments, habitants, chantiers, journal, flux de marchandises, salaires, dépêches, événements, saisons, relevés mensuels (`economyReadings`), taux de l'impôt.
- **Le serveur Rust ne connaît qu'un hameau par partie ouverte**, et un nouvel `open` remplace le précédent. Cela convient : on n'en joue qu'un à la fois.

## 3. Les trois règles

1. **Une horloge par hameau, une seule copie de chacune.** La date est celle du hameau où l'on est. Elle est écrite dans sa table (`hamletClocks`), et nulle part ailleurs.
2. **Un monde commun et daté.** Le climat et les prix mondiaux d'un mois sont les mêmes pour tous. Le premier hameau arrivé à un mois les tire, les suivants les relisent.
3. **Le passé ne se réécrit jamais.** Un hameau peut lire ce qui a eu lieu à une date, jamais le changer pour un hameau qui l'a déjà vécue.

## 4. Ce qu'il faut changer

### 4.1 L'horloge

- `readGameClock` et `writeGameClock` prennent un hameau. La ligne `clock` de `gameSettings` disparaît, sans repli : un hameau sans date lève une erreur.
- `travelToHamlet` ouvre la page du hameau d'arrivée : rien de l'ancien ne reste en mémoire.
- Un hameau neuf commence au tour 0. Il lui faut donc les mêmes premiers pas qu'une partie neuve : argent de départ, fondateurs, dépêches guidées.
- La ville de départ (`urbanicompta-tour-107`) donne sa date à son hameau (`importPrefab.js`).
- `daysPerMonth` et la difficulté restent communs à la partie : sans cela, deux mois de même nom ne se compareraient pas.

### 4.2 Le monde commun

| Donnée | Aujourd'hui | Cible |
|---|---|---|
| Climat (`YearClimate`) | Gardé année par année | Rien à changer |
| Prix mondiaux (`WorldMarket`) | Seul le dernier mois est gardé ; un mois passé lève une erreur | Une ligne par mois, relue par les hameaux en retard |
| Taux directeur et réserves (`FederalMonetaryPolicyRepository`) | La valeur du moment | Chaque changement daté ; un hameau lit la valeur en vigueur à sa date (voir D1) |

Le serveur Rust tire lui aussi le climat et les prix (`day.drawn`, `applyServerDay.js`). Il doit recevoir ceux du mois quand ils existent déjà, et ne tirer que ce qui manque.

### 4.3 Ce qui mélangerait les hameaux

Ces points ne gênent pas tant qu'il n'y a qu'une date. Avec plusieurs, ce sont des bugs :

- **La purge du journal** (`SessionJournalStore`) prend la dernière année de **tout** le journal. Un hameau en l'an 8 ferait clôturer l'année en cours d'un hameau resté en l'an 1.
  La dernière année doit être celle de chaque hameau.
- **Les lignes de tour** (`gameplay_<tour>`, table `game`) ont le tour pour seule clé : deux hameaux au même tour s'écraseraient. La clé doit nommer le hameau.
- **Les relations commerciales** (`cityRelations`, `relationEvents`), les **limites de volume**, l'**histoire des douanes** (`tradePolicyEvents`) et les **droits de douane** ne nomment pas leur
  hameau. Un hameau en retard lirait des événements de son futur (voir D2).
- **Le don d'une ville** (`benefactorGift`, une fois par partie et dans les premières années) : une fois par hameau, puisque chacun a ses premières années.
- **Les totaux « pays »** (population, chômage, solde) additionneraient des dates différentes (voir D3).

### 4.4 La comparaison

- Vue **Entre villes** (`ProductViews.js`) : les hameaux du joueur, à la date du hameau visible, à côté des villes du catalogue, signalées comme fictives.
- Un hameau qui n'a pas encore vécu ce mois n'a **pas de barre** : son nom dit où il en est (« mars, an 1 »).
- Le PIB se lit comme aujourd'hui (`ProductHistoryPolicy.js`) : le journal du hameau, et ses relevés mensuels.
- **Un défaut disparaît tout seul.** Aujourd'hui, un hameau ouvert en cours de partie a des mois vides avant sa fondation et pendant les absences, et son PIB sur douze mois est sous-estimé.
  Avec sa propre date, il n'a plus de mois vide.

## 5. Décisions à prendre

| | Question | Recommandation |
|---|---|---|
| **D1** | Qui peut changer le taux directeur, commun à tous ? | **Décidé le 31 décembre 2026 : le hameau capital**, que le joueur désigne et dont il peut changer (§5.2) |
| **D2** | Les relations avec les villes partenaires et les douanes sont-elles propres à chaque hameau ? | **Décidé le 31 décembre 2026 : oui.** Chaque hameau est un État, et une relation dépend de ce qu'il a fait à ses propres dates |
| **D3** | Que deviennent les totaux du pays ? | **Décidé le 31 décembre 2026 : les totaux sont par hameau**, il n'y en a plus du pays. Une somme de dates différentes ne veut rien dire |
| **D4** | Quand un hameau s'ouvre-t-il, hors code de triche ? | **Piste retenue, pas encore décidée** : des objectifs à atteindre (§5.1) |

### 5.1 La piste pour D4 : des objectifs à atteindre

Le joueur-concepteur penche pour des objectifs de plusieurs sortes. Les seuils et leur combinaison restent à choisir.

| Objectif | Ce que le jeu mesure déjà | Ce qui manque |
|---|---|---|
| PIB par habitant | `getHamletEconomy`, à partir de juin de l'an 1 | Rien |
| IDH | `developmentOf` (`purchasingPower.js`) | Rien, mais il n'existe qu'avec un service de santé **et** d'éducation : c'est un objectif de ville avancée |
| Barre du haut : Prestige, Économie, Santé | Les niveaux et leurs seuils (`CityLevelCatalog.js`, `readCityLevels`) | Rien |
| Achats | Le Trésor et le journal | Décider ce qu'on achète (le terrain du hameau, par exemple) et à quel prix |
| Explorateurs | Les voyages vers les villes (`ExpeditionPolicy.js`) | Une destination nouvelle : le lieu du futur hameau |
| Autres | | À lister |

Points à tenir quand ce sera décidé :

- **Déclarer les conditions dans un catalogue**, hameau par hameau, avec les mots et les seuils de `LEVEL_FACTORS`, plutôt que d'écrire une règle par objectif.
- **Un hameau ouvert le reste.** Le PIB, l'IDH et les trois niveaux peuvent redescendre : ils ouvrent, ils ne referment pas.
- **Ne pas compter deux fois la même chose.** Le niveau d'Économie demande déjà un PIB par habitant, et le prestige compte déjà les habitants, l'alimentation et la santé.
- **Un achat fait sortir l'argent du hameau qui paie, à sa date.** Le nouveau hameau commence avec son propre trésor : lui envoyer cet argent serait un échange entre deux dates (§8).

### 5.2 Le hameau capital (D1, décidé)

Le joueur désigne un hameau **capital** : le taux directeur et les réserves obligatoires ne se changent que depuis lui. Le joueur peut en désigner un autre. Au début, c'est le hameau de départ.

Le hameau capital peut être en retard sur les autres. Pour que cela reste clair :

- **Chaque décision est datée** du jour du hameau capital, et gardée dans l'ordre où le joueur les a prises.
- **Un hameau suit la dernière décision prise** parmi celles datées de son jour ou d'avant. Une décision du nouveau capital l'emporte donc sur celles de l'ancien, même datées de plus tard.
- **Ce qui est vécu reste vécu.** Un hameau en avance applique la décision à partir de son prochain jour joué ; ses mois passés ne sont pas recalculés.
- Conséquence : à la même date, deux hameaux ont pu connaître des taux différents. La comparaison doit pouvoir le dire.

## 6. L'ordre du travail

L'ordre suit les dépendances :

1. Ranger par hameau ce qui ne l'est pas (§4.3), purge comprise.
2. Garder l'histoire des prix mondiaux et du taux directeur (§4.2), en JS et en Rust.
3. L'horloge par hameau, le voyage et les premiers pas d'un hameau neuf (§4.1).
4. Les hameaux dans la vue « Entre villes » (§4.4).
5. L'ouverture des hameaux (D4).

**Règles de `CLAUDE.md` à récrire dans le même changement :** « One clock: the turn » (une par hameau) et « One balance » (« The city balance equals the sum of the hamlets' balances » : la somme
n'est plus un solde à une date).

**Sauvegardes :** la base change de version, donc les parties déjà enregistrées ne s'ouvriront plus. Il n'y a rien à migrer.

## 7. Les tests

Peu, et sur ce qui ne doit pas casser :

- deux hameaux à des dates différentes : chacun garde la sienne après un voyage aller et retour, et après un rechargement ;
- la purge d'un hameau avancé ne touche à aucune ligne d'un hameau en retard ;
- le même mois donne les mêmes prix mondiaux aux deux hameaux, dans quelque ordre qu'ils y arrivent ;
- le scénario de parité (`tests/parity/turn.test.js`), pour le mois tiré ou relu par le serveur.

## 8. Hors de ce plan

- **Les échanges entre hameaux.** La règle 3 en donne déjà le cadre : un envoi est daté de son départ, et un hameau en retard le reçoit en arrivant à cette date. Un hameau en avance ne peut
  rien recevoir d'un hameau en retard avant que celui-ci l'ait rattrapé.
- **Les hameaux d'autres joueurs.** Le serveur recevrait seulement le relevé du mois (PIB par habitant, PPA, habitants), avec l'accord du joueur. On ne comparerait que des parties de mêmes réglages
  (jours par mois, difficulté, sans triche), et il faudrait décider si elles partagent le même climat et les mêmes prix mondiaux.
- **Faire vivre les hameaux absents.** C'est un choix de jeu, pas un besoin de la comparaison.
