# Le bulletin de paie de chaque habitant

Décidé et construit le 2026-12-29. Ce document explique la règle et ses raisons.

## En une phrase

**La paie est écrite nommément dans le journal ; le bulletin ne fait que la lire.**

## Ce que voit le joueur

- Sur la fiche d'un habitant : son **salaire net reçu** ce mois-ci, et un bouton vers ses bulletins.
- Le papier change de nom selon qui il est : **bulletin de paie** (salarié), **avis d'allocation** (chômeur), **bulletin de traitement** (fondateur). Celui qui vit de sa fortune n'en a pas : personne ne le paie.
- Du haut vers le bas : le mois, l'employeur et l'habitant, le net en grand, puis le brut, les cotisations, le net avant impôt, l'impôt retenu, le net payé, et les totaux depuis janvier.
- Le **mois en cours** est une **estimation** (« Net estimé ») ; les mois passés sont ce qui a été payé.

## Qui est payé : écrit au moment de la paie, jamais recalculé

- Avant, le journal ne disait que « telle entreprise paie telle maison ». Une maison loge plusieurs personnes : on ne pouvait pas dire qui avait gagné quoi.
- Chaque ligne de paie d'un foyer, et chaque salaire resté impayé, porte maintenant `payslip` : pour chaque habitant, son métier, son salaire, son brut, ses retenues (`PayslipPolicy.js` ; `payslips.rs`).
- Pourquoi l'écrire : le relire plus tard donnerait un faux bulletin. L'habitant a pu tomber malade, changer d'emploi ou partir entre-temps.
- Ce n'est pas une seconde comptabilité : les parts font la ligne **au centime près** (`shareOut`), et les écritures (`legs`) restent la seule valeur.
- Les noms viennent de la dernière répartition des travailleurs (`namedPeople.js` ; `named_people`, `employment.rs`). Un nombre de noms qui ne correspond pas au nombre de travailleurs est une erreur, jamais un trou.

## Le mois payé et le mois écrit

La paie d'un mois est versée le premier jour du mois suivant : les lignes datées de mai sont le bulletin d'**avril** (`PayslipReadingPolicy.js`). La régularisation de l'impôt est datée de décembre.

## L'estimation

- Elle passe par **le même calcul** que la paie (`planPublicPays`, `paySlotsOf`, `planWithholding`), avec la ville telle qu'elle est aujourd'hui. Elle n'est jamais écrite (`GetCitizenPayslips.js`).
- Elle ne peut pas savoir ce que les jours restants changeront : une maladie, un taux, une entreprise à court d'argent, un percepteur qui s'en va.

## L'impôt et les cotisations

- L'impôt est celui du **foyer**, progressif sur tout ce qu'il reçoit dans le mois. Chacun en porte sa part, selon ce qu'il gagne. Le taux affiché est donc un taux moyen.
- En fin d'année, l'impôt est recalculé sur l'année entière. Le reste dû ou le trop-versé concerne tout le foyer : il figure sur le bulletin de décembre, sur une ligne à part, et n'est pas estimé avant.
- Sans fondateur qui collecte, rien n'est retenu : le net est égal au brut.

## La maladie

L'absence est retirée du brut, puisque l'entreprise ne la paie pas. L'indemnité est une ligne à part, versée par la ville : l'employeur n'avance rien (pas de subrogation).

## Le salaire payé en retard

- Une entreprise à court d'argent paie une partie du mois. Le bulletin montre ce qui n'a pas été versé, et le **reste dû**.
- Quand elle paie enfin, la somme va à ceux à qui elle la devait, même s'ils ont changé d'emploi (`wagePayeesOwed`).
- Elle porte alors ses **cotisations et son impôt** (`withholdLateWage`). Avant, elle y échappait : un salaire en retard valait plus qu'un salaire payé à l'heure. L'impôt est ce que cette somme ajoute à ce que le foyer
  reçoit déjà dans le mois. La part de l'employeur n'est pas reprise : elle a été comptée le mois travaillé.
- Même règle pour les salaires avancés par la ville quand une entreprise est liquidée.

## Ce qui a été laissé de côté

- Congés, RTT, heures, convention collective, numéro SIRET, montant net social : le jeu ne les connaît pas, un chiffre inventé tromperait.
- Ce que l'État doit et paie en retard (`SettleStateArrears`) est encore payé sans retenue.

## Limites

- Une année purgée n'a plus de bulletins : ses lignes sont remplacées par l'à-nouveau.
- La ville de départ (`urbanicompta-tour-107`) a été enregistrée avant cette règle. Ses anciennes paies ont été attribuées aux habitants qui tiennent ces emplois aujourd'hui, à défaut à un habitant de la maison :
  les montants sont exacts, les noms sont une reconstitution.
