<p align="center">
  <a href="https://bacwrapped.josvar.com"><img src="docs/banner.png" alt="BAC Wrapped" width="100%"></a>
</p>

# BAC Wrapped

BAC Wrapped arma el resumen de tu año en plata a partir de tus estados de cuenta en PDF o de listas de transacciones en Excel o CSV, y lo cuenta como historias animadas en formato vertical que se pueden compartir. El sitio está publicado en [bacwrapped.josvar.com](https://bacwrapped.josvar.com).

<p align="center">
  <img src="src/upload/intro/stills/cover.webp" width="150" alt="Portada de una historia: Tu año en plata 2026">
  <img src="src/upload/intro/stills/top-merchants.webp" width="150" alt="Historia con los cinco comercios donde más se gastó">
  <img src="src/upload/intro/stills/big-night.webp" width="150" alt="Historia con la salida más cara del año">
  <img src="src/upload/intro/stills/weekdays.webp" width="150" alt="Historia con las compras por día de la semana">
  <img src="src/upload/intro/stills/travel.webp" width="150" alt="Historia con los países donde se usó la tarjeta">
</p>

Las imágenes de arriba son del año de ejemplo del sitio, que tiene datos inventados.

BAC Wrapped es un proyecto independiente creado por [Joseph Vargas](https://josvar.com). No está afiliado a BAC ni a ningún otro banco, y los nombres y las marcas de los bancos pertenecen a sus dueños.

## Cómo funciona

El sitio es una aplicación de una sola página hecha con React, TypeScript y Vite, y casi todo el trabajo ocurre en el navegador. El recorrido de un estado de cuenta tiene cuatro pasos.

1. La página extrae el texto de cada PDF con pdf.js, y un lector por banco lo convierte en movimientos. Hay lectores para BAC, BCR, Promerica, Davibank, Davivienda, Banco Nacional y Credisiman. Un PDF que une varios estados de cuenta se separa en sus estados antes de leerlo. Una lista de transacciones en Excel o CSV se lee en el navegador, con la estructura que un modelo de lenguaje deduce de una muestra de sus filas.
2. El código de `src/insights` calcula el resumen del año con esos movimientos: totales, comercios, categorías, suscripciones, viajes y transferencias SINPE.
3. El reproductor muestra hasta 24 historias, animadas con GSAP. Una historia se omite cuando faltan sus datos.
4. Las imágenes para compartir se dibujan en un canvas.

El servidor es un Cloudflare Worker que sirve los archivos del sitio y cinco rutas bajo `/api`. Las cuatro primeras llaman a modelos de lenguaje por medio de OpenRouter, y los modelos se configuran en `wrangler.jsonc`.

| Ruta | Para qué sirve |
|---|---|
| `/api/enrich` | Clasifica por tipo los comercios que las reglas del código no reconocen. |
| `/api/narrate` | Escribe los textos personalizados de las historias. |
| `/api/extract` | Lee un archivo que ningún lector entiende: otro banco, un PDF escaneado o una foto. |
| `/api/table` | Lee la estructura de una lista de movimientos en Excel o CSV a partir de una muestra de sus filas. |
| `/api/fx` | Devuelve el tipo de cambio del BCCR de los días que no vienen incluidos en el sitio. |

## Cómo correrlo

Se necesita Node 24 y pnpm. El archivo `mise.toml` fija la versión de Node, para quien use mise.

```bash
pnpm install
pnpm dev
```

La página queda en `http://localhost:5173`. Con solo esos dos comandos ya lee los estados de cuenta de los bancos con lector, arma el resumen con los nombres y los textos incluidos en el código, y muestra el año de ejemplo.

Las rutas de `/api` necesitan el Worker, que corre aparte y usa una llave de OpenRouter. Primero se crea el archivo `.dev.vars` en la raíz del repo, y después se levanta el Worker en otra terminal.

```bash
echo "OPENROUTER_API_KEY=tu-llave" > .dev.vars
pnpm dev:worker
```

El Worker queda en el puerto 8787, y el servidor de Vite le pasa las solicitudes de `/api`.

En desarrollo hay dos direcciones que abren el reproductor sin pasar por la página de inicio.

- `/?demo=sample` abre el año de ejemplo. Con `&story=<id>` empieza en una historia, y los identificadores están en `src/stories/ids.ts`.
- `/?demo=local` arma el resumen con los PDF de BAC que haya en `demo-data/cc` y `demo-data/bank`. La carpeta `demo-data/` no está en el repo, así que cada quien pone ahí sus propios archivos.

## Otros comandos

| Comando | Qué hace |
|---|---|
| `pnpm check` | Revisa los tipos, corre oxlint y corre las pruebas con Vitest. |
| `pnpm build` | Genera el sitio en `dist/`. |
| `pnpm deploy` | Genera el sitio y lo publica con Wrangler. |
| `pnpm fx:update` | Actualiza los tipos de cambio incluidos en `public/fx/`. |

Algunas pruebas usan los archivos de `demo-data/`, y se omiten solas cuando la carpeta no existe.

Para publicar una copia propia hay que cambiar en `wrangler.jsonc` la cuenta, el dominio y el espacio de KV, y guardar la llave con `wrangler secret put OPENROUTER_API_KEY`.

## Estructura del repo

| Carpeta | Contenido |
|---|---|
| `src/parser` | Los lectores de PDF por banco y la lectura con modelos de lenguaje. |
| `src/insights` | El cálculo del resumen del año y las reglas que reconocen comercios. |
| `src/stories` | Las historias y las piezas que comparten. |
| `src/player` | El reproductor. |
| `src/share` | Las imágenes para compartir. |
| `src/upload` | La página de inicio. |
| `src/sample` | El año de ejemplo. |
| `worker` | El Worker y sus rutas. |
| `scripts` | Tareas sueltas, como generar el video de presentación con `node scripts/intro-video.mjs`. |

Los archivos `PRODUCT.md` y `DESIGN.md` describen el producto y su sistema de diseño, y `docs/research` guarda las notas de los experimentos de lectura de estados de cuenta con modelos de lenguaje.

## Licencia

El código de este repo se publica bajo la licencia [PolyForm Noncommercial 1.0.0](LICENSE.md). La licencia permite usarlo, modificarlo y distribuirlo para fines no comerciales, y no permite el uso comercial.

Required Notice: Copyright 2026 Joseph Vargas (https://josvar.com)

Las tipografías de `public/fonts` tienen su propia licencia, la SIL Open Font License, y su texto está en esa misma carpeta.
