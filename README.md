# Urbanicompta

Un jeu de gestion de ville dans le navigateur, sur ordinateur et sur téléphone, avec un serveur de simulation en Rust. Il s'installe aussi comme une [application de bureau](#lapplication-de-bureau), jouable sans connexion.

En ligne : [urbanicompta.fr](https://www.urbanicompta.fr/)

## Installation locale

Il faut Node 24, pnpm 12 et, pour le serveur, Rust (`cargo`).

```bash
cp .env.example .env
pnpm install
```

### Lancement du jeu

Le jeu calcule ses jours sur le serveur Rust (`VITE_SIMULATION_MODE=server` dans `.env`). Dans un premier terminal :

```bash
pnpm catalog:export
cd urbanicompta-rs
cargo play
```

Dans un second :

```bash
pnpm dev
```

Ouvrir `http://localhost:5173` et se connecter avec le compte de démonstration : `demo` / `demonstration@1234`.

Sans Rust, mettre `VITE_SIMULATION_MODE=js` dans `.env` et lancer seulement `pnpm dev`.

### L'application de bureau

Le jeu entier dans sa fenêtre, sans navigateur ni connexion. C'est une copie **figée** : elle ne change pas quand le code change, et ses parties sont séparées de celles de `localhost`.

**Fabriquer et installer (Linux)**, depuis la racine du projet :

```bash
pnpm desktop:update
```

Le mot de passe est demandé au début. On peut jouer pendant la fabrication : l'installation attend que le jeu soit fermé, et le jeu prévient qu'une version est prête.

Réinstaller met à jour et garde les parties. On lance le jeu par le menu des applications (**Urbanicompta**) ou en tapant `urbanicompta`.

**Toutes les commandes**

| Commande | Ce qu'elle fait |
|---|---|
| `pnpm desktop:update` | fabrique le `.deb` et l'installe ; `--minor` marche aussi |
| `pnpm desktop:build` (ou `desktop:build:linux`) | fabrique le `.deb` et augmente la version : 0.0.36 → 0.0.37 |
| `pnpm desktop:build --minor` | pareil, pour une grande étape : 0.0.37 → 0.1.0 |
| `pnpm desktop:build:windows:linux` | fabrique le `.deb` et le `.zip` Windows en même temps, avec le même numéro ; `--minor` marche aussi |
| `pnpm desktop:build:windows` | fabrique le `.zip` Windows seul, sans changer le numéro |
| `bash deploy/desktop.sh` | signe les deux paquets et les met en ligne sur la page `/download` du site ; `--withdraw` les retire |
| `pnpm desktop:start` | ouvre la fenêtre sans installer, avec des parties à part |
| `pnpm desktop:log` | affiche le journal du dernier lancement ([le journal et les notes](docs/DESKTOP_APP.md#le-journal-et-les-notes), `F8` en jouant) |
| `dpkg -s urbanicompta \| grep Version` | dit quelle version est installée |
| `sudo apt remove urbanicompta` | désinstalle, sans effacer les parties |

Les fichiers fabriqués sont dans `desktop/out/`, où un nouveau paquet remplace l'ancien. La version et sa date se lisent en bas de l'accueil du jeu. Le numéro est celui de `package.json`, que chaque fabrication modifie.

**La première fois, ou sur un nouvel ordinateur** (après l'installation locale ci-dessus, Rust compris) :

```bash
pnpm exec install-electron              # le moteur de la fenêtre
```

Et seulement pour fabriquer la version Windows :

```bash
rustup target add x86_64-pc-windows-gnu
sudo apt install mingw-w64
pnpm desktop:windows-engine             # le moteur Windows
```

Après une mise à jour d'Electron, relancer `pnpm exec install-electron` et `pnpm desktop:windows-engine`. Si l'un des deux manque, la fabrication s'arrête et donne la commande à taper.

**Sur Windows** : extraire tout le `.zip` dans un dossier au chemin court (`C:\Jeux`), puis lancer `Urbanicompta.exe`.

**En cas de problème**, les erreurs du dernier lancement sont dans `~/.local/state/urbanicompta/urbanicompta.log` (Windows : `%LOCALAPPDATA%\urbanicompta\journal`). Les parties sont dans `~/.local/share/urbanicompta/`.

Comment ça marche et pourquoi : [la documentation de l'application](docs/DESKTOP_APP.md).

### Tests

```bash
pnpm test
pnpm lint:security
cargo test --manifest-path urbanicompta-rs/Cargo.toml
```

### Documentation

**[Sommaire de toute la documentation](docs/README.md)** : manuel du joueur, architecture, domaines du code, plans, bugs et tests.

**[Polices du titre](public/fonts/README.md)** : licences, polices versionnées ou non, et barre pour les tester sur l'accueil.

### Le serveur

Sauvegardes en ligne, comptes, calcul des jours, commandes de tous les jours et installation sur un VPS : voir [la documentation du serveur](docs/server/server.md).

### Codes triche

Une fois les codes autorisés dans les paramètres, ouvrez le champ de saisie avec **`Ctrl + Alt + K`**, tapez un code puis validez avec Entrée ou le bouton OK.

Codes disponibles :
- `Treasury` : ajoute 5000 € au trésor
- `HamletsAll` : débloque tous les hameaux accessibles
- `GetLastLevel` : toutes les maisons passent au niveau maximum de leur catégorie et le gardent
- `MaxPop<n>` (par exemple `MaxPop12`) : toutes les maisons sont remplies à ce nombre d'habitants

Les activations sont enregistrées dans IndexedDB (table `cheatCodes`).

### Claude Code

Ce projet utilise **pnpm exclusivement** (jamais npm, yarn ni bun). Les réglages locaux (`.claude/settings.local.json`, non versionnés) bloquent toute commande npm/yarn/bun et exigent une validation manuelle pour chaque commande git.

Un hook Claude Code (`.claude/hooks/check-pnpm.sh` / `.claude/hooks/check-pnpm.ps1`) bloque également les installs pnpm bruts (`pnpm add|install|update|dlx`) et impose de passer par [Socket Firewall](https://socket.dev/) (`sfw pnpm ...`) pour scanner les dépendances avant installation, contre le risque de chaîne d'approvisionnement compromise (paquets malveillants/typosquattés).

**Avant de contribuer**, installez Socket Firewall vous-même sur votre machine (indépendamment de Claude) : regardez cette vidéo → https://www.youtube.com/watch?v=9T3H1LEZPpE, puis créez le script de garde en suivant ses instructions.

Ces réglages n'étant pas versionnés (`.claude/settings.local.json` est propre à chaque machine), créez le vôtre en copiant ceci :

```json
{
  "permissions": {
    "deny": [
      "Bash(npm *)",
      "Bash(yarn *)",
      "Bash(bun *)"
    ],
    "ask": [
      "Bash(git *)"
    ]
  },
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash|PowerShell",
        "hooks": [
          {
            "type": "command",
            "command": "bash",
            "args": ["${CLAUDE_PROJECT_DIR}/.claude/hooks/check-pnpm.sh"]
          }
        ]
      }
    ]
  }
}
```

Le JSON n'accepte pas de commentaires, donc une précision ici : `args` pointe vers un script différent selon le terminal utilisé sur votre machine — `check-pnpm.sh` (bash, Linux/macOS/Windows avec Git Bash) par défaut ci-dessus, ou `check-pnpm.ps1` (PowerShell, Windows sans Git Bash) en remplaçant `"command"`/`"args"` par :

```json
"command": "powershell.exe",
"args": ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "${CLAUDE_PROJECT_DIR}/.claude/hooks/check-pnpm.ps1"]
```

### Le Projet 

Je m'initie avec ce projet au en web 3D via Three JS. 

Ce projet est un mini jeu de construction de ville inspiré des jeux qui ont bercés mon adolescence tel que César 3, Pharaon, Sim City 3000, Civilisation III ....

Il aurait été plus simple à faire sur un moteur de jeu, mais avec Three JS je me suis lancé un défi.

J'ai donc appris à placer des objets 3D au milieu d'un site fonctionnant sur un browser. On peux trés bien imaginer ici que je pourrais transférer ces compétences pour, par exemple, créer des produits en 3D sur un site e-commerce. 

Ce que j'ai appris : 
- Monter les lumières 
- Créer la bonne caméra
- Importer des fichier GLB (avec un loader gltf) en asynchrone
- Travailler mes objets 3D
- Usage de Blender pour quelques ajustements et le format fbx > glb

J'utilise les librairies lowpoly gratuite de sketchFab. Les crédits détaillés sont disponibles sur la page [`/credits`](./credits.html) (et dans [`src/credits.md`](./src/credits.md)).

### Gameplay 

Ce que l'on peut faire à ce stade :
- bâtir une ville et ses hameaux, avec routes, maisons qui évoluent et services ;
- faire circuler les biens, des fermes aux marchés, et commercer avec d'autres villes ;
- employer les habitants, avec des salaires fixés par un marché du travail ;
- tenir une comptabilité en partie double, avec impôts, banques, banque centrale et emprunts ;
- affronter les crises : climat, prix mondiaux, entreprises en difficulté, bâtiments qui s'usent ;
- sauvegarder en ligne et reprendre sa partie sur un autre appareil.

## Licence

Code visible, mais pas libre : [PolyForm Strict 1.0.0](LICENSE.md). Usage privé et non commercial permis ; ni modification, ni redistribution, ni vente sans accord écrit. Ce qui vient d'autres auteurs garde sa licence : [NOTICE.md](NOTICE.md).
