# Xarxa · visor del transport públic de Catalunya

Mapa web amb totes les línies de transport públic de Catalunya (metro, FGC, Rodalies,
regionals, TRAM, funiculars, bus TMB, bus AMB, bus urbà, bus interurbà i autocars),
amb filtres per xarxa / operador / línia, cercador de línies i parades i fitxa de cada línia.

**Web: <https://xarxa.deiyx.cat>** (GitHub Pages amb domini propi: registre `CNAME xarxa → rellenos.github.io` a la
zona DNS de deiyx.cat, a Dinahosting, i *Settings → Pages → Custom domain* al repositori).

> **Eina no oficial**, sense vinculació amb la Generalitat, l'ATM ni els operadors. Alguns traçats són aproximats i les
> dades poden estar desactualitzades: consulteu sempre l'operador. (La web mostra aquest avís la primera visita i a
> la pàgina d'informació, icona ⓘ de la capçalera.)

## Ús

```sh
npm install
npm run data     # descarrega el GTFS i genera public/data/*  (--refresh per tornar a descarregar)
npm run dev      # http://localhost:5173
npm run build    # web estàtica a dist/
```

## Publicació (GitHub Pages)

`.github/workflows/deploy.yml` construeix les dades i la web i la publica a GitHub Pages a cada push a `main`,
cada dilluns (GTFS nous) i a mà (*Actions → Run workflow*). Cal activar-ho un cop a *Settings → Pages → Source:
GitHub Actions*. `public/data/` no es versiona: el workflow el genera. Les dades d'OpenStreetMap i ICGC es
llegeixen de `data/raw/` (per actualitzar-les: `npm run data -- --refresh` en local i commit). Les rutes per
carretera d'OSRM es guarden a la cache d'Actions (llavor: `data/cache/osrm-routes.json`).

### Actualització automàtica (Cloudflare Worker)

El `schedule:` de GitHub Actions és "best effort" i en aquest repositori no s'ha executat mai. Per no dependre'n,
`ops/cron-worker/` és un Worker de Cloudflare que dilluns i dijous a les 04:37 UTC llança el workflow amb
`workflow_dispatch`. Per activar-lo:

1. GitHub → Settings → Developer settings → *Fine-grained tokens* → token nou només per a `xarxa-cat`, amb
   **Actions: Read and write** (i caducitat d'un any, per exemple).
2. Cloudflare → Workers & Pages → *Create* → Worker `xarxa-cron` → enganxar `worker.js` → *Deploy*.
3. Al Worker: *Settings → Variables and Secrets* → secret `GITHUB_TOKEN` amb el token;
   *Settings → Trigger events* → *Cron* → `37 4 * * MON,THU`.

(Amb wrangler: `cd ops/cron-worker && npx wrangler deploy && npx wrangler secret put GITHUB_TOKEN`.)
Si les dades tenen més de 8 dies, el peu del visor ho indica ("dades de fa N dies").

## Dades

- Font principal: GTFS agregat de l'**ATM** "Autobusos i trens de Catalunya" (Punt d'Accés Nacional),
  descarregat sense clau des del mirall de Mobility Database:
  `https://files.mobilitydatabase.org/mdb-2826/latest.zip` (~95 MB).
  Inclou ~200 operadors: TMB, FGC, Rodalies, Renfe regionals, TRAM, AMB, bus interurbà de la
  Generalitat i busos urbans (Girona, Lleida, Tarragona, Reus, Sabadell, Mataró…).
- Les línies franceses (.liO / Hérault) que porta el feed s'exclouen.
- **Llarga distància i internacional** (ferrocarril): Renfe AV/LD/MD (fitxer oficial de Renfe, `ssl.renfe.com/gtransit/Fichero_AV_LD`, actualitzat cada dia; el mirall mdb-2620 es va aturar a l'octubre de 2026), Ouigo (mdb-2785) i iryo (mdb-3645),
  només rutes que creuen la frontera de Catalunya. Renfe i Ouigo no publiquen traçat: es calcula sobre la xarxa
  ferroviària d'OpenStreetMap (`scripts/railroute.mjs`, A* sobre les vies dins el requadre del mapa, preferint alta
  velocitat per AVE/Euromed/Alvia/Ouigo). Fora del requadre la línia es talla a la vora. Cache: `data/raw/osm-rail.json`.
  Al panell: operador (Renfe, Ouigo, iryo) i, dins de Renfe, el producte (AVE, Avlo, Alvia, Euromed, Intercity,
  Regional, Regional Exprés) segons el `route_short_name` (`service` a `FEEDS`).
