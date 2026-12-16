# Fiches Poilus — application Android

Emballage **natif Android** (Capacitor 9) de l'application web `../fiches`.
Le code de l'app (écrans, questionnaire, relances) est **uniquement** dans `../fiches` :
ce dossier ne contient que le projet Android et les scripts de build.

## Installer sur le téléphone
Ouvrir la page **Releases → « Fiches Poilus — application Android »** du dépôt GitHub depuis le téléphone,
toucher `FichesPoilus.apk`, autoriser l'installation d'applications inconnues pour le navigateur.
Les mises à jour s'installent par-dessus : les fiches sont conservées.

## Ce que le natif ajoute à la version web
- icône sur l'écran d'accueil, plein écran, bouton retour Android ;
- **notifications à 9 h** le jour de chaque relance (anniversaire, vaccin…) ;
- export de sauvegarde / agenda via la feuille de partage Android (Drive, Gmail, WhatsApp…) ;
- sauvegarde automatique Android (Google) des données de l'app si elle est activée sur le téléphone.

## Build
Fait automatiquement par GitHub Actions (`.github/workflows/fiches-android.yml`) à chaque modification
de `fiches/` : build → test e2e dans un émulateur Android → publication de l'APK.

En local (Node 24, JDK 21, SDK Android) :
```bash
npm ci && npm run apk   # → android/app/build/outputs/apk/release/app-release.apk
```

## Signature
Android n'accepte une mise à jour que si l'APK est signé avec **la même clé** (sinon : désinstaller → perte des fiches).
La clé privée n'est **jamais** dans le dépôt (public) : elle est fournie à la CI par 4 secrets GitHub
(Settings → Secrets and variables → Actions) :
`FICHES_KEYSTORE_B64` (fichier .jks en base64), `FICHES_KEYSTORE_PASSWORD`, `FICHES_KEY_ALIAS`, `FICHES_KEY_PASSWORD`.

Créer une clé (une fois, à conserver précieusement) :
```bash
keytool -genkeypair -keystore prive.jks -alias fiches -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 prive.jks   # → valeur du secret FICHES_KEYSTORE_B64
```
Sans ces secrets, la CI signe avec une clé temporaire : l'APK s'installe, mais chaque mise à jour
demande Réglages → Exporter, désinstaller, installer le nouvel APK, Réglages → Importer.
N'installez **que** l'APK de la page Releases de ce dépôt.

iPhone : pas d'APK possible (Apple impose un compte développeur payant) → utiliser la version web
`https://mission-poilus.com/fiches/` puis Safari → Partager → « Sur l'écran d'accueil ».
