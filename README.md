# Fiching · App web de registro de pesca

![Cloudflare](https://img.shields.io/badge/Cloudflare-Pages%20%2B%20D1%20%2B%20R2-F38020) ![JavaScript](https://img.shields.io/badge/JavaScript-ES%20modules-F7DF1E) ![PWA](https://img.shields.io/badge/PWA-Android%20%26%20iOS-5A0FC8) ![Vibecoding](https://img.shields.io/badge/desarrollo-vibecoding%20con%20IA-orange)

Soy aficionado a la pesca y quería una app para llevar el registro de mis salidas con los amigos. Fiching es una web instalable en el móvil (Android e iOS) donde apuntamos capturas, picadas y salidas, vemos el estado de los ríos y embalses y la predicción del tiempo del sitio donde estamos.

> Proyecto de **vibecoding**: lo desarrollé programando con ayuda de IA, partiendo de una primera bitácora que ya tenía publicada.

## Funcionalidades

- **Bitácora de capturas** con foto, especie, peso y lugar. Identificación de la especie con IA (Workers AI).
- **Salidas y picadas** en tiempo real, con modo equipo para pescar en grupo.
- **Datos de ríos y embalses** del SAIH Guadalquivir (caudal, nivel, volumen) junto al punto de pesca.
- **Previsión del tiempo** de AEMET, fase lunar y horas de sol.
- **Ranking** entre amigos y panel de administración.
- Usuarios con apodo y PIN, y PWA instalable.

## Tecnologías

Cloudflare Pages Functions (API), base de datos D1 (SQLite), almacenamiento de fotos en R2, Workers AI, JavaScript sin frameworks, Python para preparar los datos geográficos de la cuenca.

## Cómo ejecutarlo

```bash
npm install
cp .dev.vars.example .dev.vars
node test/mock-upstream.mjs   # simula AEMET y SAIH en local
npm run dev
```

El despliegue en Cloudflare está explicado en [DESPLIEGUE.md](DESPLIEGUE.md). Las claves (AEMET) se guardan como secretos de Cloudflare, nunca en el código.

## Autor

**David Alberto Cruz Barranco** · Técnico Superior en ASIR y DAM · Córdoba
