/*
 * Page behaviour: menu, languages, the clock of the night, the Mojena scene and
 * the signal. Everything here is optional: without JavaScript the content is
 * all in the HTML, in Portuguese.
 */
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const flat = matchMedia('(prefers-reduced-motion: reduce), (max-width: 767px) and (max-height: 539px)'); // same query in site.css
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

  // ---------------------------------------------------------------- languages
  // Portuguese lives in the markup, so it needs no dictionary.
  const I18N = {
    en: {
      'meta.title': 'Miguel Mojena, builder and founder',
      'meta.description': 'Miguel Mojena\'s portfolio: Mojena, an AI that answers customers on WhatsApp, and the other projects, in a city at night.',
      'meta.ogLocale': 'en_US',
      'skip': 'Skip to content',
      'brand.home': 'Miguel Mojena, home',
      'nav.label': 'Main navigation', 'nav.work': 'Projects', 'nav.about': 'About', 'nav.contact': 'Contact',
      'menu.open': 'Menu', 'menu.close': 'Close', 'lang.label': 'Site language',
      'hero.role': 'Builder and founder',
      'hero.intro': 'I\'m building <a href="#mojena">Mojena</a>, an AI that answers customers on WhatsApp. The other buildings in this city are the other projects.',
      'mojena.p': 'My main project. An AI that answers a company\'s WhatsApp: it replies in the company\'s own tone, asks the right questions and books the meeting. Then the team takes over, with the whole conversation on screen.',
      'mojena.cta': 'Open mojena.com.br', 'mojena.aria': 'Open mojena.com.br in a new tab',
      'chat.who': 'Customer: ',
      'chat.1': 'Hi! I saw your ad. How does it work?',
      'chat.2': 'Hi, Camila! Glad you reached out. It only takes a minute to explain.',
      'chat.3': 'How many people handle customers on your team today?',
      'chat.4': 'There are 4 of us.',
      'chat.5': 'I have Thursday at 09:30 or 14:00. Which works better?',
      'chat.6': 'Booked! Thursday, 09:30, with Rafael.',
      'chat.caption': 'Sample conversation',
      'floors.title': 'What\'s on each floor',
      'floors.1': 'Inbox', 'floors.2': 'Calendar', 'floors.3': 'Kanban and CRM', 'floors.4': 'Follow-ups', 'floors.5': 'Lead capture', 'floors.6': 'Reports',
      'work.title': 'The other buildings',
      'type.product': 'My own product', 'type.brand': 'My own brand', 'type.client': 'Client website',
      'locus.alt': 'Locus page with property search in Mato Grosso, for buying, renting and short stays',
      'locus.p': 'A platform for finding property in Mato Grosso, Brazil: buying, renting and short stays.',
      'silome.p': 'Jewelry. The site tells the brand\'s story in seven chapters, from the raw stone to the finished piece, and ends in the catalogue.',
      'silome.cta': 'Open Silomé', 'silome.aria': 'Open Silomé in a new tab',
      'antonia.p': 'Neuropsychopedagogy. Who it is for, how the sessions work and booking over WhatsApp.',
      'antonia.cta': 'Open Antônia\'s site', 'antonia.aria': 'Open Antônia\'s site in a new tab',
      'about.alt': 'Miguel Mojena in a cap, with headphones around the neck and a laptop in hand, a giant behind the city\'s buildings',
      'about.title': 'Hi, I\'m Miguel.',
      'about.p': 'I work on two fronts: products of my own, like Mojena, and websites for other people.',
      'signal.on': 'Light the signal', 'signal.off': 'Turn the signal off',
      'contact.href': 'https://wa.me/5566999772519?text=Hi%2C%20Miguel.%20I%20saw%20your%20website.',
      'social.whatsapp': 'WhatsApp, opens in a new tab', 'social.instagram': 'Instagram, opens in a new tab', 'social.linkedin': 'LinkedIn, opens in a new tab', 'social.github': 'GitHub, opens in a new tab',
      'footer.top': 'Back to the top',
    },
    es: {
      'meta.title': 'Miguel Mojena, builder y founder',
      'meta.description': 'Portafolio de Miguel Mojena: Mojena, una IA que atiende clientes por WhatsApp, y los otros proyectos, en una ciudad de noche.',
      'meta.ogLocale': 'es_ES',
      'skip': 'Saltar al contenido',
      'brand.home': 'Miguel Mojena, inicio',
      'nav.label': 'Navegación principal', 'nav.work': 'Proyectos', 'nav.about': 'Sobre mí', 'nav.contact': 'Contacto',
      'menu.open': 'Menú', 'menu.close': 'Cerrar', 'lang.label': 'Idioma del sitio',
      'hero.role': 'Builder y founder',
      'hero.intro': 'Construyo <a href="#mojena">Mojena</a>, una IA que atiende clientes por WhatsApp. Los otros edificios de esta ciudad son los otros proyectos.',
      'mojena.p': 'Mi proyecto principal. Una IA que atiende el WhatsApp de la empresa: responde en el tono del negocio, hace las preguntas correctas y agenda la reunión. Después el equipo toma la conversación, con todo el historial en pantalla.',
      'mojena.cta': 'Abrir mojena.com.br', 'mojena.aria': 'Abrir mojena.com.br en una pestaña nueva',
      'chat.who': 'Cliente: ',
      'chat.1': '¡Hola! Vi su anuncio. ¿Cómo funciona?',
      'chat.2': '¡Hola, Camila! Qué bueno que escribiste. Te lo explico en un minuto.',
      'chat.3': '¿Cuántas personas atienden hoy en tu equipo?',
      'chat.4': 'Somos 4.',
      'chat.5': 'Tengo el jueves a las 09:30 o a las 14:00. ¿Cuál te queda mejor?',
      'chat.6': '¡Listo! Jueves, 09:30, con Rafael.',
      'chat.caption': 'Conversación de ejemplo',
      'floors.title': 'Qué hay en cada piso',
      'floors.1': 'Bandeja de entrada', 'floors.2': 'Agenda', 'floors.3': 'Kanban y CRM', 'floors.4': 'Seguimientos', 'floors.5': 'Captura de leads', 'floors.6': 'Informes',
      'work.title': 'Los otros edificios',
      'type.product': 'Producto propio', 'type.brand': 'Marca propia', 'type.client': 'Sitio para cliente',
      'locus.alt': 'Página de Locus con búsqueda de inmuebles en Mato Grosso, para compra, alquiler y estancias cortas',
      'locus.p': 'Plataforma para encontrar inmuebles en Mato Grosso, Brasil: compra, alquiler y estancias cortas.',
      'silome.p': 'Joyas. El sitio cuenta la marca en siete capítulos, de la piedra bruta a la pieza terminada, y termina en el catálogo.',
      'silome.cta': 'Abrir Silomé', 'silome.aria': 'Abrir Silomé en una pestaña nueva',
      'antonia.p': 'Neuropsicopedagogía. Para quién es, cómo son las sesiones y agenda por WhatsApp.',
      'antonia.cta': 'Abrir el sitio de Antônia', 'antonia.aria': 'Abrir el sitio de Antônia en una pestaña nueva',
      'about.alt': 'Miguel Mojena con gorra, auriculares al cuello y un portátil en la mano, gigante detrás de los edificios de la ciudad',
      'about.title': 'Mucho gusto, soy Miguel.',
      'about.p': 'Trabajo en dos frentes: productos propios, como Mojena, y sitios para otras personas.',
      'signal.on': 'Encender la señal', 'signal.off': 'Apagar la señal',
      'contact.href': 'https://wa.me/5566999772519?text=Hola%2C%20Miguel.%20Vi%20tu%20sitio.',
      'social.whatsapp': 'WhatsApp, se abre en una pestaña nueva', 'social.instagram': 'Instagram, se abre en una pestaña nueva', 'social.linkedin': 'LinkedIn, se abre en una pestaña nueva', 'social.github': 'GitHub, se abre en una pestaña nueva',
      'footer.top': 'Volver allá arriba',
    },
  };
  const TAGS = { pt: 'pt-BR', en: 'en', es: 'es' };
  const FIELDS = [['data-i18n', null], ['data-i18n-aria', 'aria-label'], ['data-i18n-alt', 'alt'], ['data-i18n-href', 'href'], ['data-i18n-content', 'content']];
  const slots = FIELDS.flatMap(([data, attr]) => $$(`[${data}]`).map(el => ({ el, attr, key: el.getAttribute(data), pt: attr ? el.getAttribute(attr) : el.innerHTML })));
  let current = 'pt';
  const t = (key, fallback) => (I18N[current] || {})[key] ?? fallback;
  const menu = $('#menu-btn');
  const panel = $('#nav');
  const signal = $('#signal');

  function setLang(lang) {
    if (!TAGS[lang]) lang = 'pt';
    current = lang;
    for (const s of slots) {
      const value = t(s.key, s.pt);
      if (s.attr) s.el.setAttribute(s.attr, value); else s.el.innerHTML = value;
    }
    document.documentElement.lang = TAGS[lang];
    for (const b of $$('#lang button')) b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
    setMenu(menu.getAttribute('aria-expanded') === 'true');
    labelSignal();
    try { localStorage.setItem('lang', lang); } catch (error) { /* storage blocked */ }
  }
  $('#lang').addEventListener('click', event => {
    const b = event.target.closest('button[data-lang]');
    if (b) { setLang(b.dataset.lang); spoken = -1; runStage(); }
  });

  // ---------------------------------------------------------------- menu
  function setMenu(open) {
    menu.setAttribute('aria-expanded', String(open));
    menu.textContent = open ? t('menu.close', 'Fechar') : t('menu.open', 'Menu');
    document.documentElement.classList.toggle('menu-open', open);
    for (const el of $$('.skip, main, .footer, .mmb-hud')) el.inert = open;
  }
  menu.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') !== 'true'));
  panel.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || menu.getAttribute('aria-expanded') !== 'true') return;
    setMenu(false);
    $(link.hash)?.focus({ preventScroll: true });
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') { setMenu(false); menu.focus(); }
  });
  matchMedia('(max-width: 899px)').addEventListener('change', () => setMenu(false));

  // ---------------------------------------------------------------- the night, driven by scroll
  const clock = $('#clock');
  const stage = $('#mojena');
  const log = $('#chat ol');
  const lines = $$('#chat li');
  const floors = $$('#floors li');
  // [section, minutes past 18:00 at its top, at its end]
  const HOURS = [['#profile', 7, 340], ['#mojena', 347, 353], ['#work', 395, 590], ['#sobre', 620, 650], ['#contact', 700, 718]].map(([s, a, b]) => ({ el: $(s), a, b }));
  const span = el => { const r = el.getBoundingClientRect(); return clamp(-r.top / Math.max(1, r.height - innerHeight)); };
  function tellTime() {
    let min = HOURS[0].a;
    for (let i = 0; i < HOURS.length; i++) {
      const { el, a, b } = HOURS[i];
      const top = el.getBoundingClientRect().top;
      if (top <= 0) min = a + (b - a) * span(el);
      else if (i && top < innerHeight) { min = HOURS[i - 1].b + (a - HOURS[i - 1].b) * (1 - top / innerHeight); break; }
      else break;
    }
    const m = Math.round(18 * 60 + min) % 1440;
    clock.textContent = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  }
  let spoken = -1;
  let floor = -2;
  function runStage() {
    const p = flat.matches ? 1 : span(stage);
    // First the conversation, then up the tower.
    const said = flat.matches ? lines.length : clamp(Math.ceil((p + .04) / .56 * lines.length), 1, lines.length);
    const up = p > .62;
    if (said !== spoken) {
      lines.forEach((li, i) => li.classList.toggle('is-in', i < said));
      // The newest line always sits at the bottom, pushing the others up.
      const end = lines[said - 1];
      log.style.transform = `translateY(${log.offsetHeight - end.offsetTop - end.offsetHeight + lines[0].offsetTop}px)`;
      spoken = said;
    }
    stage.classList.toggle('is-up', up && !flat.matches);
    const f = up ? Math.min(floors.length - 1, Math.floor((p - .62) / .34 * floors.length)) : -1;
    if (f !== floor) {
      floors.forEach((li, i) => li.classList.toggle('is-lit', floors.length - 1 - i === f));
      window.mmCity?.floor(f, floors.length);
      floor = f;
    }
  }
  let queued = false;
  const onScroll = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; tellTime(); runStage(); });
  };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
  flat.addEventListener('change', onScroll);
  new ResizeObserver(() => { spoken = -1; runStage(); }).observe(log); // web font, rotation

  // ---------------------------------------------------------------- the signal
  let lit = false;
  let touched = false;
  function labelSignal() {
    signal.firstElementChild.textContent = lit ? t('signal.off', 'Apagar o sinal') : t('signal.on', 'Acender o sinal');
    signal.classList.toggle('is-lit', lit);
  }
  function setSignal(on) { lit = on; labelSignal(); window.mmCity?.signal(on); }
  signal.addEventListener('click', () => { touched = true; setSignal(!lit); });
  // Nobody pressed it? It comes on by itself a moment after the section settles.
  let timer = 0;
  new IntersectionObserver(([entry]) => {
    clearTimeout(timer);
    if (entry.isIntersecting && !touched) timer = setTimeout(() => { if (!touched) setSignal(true); }, 1400);
  }, { threshold: .5 }).observe($('.contact__stage'));

  // ---------------------------------------------------------------- start
  let stored = null;
  try { stored = localStorage.getItem('lang'); } catch (error) { /* storage blocked */ }
  setLang(stored || (navigator.language || 'pt').slice(0, 2).toLowerCase());
  tellTime();
  runStage();
  // Anchors from earlier versions of the page still land somewhere useful.
  const legacy = { '#systems': '#mojena', '#construir': '#mojena', '#lab': '#sobre', '#processo': '#contact' };
  const follow = () => { const to = legacy[location.hash]; if (to) location.replace(to); };
  addEventListener('hashchange', follow);
  follow();
})();
