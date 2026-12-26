# Anoria en application de bureau

[← Sommaire de la documentation](README.md)

Le jeu entier dans une fenêtre, installé par un `.deb` : ni navigateur, ni terminal, ni compte, ni connexion. On y joue pendant que le code change : l'application est **figée** au jour où elle est fabriquée.

## Fabriquer, installer, mettre à jour

Le pas à pas et toutes les commandes : [README](../README.md#lapplication-de-bureau). En bref :

```bash
pnpm desktop:build      # fabrique desktop/out/anoria_<version>_amd64.deb et affiche la commande d'installation
pnpm desktop:start      # ouvre la fenêtre sans installer, avec ses propres parties (anoria-dev)
sudo apt remove anoria  # désinstalle ; les parties restent
```

- Mettre à jour : fabriquer de nouveau, fermer Anoria, réinstaller. Chaque paquet augmente d'un cran la version de `package.json` (`--minor` pour une grande étape : 0.0.40 → 0.1.0), comme chaque mise en ligne. L'accueil du jeu l'affiche en bas, avec la date.
- La première fois, il faut `pnpm install`, puis `pnpm exec install-electron` : le moteur d'Electron ne vient pas avec le paquet npm.
- Dans la fenêtre : `F11` plein écran, `F12` outils de développement.

### Pour Windows

Fabriqué depuis Linux. Une seule fois : `rustup target add x86_64-pc-windows-gnu`, `sudo apt install mingw-w64`. À chaque nouvelle version d'Electron : `pnpm desktop:windows-engine`, qui télécharge son moteur Windows et vérifie son empreinte.

```bash
pnpm desktop:build:windows   # fabrique desktop/out/anoria_<version>_windows.zip, avec le numéro du dernier .deb
```

Sur Windows : tout extraire, puis lancer `Anoria.exe`. Le programme n'est pas signé : Windows avertit au premier lancement. L'exécutable garde l'icône d'Electron, et la carte graphique se choisit dans les paramètres d'affichage de Windows. **Fabriqué, pas encore essayé** sur un Windows (26 décembre 2026).

## Où sont les choses

| Quoi | Où |
|---|---|
| Parties sauvegardées | `~/.local/share/anoria/anoria.db` |
| Partie en cours, préférences du jeu, réglages de la fenêtre (`application.json`) | `~/.config/anoria/` |
| Erreurs du dernier lancement et du précédent | `~/.local/state/anoria/anoria.log`, `anoria.previous.log` |

Sur Windows, tout est dans `%LOCALAPPDATA%\anoria` : `parties`, `reglages` et `journal`.

## Comment ça marche

```
Fenêtre Electron (desktop/main.mjs)
 ├── app://anoria/…               les pages du jeu, lues sur le disque (siteFiles.mjs)
 ├── app://anoria/anoria-api/…    parties, profils et jours ──▶ anoria-local, le programme Rust (localGame.mjs, local.rs)
 └── app://anoria/anoria-shell/…  quitter, carte graphique, dossier des parties (src/config/desktopApp.js)
```

- `anoria-local` et le serveur en ligne partagent les mêmes fonctions : `account.rs` (parties, profils) et `protocol.rs` (`Conversation`).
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
