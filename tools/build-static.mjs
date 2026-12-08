import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'data');
const readJson = name => JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8'));
const restaurant = readJson('restaurant.json');
const catalog = readJson('catalog.json');
const menus = readJson('menus.json');
const routes = readJson('routes.json');
const checkOnly = process.argv.includes('--check');

const errors = [];
const allIds = [];
const registerIds = (group, values) => values.forEach(value => {
  if (allIds.includes(value.id)) errors.push(`ID duplicado: ${value.id}`);
  allIds.push(value.id);
});

registerIds('categories', catalog.categories);
registerIds('dishes', catalog.dishes);
registerIds('pending-dishes', catalog.pendingDishes);
registerIds('menus', menus.menus);
registerIds('campaigns', menus.campaigns);
menus.menus.forEach(menu => registerIds(`${menu.id}-items`, menu.items || []));

const validAllergens = new Set(Object.keys(menus.allergenLegend || {}));

const categoryIds = new Set(catalog.categories.map(item => item.id));
catalog.dishes.forEach(dish => {
  if (!categoryIds.has(dish.categoryId)) errors.push(`Categoría inexistente para ${dish.id}`);
  if (dish.price?.status !== 'published' && dish.price?.status !== 'approved') errors.push(`Precio no publicable en ${dish.id}`);
  if (typeof dish.price?.amount !== 'number') errors.push(`Precio ausente en ${dish.id}`);
});
menus.menus.forEach(menu => {
  if (['published', 'approved'].includes(menu.status) && typeof menu.price?.amount !== 'number') errors.push(`Precio ausente en ${menu.id}`);
  const itemIds = new Set((menu.items || []).map(item => item.id));
  (menu.unresolvedItems || []).forEach(item => {
    if (!itemIds.has(item.id)) errors.push(`Plato sin registro en unresolvedItems: ${item.id}`);
  });
  (menu.items || []).forEach(item => {
    if (!item.id || !item.name) errors.push(`Ítem de menú incompleto en ${menu.id}`);
    if (item.allergens !== null && !Array.isArray(item.allergens)) errors.push(`Alérgenos inválidos en ${item.id}`);
    (item.allergens || []).forEach(allergen => {
      if (!validAllergens.has(allergen)) errors.push(`Alérgeno no definido en ${item.id}: ${allergen}`);
    });
    if (item.allergens === null && item.allergenStatus !== 'unresolved-no-visual-assignment') errors.push(`Ítem sin estado de alérgenos en ${item.id}`);
  });
});
const routePaths = routes.routes.map(route => route.path);
if (new Set(routePaths).size !== routePaths.length) errors.push('Hay rutas duplicadas en routes.json');

