# Le feu des maisons et leurs équipements

Une tente n'a que le feu allumé devant elle. Une vraie maison a une cheminée, et ses habitants peuvent acheter mieux. Chiffres : `src/shared/equipment/EquipmentCatalog.js` ; règle : `equipment.rs`.

## Le feu

| Feu | Bois brûlé | Pneumonie, par mois froid | Rhume, par mois froid | Risque d'incendie, par mois |
|---|---|---|---|---|
| Devant la tente | 100 % | 5 % | 25 % | 0,40 % |
| Cheminée (toute vraie maison) | 75 % | 1 % | 8 % | 0,25 % |
| Poêle | 40 % | aucune | 3 % | 0,12 % |
| Radiateur électrique | aucun | aucune | 2 % | 0,05 % |

- Ces risques valent quand le feu **brûle**. Sans assez de bois, ce sont les jours de froid qui comptent ([FIRST_STAGES.md](FIRST_STAGES.md)).
- **De toile ou en murs** : le catalogue le dit (`canvasLevel`). Le campement des fondateurs est fait de trois tentes à son premier niveau : il a donc le feu d'une tente, sa réserve de bois, et aucun équipement.

## La réserve de bois

- **5 bûches sous une tente, 10 dans une maison** (`stockRoom`). Sous la tente elles pourrissent comme dehors ; dans une maison, elles se gardent comme à l'entrepôt.
- Une maison remplit sa réserve dès qu'elle le peut, toute l'année, mais garde de quoi vivre un mois (`keptPerPerson`). Ce que demande le mois passe toujours avant.
- **Pourquoi si peu sous la tente** : la réserve ne suffit pas à passer l'hiver. Il faut aussi un boisilleur qui travaille pendant le froid.

## Les équipements

- **Un seul atelier les fait tous** (`Factory-Equipment`, « Atelier d'équipement ») : une recette par équipement, avec du fer, de la pierre, des planches ou de l'or. Rien ne s'importe. Il garde deux pièces de chaque et s'arrête :
  sans commande, il n'use pas de matière pour rien.
- **Le joueur décide, la maison paie** : sur la fiche de la maison, pour elle seule ou pour toutes celles qui peuvent payer. Une maison garde de quoi vivre un mois. Rien n'est acheté sans lui.
- **Une commande attend** ce qui manque (route, atelier, pièce, argent), et la fiche le dit. Elle se paie à la livraison, et peut s'annuler avant.
- **L'équipement reste dans la maison** quand ses habitants partent.
- **Certains ont besoin d'eau de la citerne ou d'énergie** : sans elle, ils ne servent à rien ce jour-là.
- Les fiches lisent ce que le serveur écrit : `equipped` sur la maison (ce qui marche, le feu en usage) et, avec le jour, les prix et ce que chaque maison peut dépenser. La page n'écrit que la commande (`equipmentOrders`).

Ce sont des premières valeurs, à régler en jouant.
