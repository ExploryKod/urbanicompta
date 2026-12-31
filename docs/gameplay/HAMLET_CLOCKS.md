# Un calendrier par hameau

Chaque hameau commence au premier jour de l'an 1 et n'avance que quand on y joue. On compare donc juin de l'an 2 de l'un à juin de l'an 2 de l'autre, même vécus à des moments différents.

**Pourquoi.** Faire vivre tous les hameaux ensemble coûterait la simulation de chacun, chaque jour. Avec un calendrier par hameau, un seul est calculé à la fois, et les chiffres comparés sont
vrais : aucun mois n'est vide pendant une absence.

## Les trois règles

1. **Une horloge par hameau**, en une seule copie (`hamletClocks`, `hamletClock.js`). Un hameau sans horloge n'a pas commencé : il n'est jamais lu comme étant au jour 0.
2. **Un monde commun et daté.** Le premier hameau arrivé à un mois tire ses prix mondiaux (`worldMarketMonths`) et, à la nouvelle année, son climat ; les suivants les relisent.
3. **Le passé ne se réécrit jamais.**

## Ce qui est à chacun, ce qui est commun

| À chaque hameau | Commun à la partie |
|---|---|
| La date, les morts, le journal et le Trésor | Les jours par mois, la difficulté, la taille de la carte |
| Bâtiments, habitants, chantiers, salaires, marchandises | Le climat et les prix mondiaux, mois par mois |
| Relations avec les villes partenaires, limites de volume | Le taux directeur et la réserve obligatoire, datés |
| Droits de douane et leur histoire | Le hameau capital |
| Dépêches, écrans ouverts, don d'une ville (une fois par hameau, dans ses premières années) | Les codes de triche |

**Pas de total du pays** : une somme de dates différentes ne veut rien dire. Le panneau de population ne montre que le hameau où l'on est.

## Voyager

- Voyager **ouvre la page du hameau** (`/game/<id>`), après avoir fini d'écrire celui que l'on quitte (`game.settle`). L'ancien échange de carte sur la même page laissait en mémoire la date,
  le journal, les chiffres et la partie tenue par le serveur : il aurait fallu tout remettre à zéro à la main, et en oublier un aurait mélangé deux hameaux.
- **Le journal en mémoire est celui du hameau joué**, et de lui seul. Le Trésor, la purge, les clés anti-doublon et les totaux sont donc justes sans filtre à ajouter.
- L'horloge a **sa propre table**, et non une colonne du hameau : les réglages lisent puis réécrivent la ligne du hameau entière, et y remettraient une date ancienne.
- Un hameau où l'on va pour la première fois **commence comme une partie neuve** : jour 0, trésor, fondateurs, premières dépêches (`foundsHamlet`, `GameSessionBootstrap.js`).

## Le hameau capital

- Le taux directeur et la réserve obligatoire se changent **seulement depuis le hameau capital**, si sa banque centrale fonctionne. Le joueur peut désigner un autre hameau, depuis la section de la
  banque centrale. Au début, c'est le hameau de départ (`capitalHamlet.js`).
- **Chaque décision est datée** du jour de la capitale et jamais effacée (`monetaryDecisions`). Un hameau suit la **dernière décision prise** parmi celles datées de son jour ou d'avant : celle
  d'une nouvelle capitale en retard l'emporte donc sur celles, plus tardives, de l'ancienne.
- **Une décision reste en vigueur** jusqu'à la suivante, même si la banque centrale ferme. Sans aucune décision, ce sont les valeurs du catalogue.
- À la même date, deux hameaux ont pu vivre des taux différents. Le relevé de chaque mois garde le taux vécu, et la comparaison le dit.

## Comparer

Onglet Production, vue **Entre villes** : les autres hameaux du joueur, au dernier mois réglé du hameau visible. Leur PIB se lit dans leur journal et leurs relevés, comme le sien
(`getOtherHamletsProduct`). Un hameau qui n'a pas de chiffre pour ce mois n'a pas de barre : la ligne dit à quelle date il en est.

## Le serveur

Il tire les prix et le climat, et ne connaît qu'un hameau à la fois. On lui envoie donc, avec les choix du joueur, les mois et les années qu'un autre hameau a déjà vécus (`ahead`, `choices.rs`) : il
les relit et ne tire que ce qui manque. Quand un hameau atteint le jour d'une décision de la capitale, la partie lui est renvoyée.

## À venir

L'ouverture des hameaux par des objectifs, les échanges entre hameaux, les hameaux d'autres joueurs : `PLAN_HAMLET_CLOCKS.plan.md`.
