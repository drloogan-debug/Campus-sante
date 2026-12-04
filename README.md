# Campus Santé — plateforme de formation continue

Plateforme de formation en ligne des agents du district sanitaire de Béoumi.

Application web autonome de formation continue pour les professionnels de santé.
Les comptes utilisateurs sont gérés par la plateforme elle-même (e-mail + mot de passe) :
aucun compte externe n'est nécessaire.

## Fonctionnalités

**Participants**
- Inscription libre (activable) ou compte créé par l'administrateur ; profil avec profession et service.
- Tableau de bord : objectif annuel d'heures, liste « À faire » (formations obligatoires, échéances, retards), catalogue avec recherche et filtres.
- Parcours en 5 étapes : pré-test → supports → post-test → évaluation → attestation.
- Lecteur intégré : PDF, PowerPoint (converti en PDF), vidéo ; plein écran, chapitres, suivi de lecture.
- Tests à choix unique, choix multiple ou vrai/faux ; ordre aléatoire, durée limitée et nombre de tentatives optionnels ; correction détaillée avec explications.
- Évaluation à chaud (contenu, pédagogie, plateforme, recommandation) puis **évaluation à distance** de l'application dans la pratique (après N jours).
- Attestation PDF avec code et QR code de vérification ; relevé individuel de formation en PDF.
- Espace « Questions & échanges » par module, avec réponses des formateurs.

**Formateurs**
- Création de modules : informations, plusieurs supports (glisser-déposer), éditeur de questions, import rapide de questions en texte, reprise du pré-test dans le post-test, duplication.
- Diffusion : brouillon/publié, catalogue ouvert ou restreint, affectations obligatoires par profession, service ou personne avec échéance.
- Rapports : par module, par participant, par groupe (profession, service), détail d'un module (acquis, analyse des questions, satisfaction, NPS, application à distance, obstacles), échéances et retards, fiche individuelle, export CSV pour Excel.

**Administrateurs**
- Gestion des comptes (création, import CSV, rôles, désactivation, lien de réinitialisation du mot de passe).
- Paramètres : nom de la structure, inscription libre, objectif annuel d'heures, liste des professions.

## Installation

### Sur Render (recommandé, sans administration de serveur)
Suivez **[GUIDE-RENDER.md](GUIDE-RENDER.md)** : le fichier `render.yaml` crée automatiquement le service et son disque persistant.

### Avec Docker (recommandé)
```bash
docker build -t campus-sante .
docker run -d --name campus-sante -p 3000:3000 -v campus-data:/data \
  -e PUBLIC_URL=https://formation.votre-structure.org -e COOKIE_SECURE=1 campus-sante
```

### Sans Docker
Prérequis : Node.js 22.5 ou plus récent ; LibreOffice (facultatif mais recommandé, pour convertir les PowerPoint en PDF fidèles).
```bash
npm ci --omit=dev
npm start
```
Ouvrez http://localhost:3000 : la première visite crée le compte administrateur.

### Variables d'environnement
| Variable | Rôle | Défaut |
|---|---|---|
| `PORT` | Port d'écoute | `3000` |
| `DATA_DIR` | Dossier de la base SQLite et des fichiers téléversés | `./data` |
| `PUBLIC_URL` | Adresse publique (liens de vérification des attestations et de réinitialisation) | adresse de la requête |
| `COOKIE_SECURE` | `1` pour des cookies réservés au HTTPS (à activer en production) | désactivé |
| `MAX_UPLOAD_MB` | Taille maximale d'un support | `200` |
| `SOFFICE` | Chemin de LibreOffice | `soffice` |

### Mise en production
- Placez l'application derrière un serveur HTTPS (Caddy, Nginx, ou l'hébergeur), puis activez `COOKIE_SECURE=1`.
- Sauvegardez régulièrement le dossier `DATA_DIR` (base `campus.db` et dossier `uploads`).
- Hébergeurs adaptés : un petit serveur virtuel (VPS), ou un service qui exécute des conteneurs Docker avec un disque persistant.

## Sécurité
- Mots de passe hachés (scrypt), sessions par cookie `HttpOnly`, limitation des tentatives de connexion.
- Protection CSRF par en-tête dédié, en-têtes de sécurité (CSP, anti-iframe).
- Les bonnes réponses ne sont jamais envoyées au navigateur avant la correction ; le score est calculé sur le serveur.
- Les supports ne sont accessibles qu'aux utilisateurs connectés autorisés.

## Limites connues
- Pas d'envoi d'e-mails : les identifiants et liens de réinitialisation sont générés par l'administrateur et transmis par vos canaux habituels.
- Sans LibreOffice, les PowerPoint .pptx sont affichés en version simplifiée (texte et images) et les .ppt ne sont pas acceptés.
