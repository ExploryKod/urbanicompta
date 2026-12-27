# Plan : Urbanicompta en application de bureau, ce qui reste

[← Sommaire de la documentation](../README.md)

État au 26 décembre 2026 : l'application et son `.deb` sont **codés et installés** ; l'accueil s'affiche, le reste est à vérifier. Ce qui est fait et pourquoi : [DESKTOP_APP.md](../DESKTOP_APP.md).

## À vérifier au premier lancement

- [x] La fenêtre s'ouvre sur l'accueil.
- [ ] La ville s'affiche en 3D.
- [ ] Une journée jouée, une sauvegarde, fermer, rouvrir, recharger.
- [ ] Fermer la fenêtre en pleine partie ouvre le menu du jeu ; « Quitter » ferme l'application.
- [ ] L'export PDF, réseau coupé.
- [x] L'icône dans le menu des applications.
- [ ] La carte Nvidia, si l'on veut l'essayer.

## Plus tard

**Windows** : la fabrication du `.zip` est codée (`pnpm desktop:build:windows`), à essayer sur une vraie machine. Il manque l'icône du jeu sur `Urbanicompta.exe`, un installateur et un certificat de signature.

**Steam**
- 100 $ par jeu, récupérés une fois 1 000 $ de ventes atteints.
- On envoie le dossier du jeu, pas le `.deb`. Le bac à sable d'Electron est à tester dans l'environnement de Steam sous Linux.
- Déclarer le contenu créé par IA que le joueur voit : les icônes listées dans `credits.html`.
- Relire les licences des modèles, polices, sons et images pour un usage commercial.
- Décider ce qui distingue le jeu en ligne gratuit du jeu vendu.

Sources : [frais](https://partner.steamgames.com/doc/gettingstarted/appfee), [Linux](https://partner.steamgames.com/doc/store/application/platforms/linux), [déclaration de l'IA](https://www.pcgamer.com/software/ai/steam-updates-ai-disclosure-form-to-specify-that-its-focused-on-ai-generated-content-that-is-consumed-by-players-not-efficiency-tools-used-behind-the-scenes/).

**Multijoueur** : absent de l'application, il suppose un serveur en ligne.
