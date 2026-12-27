# Urbanicompta en application de bureau

[← Sommaire de la documentation](README.md)

Le jeu entier dans une fenêtre, installé par un `.deb` : ni navigateur, ni terminal, ni compte, ni connexion. On y joue pendant que le code change : l'application est **figée** au jour où elle est fabriquée.

## Fabriquer, installer, mettre à jour

Le pas à pas et toutes les commandes : [README](../README.md#lapplication-de-bureau). En bref :

```bash
pnpm desktop:build      # fabrique desktop/out/urbanicompta_<version>_amd64.deb et affiche la commande d'installation
pnpm desktop:start      # ouvre la fenêtre sans installer, avec ses propres parties (urbanicompta-dev)
sudo apt remove urbanicompta  # désinstalle ; les parties restent
```

- Mettre à jour : fabriquer de nouveau, fermer Urbanicompta, réinstaller. Chaque paquet augmente d'un cran la version de `package.json` (`--minor` pour une grande étape : 0.0.40 → 0.1.0), comme chaque mise en ligne. L'accueil du jeu l'affiche en bas, avec la date.
- La première fois, il faut `pnpm install`, puis `pnpm exec install-electron` : le moteur d'Electron ne vient pas avec le paquet npm.
- Dans la fenêtre : `F11` plein écran, `F12` outils de développement.

### Pour Windows

Fabriqué depuis Linux. Une seule fois : `rustup target add x86_64-pc-windows-gnu`, `sudo apt install mingw-w64`. À chaque nouvelle version d'Electron : `pnpm desktop:windows-engine`, qui télécharge son moteur Windows et vérifie son empreinte.

```bash
pnpm desktop:build:windows   # fabrique desktop/out/urbanicompta_<version>_windows.zip, sans changer le numéro
```

Sur Windows : tout extraire, puis lancer `Urbanicompta.exe`. Le programme n'est pas signé : Windows avertit au premier lancement. L'exécutable garde l'icône d'Electron, et la carte graphique se choisit dans les paramètres d'affichage de Windows. **Fabriqué, pas encore essayé** sur un Windows (26 décembre 2026).

### Mettre en ligne

La page [/download](https://www.urbanicompta.fr/download) (bouton « Installer localement » de l'accueil) propose les deux paquets. Pour y mettre une nouvelle version :

```bash
pnpm desktop:build:windows:linux   # fabrique les deux paquets en même temps, avec le même numéro et le même jeu dedans
bash deploy/desktop.sh             # les signe et les envoie
bash deploy/desktop.sh --withdraw  # les retire du VPS : la page dit que l'application n'est pas encore disponible
```

- Les paquets vont dans `/var/www/anoria/downloads/`, **hors des publications du site** : ils ne sont pas renvoyés à chaque `front.sh`, et l'application ne se contient pas elle-même. Pas dans `public/`, donc.
- `latest.json` (`desktop/describePackages.mjs`) dit à la page la version, la taille et l'empreinte. Le numéro du site ne peut pas servir : chaque mise en ligne l'augmente.
- Sur le VPS, seule la dernière version est gardée (environ 350 Mo).
- Pour voir la page sous `pnpm dev`, lancer d'abord `node desktop/describePackages.mjs`.

### Signer les paquets

Un paquet ne part jamais sans signature : `deploy/desktop.sh` s'arrête tant que la clé publique `desktop/urbanicompta-signing-key.asc` n'est pas là. À faire une fois, avec l'adresse de contact **publique** du site (elle est écrite dans la clé, visible de tous) :

```bash
gpg --quick-generate-key "Urbanicompta (paquets) <ADRESSE-DE-CONTACT>" ed25519 sign 3y   # demande une phrase de passe : la prendre longue
gpg --armor --output desktop/urbanicompta-signing-key.asc --export "Urbanicompta (paquets)"   # la clé publique, à mettre sur GitHub
gpg --armor --output ~/urbanicompta-secrete.asc --export-secret-keys "Urbanicompta (paquets)"  # la copie de secours : hors ligne, puis effacée d'ici
```

- La clé **secrète** ne va ni dans le dépôt ni sur le VPS : qui entre sur le VPS peut remplacer un paquet, pas le signer.
- La clé publique se lit sur GitHub, pas sur le site : il faudrait prendre les deux pour tromper un joueur.
- L'empreinte SHA-256 seule ne prouve rien contre un pirate, elle est sur le même serveur que le fichier. Elle dit seulement que le téléchargement est entier.
- La signature n'enlève pas l'avertissement de Windows : il faut pour cela un certificat payant.

Les anciens paquets ne quittent `desktop/out/` qu'une fois les nouveaux faits. **Jamais de `sudo`** pour fabriquer : tout y est à l'utilisateur, et des fichiers de `root` bloqueraient la fabrication suivante.

## Où sont les choses

| Quoi | Où |
|---|---|
| Parties sauvegardées | `~/.local/share/urbanicompta/urbanicompta.db` |
| Partie en cours, préférences du jeu, réglages de la fenêtre (`application.json`) | `~/.config/urbanicompta/` |
| Erreurs du dernier lancement et du précédent | `~/.local/state/urbanicompta/urbanicompta.log`, `urbanicompta.previous.log` |

Sur Windows, tout est dans `%LOCALAPPDATA%\urbanicompta` : `parties`, `reglages` et `journal`.

## Comment ça marche

```
Fenêtre Electron (desktop/main.mjs)
 ├── app://urbanicompta/…               les pages du jeu, lues sur le disque (siteFiles.mjs)
 ├── app://urbanicompta/urbanicompta-api/…    parties, profils et jours ──▶ urbanicompta-local, le programme Rust (localGame.mjs, local.rs)
 └── app://urbanicompta/urbanicompta-shell/…  quitter, carte graphique, dossier des parties (src/config/desktopApp.js)
```

- `urbanicompta-local` et le serveur en ligne partagent les mêmes fonctions : `account.rs` (parties, profils) et `protocol.rs` (`Conversation`).
- La fenêtre parle au programme Rust par son entrée et sa sortie : une ligne JSON, puis les octets annoncés, une demande après l'autre. Il s'arrête quand son entrée se ferme, donc avec la fenêtre, même après un plantage.
- S'il s'arrête, il est relancé à la demande suivante, et le jeu lui renvoie la partie.

## Les choix et leurs raisons

| Choix | Pourquoi | Écarté |
|---|---|---|
| **Electron** | il embarque Chromium, le moteur sur lequel le jeu est joué | **Tauri** : le WebKit du système, plus risqué pour la 3D |
| **Un seul build** pour le site et l'application ; la page sait où elle est par son adresse (`app:`, `isDesktopApp`) | rien à régler, rien qui puisse diverger | un réglage de build (`VITE_APP_SHELL`) |
| **Aucun port** | ni conflit avec le serveur de développement (3000), ni accès pour un autre programme | un serveur caché sur `127.0.0.1` |
| **Pas de pont** (`preload`) : la page demande par adresse, comme sur le site | `savesApi.js` marche sans changer, et la page n'a aucun droit sur l'ordinateur | un `preload` et ses messages |
| **Un joueur sans compte ni limite** (`LOCAL`, `store.rs`) | on est chez soi | l'écran de connexion |
| **`.deb` fait avec `dpkg-deb`** | déjà sur le système, aucune dépendance | `electron-builder` ; l'AppImage, bloquée sous Ubuntu sans bac à sable |
| **Ni conversion ni copie de secours des parties** | elles servent à tester et sont vite supprimées | |

## La carte graphique

Au départ, le système choisit. Le réglage « Utiliser la carte Nvidia » (Paramètres, Affichage) relance l'application au prochain lancement avec les variables que le pilote attend, par X11. Si le jeu ne s'affiche pas ainsi, le lancement suivant revient de lui-même au choix du système et le dit. La carte **réellement** utilisée est écrite sous le réglage.

## Quand on change le jeu

- Une nouvelle page : `desktop/siteRoutes.mjs` (développement et application) **et** `deploy/nginx/anoria-site.conf` (site).
- Un nouveau type de fichier dans `public/` : `desktop/siteFiles.mjs`, sinon la fabrication s'arrête en le nommant.
- Ce qui n'a de sens que sur un site (cookies, serveur) : `data-web-only` dans le HTML, `isDesktopApp()` dans le code.
- Rien ne se charge depuis un site externe : la politique de contenu de l'application le refuse.
