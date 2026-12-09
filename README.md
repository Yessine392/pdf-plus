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
