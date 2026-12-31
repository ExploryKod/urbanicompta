# Le PIB par habitant : dans le temps et entre villes

Panneau Économie, onglet Production : trois vues, **Chiffres**, **Évolution** et **Entre villes** (`ProductViews.js`). Les deux graphiques sont le même (`productChart.js`) : deux barres,
nominal et en parité de pouvoir d'achat (PPA), et le tableau des mêmes chiffres dessous.

## Évolution (`ProductHistoryPolicy.js`)

- **Une date = les douze mois qui s'y terminent**, divisés par les habitants d'alors. Un PIB mois par mois ferait un bond à chaque récolte. La première année, les mois écoulés sont ramenés à une année.
- **Le PIB n'est pas stocké** : il se lit dans les écritures du journal. La purge d'une année garde dans le résumé de sa clôture ce que chaque mois a produit (`closing.product`), jamais une écriture.
- **Un relevé le dernier jour de chaque mois** (`recordEconomyReading`, table `economyReadings`) : les habitants et le niveau des prix, que rien ne dit plus après coup. Un mois sans relevé n'a pas de date :
  la ville de départ commence donc son graphique au premier mois joué.
- Première date : cinq mois de comptes complets, le jour où l'économie se mesure (`MINIMUM_MEASURED_MONTHS`).
- Sans marché, il n'y a pas de barre en PPA, jamais une barre à zéro.

## Entre villes

- Votre ville avec ses chiffres du jour, et les villes qui commercent (`TRADE_CATALOG`), de la plus riche à la moins riche en PPA. Vexlor, qui ne commerce pas, n'a pas de chiffres connus.
- Les autres hameaux du joueur, à la même date que le sien : de vrais chiffres, lus dans leur journal (`HAMLET_CLOCKS.md`). Sans chiffre pour ce mois, pas de barre.
- Chaque ville du catalogue déclare son PIB par habitant en PPA (`productPerInhabitant`) ; son PIB nominal est ce chiffre multiplié par le niveau de ses prix (`cityProductOf`, `DEVELOPMENT_CLASSES`).
  Premières valeurs, à régler en jouant ; elles ne bougent pas dans le temps.