const esc = value => String(value ?? '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
const price = amount => `${Number(amount).toLocaleString('es-ES', { maximumFractionDigits: 2 })} €`;
const nested = '../';
const siteUrl = 'https://casapacopamplona.com';

const head = ({ title, description, canonical, type = 'website' }) => `
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="robots" content="index,follow,max-image-preview:large">
  <meta name="theme-color" content="#f2ecdf">
  <link rel="canonical" href="${siteUrl}${canonical}">
  <meta property="og:type" content="${type}">
  <meta property="og:locale" content="es_ES">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  <meta property="og:url" content="${siteUrl}${canonical}">
  <meta property="og:site_name" content="Casa Paco Gastrobar">
  <meta property="og:image" content="${siteUrl}/img/og-casa-paco.png">
  <meta property="og:image:alt" content="Casa Paco Gastrobar en Pamplona">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(description)}">
  <meta name="twitter:image" content="${siteUrl}/img/og-casa-paco.png">
  <link rel="icon" href="${nested}img/logo.png" type="image/png">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,ital,wght@6..72,0,400;6..72,0,500;6..72,0,600;6..72,0,700;6..72,0,800;6..72,1,600;6..72,1,700&family=Source+Sans+3:wght@400;500;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="${nested}css/styles.css?v=20261208-1">
  <link rel="stylesheet" href="${nested}css/pages.css?v=20261208-1">`;

const openingHours = restaurant.hours.flatMap(item => {
  const days = item.day === 'Viernes y sábado' ? ['Friday', 'Saturday'] : item.day === 'Lunes' ? [] : [{
    'Martes': 'Tuesday',
    'Miércoles': 'Wednesday',
    'Jueves': 'Thursday',
    'Domingo': 'Sunday'
  }[item.day]];
  return days.filter(Boolean).map(day => ({
    '@type': 'OpeningHoursSpecification',
    dayOfWeek: day,
    ...(item.value.includes('–') ? { opens: item.value.split('–')[0], closes: item.value.split('–')[1] } : {})
  }));
});

const restaurantSchema = () => ({
  '@context': 'https://schema.org',
  '@type': 'Restaurant',
  '@id': `${siteUrl}/#restaurant`,
  name: restaurant.name,
  description: restaurant.description,
  url: `${siteUrl}/`,
  image: [
    `${siteUrl}/img/hero.png`,
    `${siteUrl}/img/gal-2.jpg`,
    `${siteUrl}/img/gal-3.jpeg`
  ],
  logo: `${siteUrl}/img/logo.png`,
  telephone: restaurant.phone,
  servesCuisine: restaurant.cuisine,
  acceptsReservations: restaurant.reservations.status === 'published',
  hasMenu: `${siteUrl}/carta/`,
  address: { '@type': 'PostalAddress', ...restaurant.address },
  openingHoursSpecification: openingHours,
  sameAs: [restaurant.social.instagram]
});

const websiteSchema = () => ({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  '@id': `${siteUrl}/#website`,
  url: `${siteUrl}/`,
  name: restaurant.name,
  inLanguage: 'es-ES',
  publisher: { '@id': `${siteUrl}/#restaurant` }
});

const webPageSchema = ({ title, description, pagePath, mainEntity }) => ({
  '@context': 'https://schema.org',
  '@type': 'WebPage',
  '@id': `${siteUrl}${pagePath}#webpage`,
  url: `${siteUrl}${pagePath}`,
  name: title,
  description,
  isPartOf: { '@id': `${siteUrl}/#website` },
  about: { '@id': `${siteUrl}/#restaurant` },
  ...(mainEntity ? { mainEntity } : {}),
  inLanguage: 'es-ES'
});

const menuSchema = () => ({
  '@context': 'https://schema.org',
  '@type': 'Menu',
  '@id': `${siteUrl}/carta/#menu`,
  name: 'Carta de Casa Paco',
  url: `${siteUrl}/carta/`,
  hasMenuSection: catalog.categories.map(category => ({
    '@type': 'MenuSection',
    name: category.name,
    hasMenuItem: visibleDishes(category.id).map(dish => ({
      '@type': 'MenuItem',
      name: dish.name,
      ...(dish.description ? { description: dish.description } : {}),
      ...(!dish.variants ? { offers: {
        '@type': 'Offer',
        price: dish.price.amount,
        priceCurrency: dish.price.currency || 'EUR'
      } } : {})
    }))
  }))
});

const header = ({ currentPath }) => `
  <a class="skip-link" href="#contenido">Saltar al contenido</a>
  <header class="site-header site-header--inner">
    <a class="brand" href="${nested}" aria-label="Casa Paco, inicio"><img src="${nested}img/logo.png" alt="" width="1220" height="890"><span>Casa Paco<small>Pamplona</small></span></a>
    <nav aria-label="Navegación principal">
      <a class="${currentPath === '/carta/' ? 'is-active' : ''}" ${currentPath === '/carta/' ? 'aria-current="page"' : ''} href="${nested}carta/">Carta</a><a class="${currentPath === '/menus/' ? 'is-active' : ''}" ${currentPath === '/menus/' ? 'aria-current="page"' : ''} href="${nested}menus/">Menús</a><a class="${currentPath === '/cenas-de-empresa/' ? 'is-active' : ''}" ${currentPath === '/cenas-de-empresa/' ? 'aria-current="page"' : ''} href="${nested}cenas-de-empresa/">Cenas de empresa</a><a class="${currentPath === '/contacto/' ? 'is-active' : ''}" ${currentPath === '/contacto/' ? 'aria-current="page"' : ''} href="${nested}contacto/">Contacto</a>
    </nav>
    <a class="header-call" data-cp-action="call-reservation" href="tel:${restaurant.phone}"><span>Reservar</span></a>
  </header>`;

const seasonalCorner = `
  <div class="seasonal-corner" aria-hidden="true"><img src="${nested}img/seasonal-corner-garland.png" alt="" width="1303" height="1207"></div>`;

const footer = () => `
  <footer class="inner-footer"><div><img src="${nested}img/logo.png" alt="Casa Paco" width="1220" height="890"><p>Casa Paco · Pamplona, Navarra</p></div><nav aria-label="Redes y contacto"><a href="${restaurant.social.instagram}" target="_blank" rel="noopener">Instagram @casapacogastrobar ↗</a><a data-cp-action="call-reservation" href="tel:${restaurant.phone}">${esc(restaurant.phoneDisplay)}</a></nav><a class="creator" href="https://quirozstudio.es/" target="_blank" rel="noopener noreferrer"><img src="${nested}img/logo-quiroz.svg" alt="" width="220" height="56"><span>Diseño y desarrollo web por<br><strong>QUIROZSTUDIO.ES ↗</strong></span></a></footer>`;

const shell = ({ title, description, canonical, pagePath, content, jsonLd = [] }) => `<!doctype html>
<html lang="es"><head>${head({ title, description, canonical })}<script type="application/ld+json">${JSON.stringify(restaurantSchema())}</script><script type="application/ld+json">${JSON.stringify(websiteSchema())}</script><script type="application/ld+json">${JSON.stringify(webPageSchema({ title, description, pagePath, mainEntity: pagePath === '/carta/' ? { '@id': `${siteUrl}/carta/#menu` } : undefined }))}</script>${jsonLd.map(item => `<script type="application/ld+json">${JSON.stringify(item)}</script>`).join('')}</head>
<body>${header({ currentPath: pagePath })}${seasonalCorner}<main id="contenido">${content}</main>${footer()}<a class="inner-call" data-cp-action="call-reservation" href="tel:${restaurant.phone}" aria-label="Reservar mesa en Casa Paco">Reservar</a></body></html>`;

const visibleDishes = categoryId => catalog.dishes.filter(dish => dish.categoryId === categoryId && ['published', 'approved'].includes(dish.price.status));
const dishMarkup = dish => `<article class="dish-row"><div><h3>${esc(dish.name)}</h3>${dish.description ? `<p>${esc(dish.description)}</p>` : ''}</div><strong>${price(dish.price.amount)}</strong>${dish.variants ? `<small>${dish.variants.map(item => `${esc(item.label)} ${price(item.amount)}`).join(' · ')}</small>` : ''}</article>`;

const cartaContent = `<section class="inner-hero"><p class="overline">CARTA DIGITAL · CASA PACO</p><h1>La carta de<br><em>Casa Paco.</em></h1><p>Una carta de cocina tradicional para comer en el centro de Pamplona. Consulta siempre con el personal si tienes alergias o intolerancias.</p><div class="inner-actions"><a class="button button--red" data-cp-action="view-menus" href="${nested}menus/">Ver menús</a><a class="text-link" data-cp-action="view-contact" href="${nested}contacto/">Cómo llegar ↗</a></div></section>
<section class="catalog-page section"><div class="catalog-intro"><p class="overline">PLATOS Y RACIONES</p><h2>Lo que sale<br>de cocina.</h2><p>Consulta la carta vigente y pregunta siempre al personal si tienes alergias o intolerancias.</p></div><div class="catalog-list">${catalog.categories.map(category => `<section class="catalog-category" id="${category.id.replace('category.', '')}"><header><span>${String(category.order / 10).padStart(2, '0')}</span><h2>${esc(category.name)}</h2></header>${visibleDishes(category.id).map(dishMarkup).join('')}</section>`).join('')}</div><aside class="data-note"><strong>Alérgenos e intolerancias</strong><p>${esc(catalog.allergenPolicy.text)}</p><p class="muted">Consulta los pictogramas de los menús vigentes y confirma cualquier necesidad específica con el personal.</p></aside></section>`;

const menusContent = `<section class="inner-hero inner-hero--green"><p class="overline">MENÚS · CASA PACO</p><h1>Para comer<br><em>hoy.</em></h1><p>Consulta los menús de Casa Paco y llama al restaurante para confirmar disponibilidad, horarios y reservas.</p><div class="inner-actions"><a class="button button--white" data-cp-action="call-reservation" href="tel:${restaurant.phone}">Llamar para reservar</a><a class="text-link text-link--light" data-cp-action="view-menu" href="${nested}carta/">Ver carta ↗</a></div></section>
<section class="menu-cards section">${menus.menus.map(menu => `<article class="menu-card"><div class="menu-card__copy"><p class="overline">${menu.id === 'menu.del-dia' ? 'ENTRE SEMANA' : 'FIN DE SEMANA'}</p><h2>${esc(menu.name)}</h2><strong>${price(menu.price.amount)}</strong><p>La disponibilidad y las condiciones se confirman al reservar.</p><a class="text-link" data-cp-action="call-reservation" href="tel:${restaurant.phone}">Consultar por teléfono ↗</a></div><a class="menu-card__image" data-cp-action="view-menu-poster" href="${menu.poster}" target="_blank" rel="noopener"><img src="${menu.poster}" alt="${esc(menu.name)} de Casa Paco, ${price(menu.price.amount)}" width="1024" height="1536" loading="lazy"><span>Ampliar menú ↗</span></a>${menu.pdf ? `<a class="pdf-link" data-cp-action="download-menu-pdf" href="${menu.pdf}" target="_blank" rel="noopener">Abrir documento PDF ↗</a>` : '<p class="data-note data-note--small">Consulta el cartel vigente del menú. Los documentos históricos no se enlazan como versiones actuales.</p>'}</article>`).join('')}</section>
<section class="notice-section section"><p class="overline">INFORMACIÓN IMPORTANTE</p><h2>¿Alergias o intolerancias?</h2><p>${esc(catalog.allergenPolicy.text)}</p></section>`;

const contactContent = `<section class="inner-hero inner-hero--paper"><p class="overline">VEN A CASA PACO</p><h1>En pleno centro<br>de <em>Pamplona.</em></h1><p>Consulta la carta, pregunta por los menús y llama para reservar.</p><div class="inner-actions"><a class="button button--red" data-cp-action="call-reservation" href="tel:${restaurant.phone}">${esc(restaurant.phoneDisplay)}</a><a class="text-link" data-cp-action="get-directions" href="https://www.google.com/maps/dir/?api=1&amp;destination=Rinc%C3%B3n%20de%20San%20Nicol%C3%A1s%201%2C%2031001%20Pamplona%2C%20Navarra" target="_blank" rel="noopener">Cómo llegar ↗</a></div></section>
<section class="contact-grid section"><div><p class="overline">INFORMACIÓN PRÁCTICA</p><h2>Te esperamos<br>en San Nicolás.</h2><a class="contact-card" data-cp-action="get-directions" href="https://www.google.com/maps/dir/?api=1&amp;destination=Rinc%C3%B3n%20de%20San%20Nicol%C3%A1s%201%2C%2031001%20Pamplona%2C%20Navarra" target="_blank" rel="noopener"><span>Dirección</span><strong>${esc(restaurant.address.streetAddress)} · ${esc(restaurant.address.postalCode)} Pamplona</strong><b>Abrir ruta en Google Maps ↗</b></a><a class="contact-card" data-cp-action="call-reservation" href="tel:${restaurant.phone}"><span>Reservas</span><strong>${esc(restaurant.phoneDisplay)}</strong><b>Llamar al restaurante ↗</b></a><div class="hours-block"><h3>Horario</h3><dl>${restaurant.hours.map(item => `<div><dt>${esc(item.day)}</dt><dd>${esc(item.value)}</dd></div>`).join('')}</dl><small>Horario sujeto a cambios en festivos y eventos.</small></div></div><iframe title="Mapa de Casa Paco" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="https://www.google.com/maps?q=Restaurante%20Casa%20Paco%20Rinc%C3%B3n%20de%20San%20Nicol%C3%A1s%201%20Pamplona&amp;output=embed"></iframe></section>`;

const groupsContent = `<section class="inner-hero inner-hero--green"><p class="overline">GRUPOS · NAVIDAD · AÑO NUEVO</p><h1>Cenas de empresa<br><em>en Pamplona.</em></h1><p>Consulta con Casa Paco las opciones disponibles para comidas y cenas de empresa, grupos y celebraciones.</p><div class="inner-actions"><a class="button button--white" data-cp-action="group-inquiry" href="tel:${restaurant.phone}">Consultar y reservar</a><a class="text-link text-link--light" data-cp-action="view-contact" href="${nested}contacto/">Contacto ↗</a></div></section>
<section class="groups-page section"><div><p class="overline">UNA MESA PARA COMPARTIR</p><h2>Preparamos la conversación<br>alrededor de la mesa.</h2><p>La información concreta de menús, fechas, disponibilidad y condiciones se confirma caso por caso con el equipo de Casa Paco.</p></div><div class="groups-list"><article><span>01</span><h3>Cenas de empresa</h3><p>Organiza tu comida o cena de empresa en el centro de Pamplona.</p></article><article><span>02</span><h3>Navidad y Nochevieja</h3><p>Consulta la disponibilidad de las campañas de temporada.</p></article><article><span>03</span><h3>Grupos y celebraciones</h3><p>Cuéntanos qué estás preparando y te informaremos de las opciones vigentes.</p></article></div></section>`;

const pages = [
  {dir:'carta', path:'/carta/', title:'Carta de cocina navarra en Pamplona | Casa Paco', description:'Consulta la carta de Casa Paco Gastrobar: platos, raciones, categorías e información disponible sobre alérgenos en Pamplona.', content:cartaContent, jsonLd:[menuSchema()]},
  {dir:'menus', path:'/menus/', title:'Menú del día y menú de fin de semana en Pamplona | Casa Paco', description:'Consulta el menú del día y el menú de fin de semana de Casa Paco Gastrobar. Disponibilidad, precios publicados y reservas por teléfono.', content:menusContent},
  {dir:'contacto', path:'/contacto/', title:'Contacto, horario y reservas | Casa Paco Pamplona', description:'Consulta la dirección, el teléfono, el horario y cómo llegar a Casa Paco Gastrobar en Pamplona.', content:contactContent},
  {dir:'cenas-de-empresa', path:'/cenas-de-empresa/', title:'Cenas de empresa en Pamplona | Casa Paco Gastrobar', description:'Información y reservas para cenas de empresa, grupos y celebraciones en Casa Paco Gastrobar, Pamplona.', content:groupsContent}
];

if (errors.length) {
  console.error(errors.map(error => `ERROR: ${error}`).join('\n'));
  process.exit(1);
}

if (!checkOnly) {
  pages.forEach(page => {
    const dir = path.join(root, page.dir);
    fs.mkdirSync(dir, { recursive: true });
    const output = shell({ ...page, canonical: page.path, pagePath: page.path, content: page.content });
    fs.writeFileSync(path.join(dir, 'index.html'), output);
  });
  console.log(`Generated ${pages.length} static pages.`);
}
console.log(`Validated ${catalog.dishes.length} published dishes, ${menus.menus.length} menus and ${routes.routes.length} routes.`);
