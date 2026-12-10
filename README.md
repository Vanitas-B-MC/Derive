# DÉRIVE

> Ton vaisseau s'est écrasé. La balise est ta seule issue. Le temps joue contre toi.

**DÉRIVE** est un roguelite de tir à la 3e personne qui se joue dans le navigateur, inspiré de *Risk of Rain 2*. On traverse cinq planètes générées à chaque partie. Il faut y ramasser des objets qui se cumulent sans limite, trouver puis activer la balise, et survivre à son gardien pendant qu'elle se charge. Pendant ce temps, la difficulté ne cesse de monter.

Le jeu n'a **aucune dépendance** : le moteur 3D (WebGL2), les modèles, les sons et la musique sont tous générés par le code.

![Écran titre](docs/titre.jpg)

## Jouer

- **En ligne** : activer GitHub Pages sur la branche `main` (dossier racine), puis ouvrir l'adresse donnée par GitHub.
- **En local** : les modules JavaScript doivent passer par un petit serveur.
  ```bash
  python3 -m http.server 8000
  # puis ouvrir http://localhost:8000
  ```

Le jeu demande un navigateur récent avec WebGL2 (Chrome, Edge ou Firefox), une souris et un clavier.

### Commandes

| Action | Touche |
| --- | --- |
| Se déplacer | `Z Q S D` (ou `W A S D` : les touches sont lues par position) |
| Sauter | `Espace` |
| Compétence principale | Clic gauche (maintenu) |
| Compétence secondaire | Clic droit |
| Compétence utilitaire | `Maj` |
| Compétence spéciale | `R` ou clic molette |
| Interagir (coffres, autels, balise) | `E` |
| Objets et statistiques | maintenir `Tab` |
| Sprint automatique on/off | `C` |
| Pause | `Échap` |

## Le jeu

### La boucle d'une partie
1. Tu atterris sur une planète. Les ennemis gagnent en puissance chaque minute (la jauge va de *Calme* à *Fin du monde*).
2. Les ennemis éliminés rapportent de l'or et de l'expérience. L'or sert à ouvrir des **coffres** et à tenter ta chance aux **autels**.
3. Trouve la **balise** : sa colonne de lumière se voit de loin. Active-la et un **boss** apparaît.
4. Reste dans la zone pour la charger (75 s) **et** abats le gardien.
5. Pars vers la planète suivante. Au bout de la 5e, tu peux quitter le système… ou relancer une boucle plus dure.

![Combat](docs/combat.jpg)

### Survivants et loadout
Quatre survivants, chacun avec **deux compétences au choix par emplacement**. Le loadout se règle dans l'écran de sélection (onglet *Loadout*), avec un aperçu 3D du personnage, et il est sauvegardé.

| | Principale | Secondaire | Utilitaire | Spéciale |
| --- | --- | --- | --- | --- |
| **Vigie**, tireuse polyvalente | Doublé · Carabine | Trait perforant · Décharge éclatée | Plongeon tactique · Glissade tactique | Grenade · Tir de suppression |
| **Bastion**, colosse de près | Chevrotine · Riveteuse | Onde de choc · Harpon d'acier | Charge blindée · Grappin | Frappe sismique · Surcharge |
| **Traqueuse**, archère mobile | Flèche traqueuse · Volée | Glaive rebondissant · Javelot | Clignement · Phase (3 charges) | Pluie de flèches · Baliste |
| **Lame**, duelliste au sabre | Taille (combo en 3 coups) · Estoc | Uppercut · Tourbillon | Assaut fulgurant · Assaut focalisé | Éviscération · Lames d'ombre |

![Écran de sélection et loadout](docs/selection.jpg)

### Déplacements
Les compétences de mouvement fonctionnent comme dans *Risk of Rain 2* :
- **l'élan est conservé** : en sortie de roulade, de clignement ou de grappin, tu gardes ta vitesse, qui retombe progressivement au sol et reste longtemps en l'air ;
- elles marchent **au sol comme en l'air** (en l'air, la roulade devient un plongeon et la glissade un bond) ;
- utiliser la compétence utilitaire **lance le sprint** ;
- quelques techniques : sauter pendant une glissade garde toute la vitesse, la charge de Bastion suit la caméra, l'assaut fulgurant de la Lame suit la visée (même vers le haut) et s'enchaîne trois fois, et le grappin projette loin si tu le lâches en sautant.

### Animations
Les animations sont procédurales :
- **survivants** : genoux qui plient, jambes orientées selon la direction de marche (pas chassés, recul), bras qui se balancent au sprint, inclinaison dans les virages, poses propres à chaque compétence (roulade, glissade, coups de sabre, arc bandé, lancer…), réception après un saut, recul quand ils sont touchés, chute à la mort ;
- **monstres** : trot du Rôdeur, dandinement du Cracheur, pas lourds de la Brute et du Colosse (poussière, tremblement), recul quand on les touche, culbute quand ils sont projetés, portail d'apparition, et des cadavres qui basculent, s'enfoncent puis se dissipent.

![Animations : pas chassés, sprint, combo au sabre](docs/animations.jpg)

