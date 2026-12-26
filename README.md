# Commit Run

Escribe un usuario de GitHub y corre por su historial en 3D. Los días con commits son torres; los días vacíos crían bugs.

**Jugar: https://commit-run.pages.dev**

[![Ver el vídeo](brag-output/brag.jpg)](brag-output/brag.mp4)

En español, inglés y francés, con teclado o pantalla táctil.

## Desarrollo

```bash
npm install
npm test
npm run dev
```

Para entrar con GitHub y guardar en el ranking hace falta un `.dev.vars` con `SESSION_SECRET`, `GITHUB_CLIENT_ID` y `GITHUB_CLIENT_SECRET`.

- `public/`: el juego (Three.js, sin compilación)
- `functions/`, `server/`, `ranking/`, `card/`: sesión, ranking y tarjetas para compartir (Cloudflare Pages y Durable Objects)
- `brag-output/`: los vídeos de lanzamiento y cómo se hicieron, música incluida

Hecho por [elblogbruno](https://brunomoya.com). Más juegos en la [sala de juegos](https://brunomoya.com/juegos/).
