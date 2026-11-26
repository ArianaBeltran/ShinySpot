/* =========================================================
   CONFIGURACIÓN
   ========================================================= */
const CONFIG = {
  center: { lat: -16.4958, lng: -68.1336 },   // Plaza Murillo (ubicación de ejemplo)
  walkSpeed: 70,                               // metros por minuto
  radii: [600, 1000, 1500, 2000],
  defaultRadius: 1000,
  cell: 0.005,        // tamaño de celda de caché (~550 m)
  margin: 200,        // metros extra que se descargan alrededor de la celda
  cacheDays: 14,
  hedgeMs: 7000,      // si un servidor tarda más, se prueba otro en paralelo
  timeoutMs: 50000,
  overpass: [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
    'https://lz4.overpass-api.de/api/interpreter'
  ]
};

// Etiquetas de OpenStreetMap que definen cada categoría (puedes editarlas)
const CATEGORIES = {
  cafeterias:   { label: 'Cafeterías',   emoji: '☕',  blurb: 'Café y repostería', tone: 'pink',
                  amenity: ['cafe'] },
  restaurantes: { label: 'Restaurantes', emoji: '🍽️', blurb: 'Para comer rico',   tone: 'butter',
                  amenity: ['restaurant', 'fast_food', 'food_court'] },
  estudio:      { label: 'Estudio',      emoji: '📚',  blurb: 'Silencio y wifi',   tone: 'rose',
                  amenity: ['library', 'coworking_space', 'college', 'university'], office: ['coworking'] },
  discotecas:   { label: 'Discotecas',   emoji: '🪩',  blurb: 'Música y noche',    tone: 'sage',
                  amenity: ['nightclub', 'bar', 'pub'] },
  belleza:      { label: 'Belleza',      emoji: '💅',  blurb: 'Cuidado y brillo',  tone: 'pink',
                  shop: ['beauty', 'hairdresser', 'cosmetics', 'massage'], amenity: ['spa'] },
  compras:      { label: 'Compras',      emoji: '🛍️', blurb: 'Tiendas y más',     tone: 'butter',
                  shop: ['mall', 'department_store', 'clothes', 'boutique', 'shoes', 'jewelry', 'gift', 'bag', 'fashion_accessories'] }
};

// Mapas base SIN clave de API
const MAP_STYLES = {
  google: { label: 'Calles (estilo Google Maps)',
            url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
            attr: 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ, TomTom, Intermap, USGS, METI, NRCAN', max: 19 },
  osm:    { label: 'OpenStreetMap clásico',
            url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', sub: 'abc',
            attr: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>', max: 19 },
  topo:   { label: 'Relieve (cerros)',
            url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', sub: 'abc',
            attr: 'Datos &copy; OpenStreetMap, SRTM | Estilo &copy; OpenTopoMap', max: 17 },
  sat:    { label: 'Satélite',
            url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
            attr: 'Tiles &copy; Esri &mdash; Maxar, Earthstar Geographics', max: 19 }
};

const ROUTE_COLORS = [
  { name: 'Azul',    hex: '#1a73e8' },
  { name: 'Vino',    hex: '#7a2e3f' },
  { name: 'Coral',   hex: '#e2705f' },
  { name: 'Bosque',  hex: '#2f6b45' },
  { name: 'Mostaza', hex: '#e6a817' },
  { name: 'Lavanda', hex: '#8a6fd1' }
];