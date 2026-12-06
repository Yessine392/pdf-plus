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
