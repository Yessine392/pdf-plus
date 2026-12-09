# PDF +

Outils PDF 100 % dans le navigateur : les documents ne quittent jamais l'appareil.
Code propriétaire, tous droits réservés (voir LICENSE).

## Organisation

- `src/` : sources lisibles (à modifier ici, jamais dans `dist/`).
- `build/build.mjs` : construit `dist/`, la seule partie publiée. Le code de l'application y est minifié,
  obfusqué et verrouillé sur le domaine officiel (liste `DOMAINS` dans le script : ajoutez-y tout futur domaine
  personnalisé, sinon l'application redirigera vers https://pdf-plus-umber.vercel.app).
- `vercel.json` : Vercel lance `npm ci && npm run build` puis publie `dist/`, avec les en-têtes de sécurité
  (CSP stricte, HSTS, interdiction d'affichage dans une iframe, etc.).

## Tester en local

    npm ci
    npm run build -- --dev      # la version --dev autorise aussi localhost
    npx serve dist

## Statistiques d'audience

L'application compte les outils ouverts avec Vercel Web Analytics (sans cookie, sans contenu de fichier, URL réduite à
`/<outil>`). Il faut l'activer une fois dans Vercel : projet → Analytics → Enable. Les visiteurs peuvent la couper dans le
pied de page ; « Do Not Track » et « Global Privacy Control » sont respectés.

## Bibliothèques ajoutées

- `src/vendor/qrcode.min.js` : qrcode-generator 2.0.4 (MIT, Kazuhiko Arase), génération des QR codes de partage.
- `src/vendor/jsQR.min.js` : jsQR 1.4.0 (Apache-2.0), lecture des QR codes avec la caméra.

## Tests automatiques

    npm ci
    npx playwright install chromium   # une seule fois
    npm test

`npm test` construit une version `--dev` dans `.test-dist/`, la sert avec les mêmes en-têtes que Vercel (CSP comprise,
`tests/server.mjs`) et lance les tests de bout en bout de `tests/app.spec.mjs` : scanner express jusqu'au PDF cherchable,
OCR multilingue, rognage, PDF vers Excel et PowerPoint, signets, signature certifiée et vérification, brouillons,
bouton Annuler, menu Partager, traduction anglaise et accessibilité (axe-core). GitHub Actions les lance à chaque PR
(`.github/workflows/tests.yml`).

`tests/fixtures/test-only-cert.p12` est un certificat auto-signé jetable (mot de passe `secret`), uniquement pour les tests.

## Bibliothèques ajoutées

- `src/vendor/pptxgen.min.js` : PptxGenJS 4.0.1 (MIT), pour PDF en PowerPoint.
- `src/vendor/forge.min.js` : node-forge 1.4.4 (BSD-3-Clause), pour la signature certifiée et sa vérification.
- `src/tessdata/*.traineddata.wasm` : dictionnaires Tesseract 4.0.0_best_int (Apache-2.0). Seuls `fra` et `eng` sont
  mis en cache à l'installation ; les autres langues sont téléchargées au premier usage.
