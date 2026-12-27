# Bâtiments et ville : ce que chaque bâtiment rapporte et coûte

Écran « Bâtiments et ville » du panneau administrateur (`src/presentation/dom/admin/cityBuildings/`). Il a remplacé « Aide aux entreprises » et le bouton « Se financer » de la fiche des entreprises : personne
n'ouvrait chaque fiche pour surveiller ses aides.

## Ce qu'il montre

- **Une carte par bâtiment** (ni les routes ni la nature) : image, nom, coordonnées, et ce qu'il rapporte ou coûte à la ville en un mois. Les plus coûteux d'abord.
- **Au clic** : ce qu'il verse à la ville, ce que la ville lui verse, le solde, ce qu'elle y a investi, et les dettes des deux côtés. Tout est lu dans les lignes de la ville au journal
  (`CityBuildingDealingsPolicy.js`), rien n'est stocké.
- **L'investissement est à part** (travaux, capital, prêts) : sinon un bâtiment neuf paraîtrait coûter des centaines d'euros par mois.
- La **taxe d'habitation** est une seule ligne pour toute la ville : la part de chaque maison est lue sur son propre compte.
- « Depuis le début » devient « Depuis l'an N » quand une purge a résumé les années d'avant.
- **Comptabilité** ouvre les comptes de l'entreprise, le même écran que l'onglet Finances de sa fiche. Pas pour les maisons : le compte d'un foyer n'est pas public.

## L'aide mensuelle (`SettleOperatingAid.js`, `operating_aid.rs`)

- Le joueur choisit, par entreprise, une **part de ce qui lui manque** et un **plafond par mois** (`operatingAids`, sur la ligne du hameau). Rien de choisi : aucune aide.
- **Ce qui manque** : salaires, cotisations et entretien, moins la marge de ses ventes et les autres subventions, en moyenne sur ses deux derniers mois (`companyCoverageOf`, le même calcul que la dépêche du grenier).
  Il faut donc deux mois de salaires avant la première aide ; le capital de départ couvre ce délai.
- **Jamais plus que ses frais** : une entreprise qui perd de la marchandise avariée n'est pas remboursée de cette perte.
- Elle est versée le premier jour du mois, **avant** les salaires. L'aide reçue n'est pas comptée comme un revenu dans le calcul suivant, sinon elle baisserait d'un mois sur deux.
- **Trésor vide** : l'aide du mois n'est pas versée et elle est perdue, comme les autres subventions sans créancier. La dépêche des impayés le dit.
- Écritures : `operating_aid` (65742) pour la ville, `operating_aid_received` (741) pour l'entreprise.

**Pourquoi pas une part de la trésorerie de la ville ?** L'aide ne suivrait pas le besoin : trop quand la ville est riche, rien quand elle est pauvre.

L'onglet « Règles des aides » garde la politique du capital de départ (`CompanyAidCatalog.js`), la même pour toutes les entreprises.