- **Exprés.cat**: les línies de bus interurbà amb número `e1`, `e2`… (no AMB) van a un grup propi, agrupades per empresa.
- **Línies estatals**: feed nacional d'ALSA (`https://files.mobilitydatabase.org/mdb-2825/latest.zip`). Només les rutes
  amb parades dins i fora de Catalunya que l'ATM no porta (Barcelona–Madrid, –Saragossa, –Andalusia…). Els feeds
  d'Avanza (VAC-124 Osca–Lleida, VAC-245 Osca–Barcelona) estan caducats (2024) i no s'inclouen.
- `scripts/groups.mjs` decideix a quina xarxa del panell va cada ruta (afegir municipis urbans a `URBAN`).
  Els busos AMB, interurbans i de llarga distància s'agrupen per empresa/grup (`BRANDS`: Moventis,
  Sagalés, Alsa, Monbus, Direxis…) i, a dins, per filial o àmbit (`AREA_ALIASES` unifica noms escrits diferent).
  Els autònoms amb una sola línia van a "Petits operadors".
- Línies duplicades (mateixa empresa + mateix número + mateixa zona, venen del feed de la Generalitat i del de
  l'operador) es fusionen en una.
- `scripts/build-data.mjs` tria els traçats representatius de cada línia (fins a 30 variants per sentit; les cobertes
  per una de més llarga es descarten), els simplifica i genera els fitxers. Les parades surten de **totes** les
  variants, també les d'una sola expedició al dia (ramals a pobles petits com la L0573 a Pratdip o Riudecanyes):

  - `index.json` – línies, xarxes i parades (per al panell i el cercador)
  - `lines.geojson` – traçats (una feature per línia)
  - `stops.geojson` – parades
- Línies sense traçat oficial (autocars Alsa, urbans de Reus i Tarragona…) es calculen per carretera
  entre parades amb el servidor públic d'OSRM (1 petició/s). El resultat es desa a `data/cache/osrm-routes.json`
  i només es torna a demanar si canvien les parades.
  També els traçats oficials que només uneixen les parades amb rectes (més de la meitat de la longitud en trams
  de més de 600 m i menys de 4 punts per km, sense comptar punts repetits a menys de 25 m, com els de Cots Alsina
  a la Segarra): es tracen per carretera amb
  les parades del viatge.
- **Línies en projecte / construcció**: de les vies d'OpenStreetMap amb `railway=construction|proposed`
  (Overpass API, `scripts/planned.mjs`). Es desa a `data/raw/osm-planned.json`; `--refresh` les torna a baixar.
  `NAME_ALIASES` / `UNNAMED_PROJECTS` agrupen trams que formen part del mateix projecte.

- **Filtres** (pestanya Xarxes): nocturns (`N1`, `N-80`… o "nocturn" al nom), exprés.cat, a demanda (`TAD` al nom o
  parades amb `pickup_type`/`drop_off_type` = 2), accessibles (≥ 90 % d'expedicions amb `wheelchair_accessible` = 1;
  FGC, Rodalies i molts operadors no ho publiquen) i comarca / municipi (cada parada se situa dins els límits ICGC →
  camp `mu` de cada línia, `places` a `index.json`). Els tipus de servei se sumen; accessibilitat i lloc restringeixen.

- **Horaris i freqüència** (`scripts/timetable.mjs` → `public/data/horaris.json`, carregat en obrir una línia): per a
  cada línia, sortides en un dia feiner, dissabte i diumenge (calendari GTFS: `calendar` + `calendar_dates` +
  `frequencies`). Es proven 12 dimarts–dijous, 6 dissabtes i 6 diumenges al voltant del dia del build (sense festius) i
  cada línia agafa el dia amb més servei, perquè obres o forats puntuals del feed no la deixin buida. Si una línia no
  circula en cap d'aquests dies (feed antic al mirall, com passa amb Ouigo), s'agafen les seves últimes setmanes i la fitxa
  avisa que les dades són antigues. Sense `direction_id` (Rodalies) el sentit es dedueix d'on va cada tren.
  Resultat: nombre de sortides, primera i última, interval mitjà en hora punta (7–9.30 h) i de 9.30 a 20 h, i
  sortides per hora. A `index.json`, `pk` (minuts entre sortides en hora punta, feiner) alimenta el filtre *Freqüents*
  (≤ 15 min).
- **Mòbil**: el panell és una fulla inferior amb tres alçades (mínima, mitja i completa); s'arrossega per la nansa o la capçalera, tocar la nansa amplia o redueix, i en cercar s'obre del tot.
- **Aparença del panell** (Capes): automàtica (segueix el sistema), clara o fosca; colors com a variables a `src/style.css`.
- **Bicis compartides** (Capes → Transport, `scripts/bike.mjs`): posició de les estacions de Bicing, AMBici, Ganxeta
  (Reus) i Girocleta (Girona) des de l'API de [CityBikes](https://api.citybik.es) a cada build → `public/data/bici.json`.
  La disponibilitat (bicis, elèctriques, ancoratges) la demana el navegador a CityBikes en directe, només per als
  sistemes que es veuen al mapa i com a molt cada 2 minuts. Dott (Tarragona) no s'inclou: són vehicles sense estació.
- **Carrils bici** (`scripts/bikelanes.mjs` → `public/data/carrils-bici.geojson`, 3 MB, es carrega en activar la capa):
  OpenStreetMap via Overpass per a tot Catalunya. Vies ciclistes separades i amb `cycleway(:left|:right|:both)=track`
  (segregat), `=lane` (pintat a la calçada), camins i carrers amb `bicycle=designated` o `shared_lane` (compartit), i
  en construcció o projectats. ≈2.027 km segregats + pintats i 583 km compartits (nov. 2026), en línia amb
  carrilbici.opendata.cat. Cache: `data/raw/osm-bike.json` (`--refresh` per tornar-la a baixar).
- **Nivell de servei** (Capes → Anàlisi): les línies es pinten i engruixen segons `pk` (minuts entre sortides en hora
  punta d'un dia feiner) i les freqüents es dibuixen a sobre; cada parada porta `sv`, els passos en dia feiner (sentit
  amb més servei) sumant totes les seves línies. Parada **freqüent** = 52+ passos de 7 a 20 h (4 per hora), que és la
  que fa servir la cobertura «parada freqüent a ≤500 m» (71,3 % de la població).
- **Cobertura** (Capes → Anàlisi, `scripts/coverage.mjs`): població georeferenciada de l'Idescat (Cens 2025, graella
  de 62,5–250 m en UTM 31N; quadrícules < 17 persones amagades → es compten com 8) creuada amb les parades de les línies
  en servei. Per municipi: % de població a ≤500 m d'una parada i a ≤1 km de tren / metro / tram, i punts de població
  sense parada a prop → `public/data/cobertura.geojson` i `coverage` / `places.munis[].{p,cb,cr,sc}` a `index.json`.
  La graella es baixa a `data/raw/idescat/` (no versionat). No té en compte la freqüència del servei.