### Ennemis
- **Rôdeur** : quadrupède rapide qui bondit sur toi.
- **Cracheur** : garde ses distances et crache des orbes.
- **Méduse** : vole en cercle et tire des salves de trois projectiles.
- **Brute** : son onde de choc au sol s'évite en **sautant**.
- **Élites** *Ardent* (brûlure), *Givré* (ralentit, explose en mourant) et *Orageux* (appelle la foudre).
- **Boss** : le **Colosse de Basalte** (ondes de choc, pluie de rochers annoncée au sol, rafale de lasers) et la **Mère-Essaim** (spirales de projectiles, éventails, invocations). Sur la 5e planète, les deux arrivent ensemble.

### Objets
27 objets en trois raretés (**commun**, **rare** et **légendaire**), tous cumulables. Quelques exemples : *Mèche incendiaire* (les ennemis éliminés explosent), *Bobine d'arc* (éclairs en chaîne), *Lames orbitales*, *Essaim de drones*, *Noyau instable* (une explosion tous les 10 coups) ou *Plume de phénix* (une résurrection). Le **Journal** garde la trace des objets déjà découverts.

![Les cinq planètes](docs/planetes.jpg)

### Difficulté
- **Brise** : pour découvrir le jeu. La difficulté monte lentement et la régénération est plus forte.
- **Tempête** : l'expérience prévue.
- **Ouragan** : la difficulté monte vite et la régénération est réduite.

La difficulté suit la formule `(1 + 0,0506 × niveau × minutes) × 1,15^(étape − 1)`. Elle fixe le niveau des ennemis, le prix des coffres et le budget du « directeur » qui fait apparaître les vagues.

## Architecture

```
index.html, css/style.css
js/
  main.js            boucle principale, menus, liaison simulation ↔ rendu ↔ interface
  save.js            sauvegarde locale (réglages, journal, records)
  engine/            moteur 3D maison
    gl.js            rendu WebGL2 instancié, ciel, brouillard, particules, transparences
    geo.js           construction de géométrie low-poly (boîtes, cylindres, icosphères…)
    math.js          vecteurs et matrices
  core/              logique pure, sans DOM ni WebGL (testable dans Node)
    game.js          simulation : joueur, combat, objets, coffres, balise, étapes
    ai.js            comportements des ennemis et des boss
    skills.js        catalogue des compétences (loadout), compétences de mouvement
    director.js      apparition des ennemis à crédits
    terrain.js       terrain procédural, obstacles, placement
    items.js, enemies.js, survivors.js, biomes.js, rng.js
  view/              présentation
    world.js         instances, animations, particules, effets
    models.js        tous les modèles 3D construits en code
    anim.js          animation procédurale (squelette, poses, marche)
    hud.js, camera.js, input.js, audio.js
tests/
  sim.test.mjs       tests de la simulation (npm test)
  bot.mjs            joueur automatique utilisé par les tests
```

La **simulation est séparée du rendu**. La logique ne connaît ni le DOM ni WebGL : elle produit des événements (`shot`, `kill`, `explosion`…) que la vue transforme en effets, en sons et en éléments d'interface. C'est ce découpage qui permet de faire jouer des parties entières par un bot dans Node.

### Moteur
- Tout est dessiné par **instanciation** : un appel de rendu par type de modèle (environ 40 au total, avec 70 000 triangles en combat).
- Faces plates et couleurs par sommet pour le style low-poly, éclairage hémisphérique plus un soleil, léger liseré sur les silhouettes.
- Brouillard exponentiel et brume au ras du sol, ciel en dégradé avec soleil et étoiles.
- Particules additives (étincelles, lueurs) et fumée en mélange alpha.

## Tests

```bash
npm test   # ou : node tests/sim.test.mjs
```

Les tests vérifient :
- les cinq terrains sur plusieurs graines (aucune valeur invalide, assez d'obstacles) ;
- le placement des coffres, des autels et de la balise ;
- les 27 objets réunis pendant 90 s de combat ;
- chaque variante de compétence des 4 survivants, pendant 3 min de jeu ;
- une partie complète jusqu'à la victoire avec chaque survivant, joué par un bot invincible ;
- la survie du bot sans invincibilité, pour avoir une idée de l'équilibrage.

**Mode démo** : ouvrir `index.html?bot` puis lancer une partie. Le bot prend les commandes.

**Console de débogage** (F12) :
```js
derive.give('drones', 3)   // donner un objet
derive.gold(5000)          // de l'or
derive.god()               // invincibilité
derive.game                // état complet de la partie
```

## Pistes pour la suite
- Des survivants à débloquer par des défis (par exemple un ingénieur avec tourelles).
- Des objets d'**équipement** à activer, et des objets « lunaires » à double tranchant.
- Des événements de planète (pluie de météores, nuit, tempête).
- Une manette et des touches configurables.
- Une coopération en ligne (WebRTC). La simulation séparée du rendu s'y prête bien.

---
Projet personnel réalisé en HTML, CSS et JavaScript (modules ES), sans bibliothèque.
