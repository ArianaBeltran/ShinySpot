/* =========================================================
   DATOS: grafo de calles (intersecciones) y establecimientos
   Las coordenadas son aproximadas, con fines académicos.
   ========================================================= */

// Nodos del grafo (intersecciones / puntos de la red vial)
const NODES = [
  { id: 'n1',  name: 'Plaza Murillo',        lat: -16.4957, lng: -68.1336 },
  { id: 'n2',  name: 'Plaza San Francisco',  lat: -16.4968, lng: -68.1372 },
  { id: 'n3',  name: 'Prado Centro',         lat: -16.4995, lng: -68.1328 },
  { id: 'n4',  name: 'Plaza del Estudiante', lat: -16.5013, lng: -68.1305 },
  { id: 'n5',  name: 'Av. Arce y 6 de Agosto', lat: -16.5060, lng: -68.1268 },
  { id: 'n6',  name: 'Plaza Abaroa',         lat: -16.5112, lng: -68.1287 },
  { id: 'n7',  name: 'Sopocachi Alto',       lat: -16.5085, lng: -68.1325 },
  { id: 'n8',  name: 'San Jorge',            lat: -16.5120, lng: -68.1240 },
  { id: 'n9',  name: 'Miraflores',           lat: -16.4990, lng: -68.1185 },
  { id: 'n10', name: 'Estadio Siles',        lat: -16.5045, lng: -68.1170 },
  { id: 'n11', name: 'Obrajes',              lat: -16.5265, lng: -68.1070 },
  { id: 'n12', name: 'Calacoto',             lat: -16.5375, lng: -68.0835 },
  { id: 'n13', name: 'San Miguel',           lat: -16.5430, lng: -68.0795 },
  { id: 'n14', name: 'Achumani',             lat: -16.5560, lng: -68.0740 },
  { id: 'n15', name: 'Villa Fátima Norte',   lat: -16.4900, lng: -68.1250 }
];

// Aristas (calles no dirigidas). El peso se calcula automáticamente
// con la distancia haversine × factor de sinuosidad (ver dijkstra.js)
const EDGES = [
  ['n1','n2'], ['n1','n3'], ['n2','n3'], ['n3','n4'], ['n4','n5'],
  ['n4','n7'], ['n7','n6'], ['n5','n6'], ['n5','n8'], ['n6','n8'],
  ['n5','n10'], ['n9','n10'], ['n3','n9'], ['n1','n15'], ['n15','n9'],
  ['n8','n10'], ['n8','n11'], ['n10','n11'], ['n11','n12'], ['n12','n13'],
  ['n13','n14'], ['n12','n14']
];

// Categorías disponibles
const CATEGORIES = {
  cafeterias:   { label: 'Cafeterías',   icon: '☕' },
  restaurantes: { label: 'Restaurantes', icon: '🍽️' },
  estudio:      { label: 'Estudio',      icon: '📚' },
  discotecas:   { label: 'Discotecas',   icon: '🪩' },
  belleza:      { label: 'Belleza',      icon: '💅' },
  compras:      { label: 'Compras',      icon: '🛍️' }
};

// Establecimientos: P(id, nombre, categoría, nodo cercano, Δlat, Δlng, descripción)
const _nodeById = Object.fromEntries(NODES.map(n => [n.id, n]));
const P = (id, name, cat, node, dlat, dlng, desc) => ({
  id, name, cat, node, desc,
  lat: _nodeById[node].lat + dlat,
  lng: _nodeById[node].lng + dlng
});

