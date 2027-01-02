# Les incendies

Tout bâtiment qui a une barre de solidité peut prendre feu. Chiffres : `src/shared/fire/FireCatalog.js` ; règle : `fires.rs`, chaque jour.

## Le risque

Il s'additionne et se lit sur la fiche, cause par cause : un fond commun, le feu de la maison ([HOUSE_EQUIPMENT.md](HOUSE_EQUIPMENT.md)), le métier (bois, four, charbon), un bâtiment mal entretenu. Un été de sécheresse le double ;
les rondes d'une caserne qui travaille le ramènent à 60 %.

## Le feu

- C'est une **barre de 0 à 100**. Elle part de 25 (10 avec un détecteur de fumée), gagne 12 par jour, et perd ce que lui enlèvent ceux qui le combattent. À 0 il est éteint, à 100 le bâtiment est perdu.
- Chaque jour il abîme aussi la solidité. À partir de 50, il peut passer aux bâtiments à 3 cases ou moins.
- **Un bâtiment perdu** est démoli comme le ferait le joueur. Chacun de ceux qui sont dedans a 20 % de risque d'y mourir (10 % avec un détecteur), sous la cause `accident`. La maison des fondateurs et la banque centrale restent debout, très abîmées.

## Qui l'éteint

| | Par personne et par jour | Combien | Ce que ça coûte |
|---|---|---|---|
| Pompiers au travail | 12 | 3 par feu, les plus forts d'abord | rien d'autre : la ville continue |
| Voisins | 3 | 8 au plus | ils laissent leur travail ce jour-là et gardent leur paie |

- Les voisins ne viennent que si les pompiers manquent ou sont moins de deux.
- **Il leur faut de l'eau** : mare, rivière ou citerne qui travaille. À 6 cases, toute leur force ; jusqu'à 12, les trois quarts ; au-delà, rien.
- **Pourquoi** : huit voisins près de l'eau éteignent un feu en trois jours environ, mais la ville perd ces journées. Deux pompiers vont aussi vite, sans rien arrêter. Moins de quatre voisins ne font que le ralentir.

## Ce que le joueur en voit

Des flammes sur le bâtiment (`flames.js`), un cercle qui pulse tant qu'il brûle (`on-fire`), la barre et les causes sur sa fiche, et la dépêche `first-fire` la première fois. Le serveur raconte le jour (`fires` : commencés,
éteints, perdus) ; la page démolit ce qui est perdu (`SettleFires.js`) et partage de nouveau les postes.

Ce sont des premières valeurs, à régler en jouant.