- **Novetats** (filtre *Novetats*, `scripts/news.mjs`):
  - *Línies noves*: `data/seen-routes.json` registra cada línia (xarxa + empresa + número) el primer dia que apareix.
    Les que apareixen després del dia d'inici del registre es marquen "Nova" durant 60 dies. El workflow fa commit del
    registre a cada execució. (La data del calendari GTFS no serveix: molts operadors retallen el feed a cada publicació.)
  - *Encara no circula*: primer dia de servei (`calendar.txt` + `calendar_dates.txt`) posterior al dia del build → "Aviat".
  - *Bus anunciat*: `data/announced.json`, línies anunciades en notes de premsa que encara no són al GTFS, traçades per
    carretera (OSRM) entre les parades anunciades. Cada entrada porta estat (`servei` / `anunciat` / `previst`), data,
    font i `approx` si el traçat és una suposició. Amb `match` s'amaguen soles quan una línia GTFS amb el mateix número
    serveix els dos extrems. Per afegir-ne: copiar una entrada i posar les coordenades de les parades.

Per afegir un altre feed GTFS, afegeix-lo a `FEEDS` a `scripts/build-data.mjs`.

- **Límit de Catalunya**: relació OSM 349053 via Nominatim, desat a `data/raw/catalunya-boundary.json` i
  convertit a `public/data/catalunya.geojson` (contorn + màscara per enfosquir l'exterior).

- **Zones tarifàries ATM**: sector de cada parada (`areas.txt` + `stop_areas.txt` del feed ATM). Cada municipi
  (límits de l'ICGC 1:250.000, `data/raw/icgc/`) pren el sector majoritari de les seves parades →
  `public/data/zones.geojson`. Municipis sense parades amb sector queden sense color.

- **Àrea Metropolitana de Barcelona**: els 36 municipis (`AMB_MUNICIPALITIES` a `scripts/build-data.mjs`) dels límits
  ICGC. El perímetre es calcula unint-los (arestes compartides s'eliminen) i només es dibuixa la frontera terrestre
  → `public/data/amb.geojson`.

- **Estacions i intercanviadors** (`scripts/stations.mjs`): estacions de tren (`railway=station`) i d'autobusos
  (`amenity=bus_station`) d'OpenStreetMap, amb les línies pròpies que paren a prop (180 m tren, 250 m bus).
  Intercanviador = dues famílies ferroviàries (Renfe, FGC, Metro, TRAM) o tren + oferta de bus gran. Les de metro/tramvia
  només entren si són intercanviador. Es fusionen duplicats i es classifiquen en 3 nivells d'importància (zoom).
  Cache: `data/raw/osm-stations.json` → `public/data/stations.geojson`.

- **Províncies, comarques i vegueries**: unint els municipis ICGC pels camps `CODIPROV`, `CODICOMAR` i `CODIVEGUE`
  (`writeDivision`) → `public/data/{provincies,comarques,vegueries}.geojson` (polígons, fronteres i punt d'etiqueta).
- Zones de les ATM de Girona, Lleida i Camp de Tarragona: no hi ha dades obertes (ni GTFS ni llistat de municipis per
  zona), només mapes PDF a les seves webs; no s'inclouen.

## Mapes base

Selector a dalt a la dreta (`src/basemaps.js`): Clar, Blanc sense noms, Fosc i Colors (OpenFreeMap: positron,
dark, liberty), OpenStreetMap estàndard (teselles raster d'openstreetmap.org: ús moderat, amb atribució),
i Topogràfic / Satèl·lit de l'ICGC. En canviar de mapa base es conserven totes les capes pròpies.

## Logos

`public/logos/`: logotips de Wikimedia Commons (Metro, FGC, Rodalies, Renfe, TRAM, TMB, AMB, Alsa, Monbus, TUS
Sabadell, Direxis, TMG Girona, Renfe AVE/Avlo/Alvia/Euromed/Intercity/MD/Regional, Ouigo, iryo, exprés.cat — aquest
últim CC BY-SA 3.0) i de les webs oficials dels operadors (Sagalés, Moventis, TEISA, HIFE, Avanza,
Soler i Sauret, Autocorb, Cots Alsina, Reus Transport). Les variants `*-icon` són retalls del símbol per al panell;
la fitxa de línia fa servir el logo complet. Són marques dels seus operadors; s'usen només per identificar les xarxes.
Es configuren a `src/logos.js` (clau `sub:<nom tal com surt al panell>`). Una xarxa urbana sense logo propi mostra el
del seu operador; si no n'hi ha cap, la icona de text.

## Tecnologia

Vite + MapLibre GL JS 6 (sense framework), mapa base OpenFreeMap (Positron).
El worker de MapLibre es serveix sense transformar (plugin a `vite.config.js`).