const PLACES = [
  // Cafeterías
  P('p1',  'Café Mallku',         'cafeterias', 'n1',  0.0006,  0.0004, 'Café de especialidad frente a la plaza.'),
  P('p2',  'Té y Tertulia',       'cafeterias', 'n6', -0.0005,  0.0005, 'Tés, tortas caseras y buen wifi.'),
  P('p3',  'Grano de Oro',        'cafeterias', 'n12', 0.0006, -0.0004, 'Granos de los Yungas tostados al día.'),
  P('p4',  'Café Sopocachi',      'cafeterias', 'n7',  0.0004,  0.0006, 'Ambiente bohemio con música en vivo.'),
  P('p5',  'Aroma Andino',        'cafeterias', 'n11', 0.0005,  0.0005, 'Brunch y repostería artesanal.'),
  // Restaurantes
  P('p6',  'Sabor Illimani',      'restaurantes', 'n2',  -0.0005, 0.0004, 'Cocina paceña tradicional.'),
  P('p7',  'La Casona Paceña',    'restaurantes', 'n3',   0.0005, 0.0005, 'Platos típicos en casona colonial.'),
  P('p8',  'Fogón del Sur',       'restaurantes', 'n12', -0.0005, 0.0006, 'Parrillas y cortes premium.'),
  P('p9',  'Cocina Altiplano',    'restaurantes', 'n8',   0.0006, -0.0004, 'Fusión andina contemporánea.'),
  P('p10', 'Mesa Miraflores',     'restaurantes', 'n9',  -0.0004, 0.0005, 'Menú ejecutivo y platos del día.'),
  // Estudio
  P('p11', 'Biblioteca Central',  'estudio', 'n4',  0.0005,  0.0004, 'Sala de lectura silenciosa y préstamo de libros.'),
  P('p12', 'Sala Abaroa',         'estudio', 'n6',  0.0004, -0.0005, 'Espacio de estudio 24/7 con enchufes.'),
  P('p13', 'CoWork Calacoto',     'estudio', 'n12', 0.0005,  0.0005, 'Cowork con salas de reunión.'),
  P('p14', 'Estudio Miraflores',  'estudio', 'n10', -0.0005, 0.0004, 'Salas grupales y pizarras.'),
  P('p15', 'Hub Obrajes',         'estudio', 'n11', -0.0004, -0.0005, 'Café-estudio con wifi rápido.'),
  // Discotecas
  P('p16', 'Luna Neón',           'discotecas', 'n5',   0.0005, -0.0004, 'Electrónica y luces neón.'),
  P('p17', 'Sky Pink Club',       'discotecas', 'n6',  -0.0005,  0.0004, 'Terraza con vista a la ciudad.'),
  P('p18', 'Altura 3600',         'discotecas', 'n8',  -0.0004, -0.0005, 'Reguetón, pop y música latina.'),
  P('p19', 'Pulso Sur',           'discotecas', 'n13',  0.0005,  0.0005, 'DJs en vivo los fines de semana.'),
  P('p20', 'Cielo Rosa',          'discotecas', 'n3',  -0.0005,  0.0005, 'Pista retro y cócteles.'),
  // Belleza
  P('p21', 'Glow Studio',         'belleza', 'n7',   0.0005, -0.0004, 'Maquillaje, cejas y pestañas.'),
  P('p22', 'Pink Nails Lab',      'belleza', 'n4',  -0.0005,  0.0005, 'Uñas acrílicas y nail art.'),
  P('p23', 'Spa Quimsa',          'belleza', 'n12',  0.0004,  0.0006, 'Masajes y faciales relajantes.'),
  P('p24', 'Salón Aurora',        'belleza', 'n9',   0.0005, -0.0005, 'Corte, color y peinados.'),
  P('p25', 'Barber & Brillo',     'belleza', 'n11', -0.0005, -0.0004, 'Barbería y cuidado capilar.'),
  // Compras
  P('p26', 'Galería Prado',       'compras', 'n3',   0.0004, -0.0006, 'Tiendas de ropa y accesorios.'),
  P('p27', 'Mercado Moda Sur',    'compras', 'n13', -0.0005,  0.0004, 'Diseñadores locales y outlet.'),
  P('p28', 'Boutique Blush',      'compras', 'n5',   0.0005,  0.0005, 'Ropa y accesorios de temporada.'),
  P('p29', 'Plaza Shopping',      'compras', 'n10', -0.0005, -0.0005, 'Centro comercial con patio de comidas.'),
  P('p30', 'Mall Achumani',       'compras', 'n14',  0.0005,  0.0004, 'Tiendas, cine y supermercado.')
];

// Ubicación por defecto si el usuario no comparte la suya
const DEFAULT_LOCATION = { lat: -16.5000, lng: -68.1300 };