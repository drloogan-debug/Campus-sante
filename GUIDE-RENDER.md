# Mettre Campus Santé en ligne avec Render — guide pas à pas

Durée : environ 30 à 45 minutes. Aucune connaissance technique n'est nécessaire.
Il vous faut : une adresse e-mail, une carte bancaire (pour l'abonnement Render) et le fichier `campus-sante-app.zip`.

Le principe : le code est déposé sur **GitHub** (un site gratuit qui stocke le code), puis **Render** le récupère, le construit et le met en ligne. À chaque modification du code sur GitHub, Render met automatiquement le site à jour.

---

## Étape 1 — Créer un compte GitHub (5 min)

1. Allez sur **https://github.com** et cliquez sur **Sign up**.
2. Saisissez votre e-mail, un mot de passe et un nom d'utilisateur, puis validez le code reçu par e-mail.
3. Choisissez l'offre gratuite (**Free**) si on vous le demande.

## Étape 2 — Déposer le code sur GitHub (10 min)

> **Raccourci :** si vous préférez, créez seulement le dépôt vide (points 1 à 4), donnez-moi son nom, et je dépose le code pour vous.

1. Une fois connecté·e, cliquez sur le **+** en haut à droite, puis **New repository**.
2. **Repository name** : `campus-sante`.
3. Cochez **Private** (le code ne sera visible que par vous).
4. Ne cochez rien d'autre et cliquez sur **Create repository**.
5. Sur votre ordinateur, **décompressez** `campus-sante-app.zip` (clic droit → *Extraire tout*). Ouvrez le dossier `campus-sante-app`.
6. Sur la page GitHub du dépôt, cliquez sur le lien **uploading an existing file**.
7. **Sélectionnez tout le contenu** du dossier `campus-sante-app` (le dossier `public` et tous les fichiers : `server.js`, `package.json`, `package-lock.json`, `Dockerfile`, `render.yaml`, `README.md`…) et **glissez-le** dans la page GitHub.
8. Attendez la fin du chargement, puis cliquez sur **Commit changes** en bas.
9. Vérifiez que la page du dépôt affiche bien le dossier `public` et les fichiers `Dockerfile` et `render.yaml`.

## Étape 3 — Créer un compte Render (5 min)

1. Allez sur **https://render.com** et cliquez sur **Get Started**.
2. Choisissez **GitHub** pour vous inscrire : c'est le plus simple, les deux comptes seront reliés.
3. Autorisez Render à accéder à votre compte GitHub quand c'est demandé. Vous pouvez limiter l'accès au seul dépôt `campus-sante` (**Only select repositories**).
4. Ajoutez une carte bancaire dans **Billing** (menu de votre compte). Elle est nécessaire pour l'offre payante et le disque.

## Étape 4 — Lancer la mise en ligne (10 min, dont l'attente)

1. Dans Render, cliquez sur **New +** (ou **Add new**) puis **Blueprint**.
2. Sélectionnez le dépôt **campus-sante**. Si vous ne le voyez pas, cliquez sur **Configure account** pour donner l'accès au dépôt.
3. Render lit le fichier `render.yaml` et affiche ce qu'il va créer :
   - un service web **campus-sante** (offre *Starter*, région Francfort) ;
   - un disque **campus-data** de 5 Go, qui conserve la base de données et vos supports.
4. Donnez un nom au Blueprint (par exemple `campus-sante`) et cliquez sur **Apply** (ou **Deploy Blueprint**).
5. La première construction prend **5 à 10 minutes** (installation de LibreOffice). Vous pouvez suivre l'avancement dans l'onglet **Logs**. C'est terminé quand le statut passe à **Live** et que les journaux affichent « Campus Santé en ligne ».

## Étape 5 — Ouvrir la plateforme et créer le compte administrateur (2 min)

1. En haut de la page du service, cliquez sur l'adresse du site, du type `https://campus-sante-xxxx.onrender.com`.
2. La page **Bienvenue** s'affiche : indiquez le nom de votre structure, votre nom, votre e-mail, votre profession et un mot de passe solide.
3. Cliquez sur **Créer la plateforme**. Vous êtes administrateur.

> Faites cette étape **tout de suite** après la mise en ligne : le premier compte créé devient administrateur.

## Étape 6 — Régler la plateforme (5 min)

1. Menu **Paramètres** : vérifiez le nom de la structure, l'objectif annuel d'heures, la liste des professions, et décidez si l'inscription libre reste ouverte.
2. Menu **Utilisateurs** : créez les comptes des formateurs (rôle *Formateur*). Notez le mot de passe provisoire affiché et transmettez-le à chacun ; ils pourront le changer dans **Mon profil**.
3. Importez vos participants avec une liste CSV si vous en avez une (format expliqué sur la page).
4. Menu **Modules** : créez votre premier module, ou faites un essai avec un collègue.

---

## Facultatif — Utiliser votre propre adresse (ex. formation.votre-structure.org)

1. Achetez un nom de domaine (chez OVH, Gandi, Namecheap…) ou demandez un sous-domaine à votre service informatique.
2. Dans Render, ouvrez le service → **Settings** → **Custom Domains** → **Add Custom Domain**, et saisissez l'adresse.
3. Render indique un enregistrement **CNAME** à créer chez le fournisseur du domaine. Créez-le dans l'espace DNS de ce fournisseur.
4. Après validation (quelques minutes à quelques heures), Render installe le certificat HTTPS automatiquement.
5. Dans **Environment**, ajoutez la variable `PUBLIC_URL` avec la valeur `https://formation.votre-structure.org`, pour que les QR codes des attestations pointent vers la bonne adresse. Enregistrez : le service redémarre.

## Au quotidien

- **Coût** : environ 7 $/mois pour le service *Starter* + 0,25 $/Go/mois pour le disque (5 Go ≈ 1,25 $). Vérifiez les tarifs actuels sur render.com/pricing.
- **Espace disque** : si le disque se remplit (beaucoup de vidéos), augmentez sa taille dans le service → **Disks**. On peut agrandir un disque, mais pas le réduire.
- **Mémoire** : si un PowerPoint volumineux ne se convertit pas, exportez-le en PDF depuis PowerPoint (*Fichier → Exporter → PDF*) et chargez le PDF. Si cela arrive souvent, passez à l'offre *Standard* dans **Settings → Instance Type**.
- **Sauvegardes** : Render prend des instantanés réguliers du disque, restaurables depuis l'onglet **Disks**. Exportez en plus le rapport CSV chaque mois depuis **Rapports**.
- **Mises à jour** : quand le code est modifié sur GitHub, Render reconstruit et redéploie le site automatiquement. Le site est indisponible environ une minute pendant le redémarrage : préférez un moment calme.
- **Mot de passe oublié** : l'administrateur ouvre **Utilisateurs**, clique sur **Lien de mot de passe** et transmet le lien à la personne (valable 72 h).

## En cas de problème

| Symptôme | Que faire |
|---|---|
| La construction échoue | Vérifiez dans GitHub que `Dockerfile`, `render.yaml`, `package.json`, `package-lock.json`, `server.js` et le dossier `public` sont bien à la racine du dépôt, pas dans un sous-dossier `campus-sante-app`. |
| La page affiche « Serveur injoignable » | Le service redémarre ou s'est arrêté : regardez l'onglet **Logs** dans Render. |
| La connexion échoue sans message | Vérifiez que vous utilisez bien l'adresse en `https://`. |
| Un PowerPoint ne passe pas | Exportez-le en PDF et chargez le PDF. |
