// =======================================================================
// SCRIPT PRINCIPALE: interfaccia (menu, animazioni) e dati dinamici (eventi)
// =======================================================================

document.documentElement.classList.add('js');

const FALLBACK_IMG = 'assets/img/web/hero-lago-mobile.jpg';
const WHATSAPP_CHANNEL = 'https://whatsapp.com/channel/0029VaisvW07DAX7TVEEa43T';
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// -----------------------------------------------------------------------
// UTILITÀ EVENTI (condivise anche con events-archive.js tramite window)
// Un evento è "passato" se la sua end_date (AAAA-MM-GG) è già trascorsa.
// Se manca end_date si usa il vecchio campo "past" del JSON.
// -----------------------------------------------------------------------
function parseDay(iso, endOfDay) {
    if (!iso) return null;
    const [y, m, d] = iso.split('-').map(Number);
    return endOfDay ? new Date(y, m - 1, d, 23, 59, 59) : new Date(y, m - 1, d);
}

function isEventPast(event) {
    const end = parseDay(event.end_date || event.start_date, true);
    if (end) return end < new Date();
    return Boolean(event.past);
}

function eventLink(event) {
    return event.custom_link || 'evento.html?id=' + encodeURIComponent(event.id);
}

function tagsFor(event) {
    return (event.associations || []).map(assoc => {
        const safeClass = assoc.toLowerCase().replace(/\s+/g, '-');
        return `<span class="tag-badge tag-${safeClass}">${assoc}</span>`;
    }).join('');
}

function fetchEvents() {
    return fetch('data/events.json').then(response => {
        if (!response.ok) throw new Error('Errore di connessione a events.json');
        return response.json();
    }).then(events => events.map(e => ({ ...e, past: isEventPast(e) })));
}

window.ProlocoEvents = { isEventPast, fetchEvents, eventLink, tagsFor };

// -----------------------------------------------------------------------
// 1. NAVBAR: menu mobile (hamburger), stato allo scroll, voce attiva
// -----------------------------------------------------------------------
function initNavbar() {
    const navbar = document.querySelector('.navbar');
    if (!navbar) return;
    const container = navbar.querySelector('.nav-container');
    const nav = navbar.querySelector('nav');
    const links = navbar.querySelector('.nav-links');
    if (!container || !nav || !links) return;

    if (!nav.id) nav.id = 'menu-principale';

    // Pannello mobile: stesso colore della navbar (anche nelle pagine a tema scuro)
    const bg = getComputedStyle(navbar).backgroundColor;
    if (bg && !navbar.classList.contains('navbar-overlay')) {
        navbar.style.setProperty('--nav-panel-bg', bg.replace(/rgba\((\d+),\s*(\d+),\s*(\d+),\s*[\d.]+\)/, 'rgb($1, $2, $3)'));
    }

    // Nel menu mobile aggiungiamo anche il link ai Giovani Volontari, se non c'è già
    const giovani = navbar.querySelector('.giovani-link');
    if (giovani && !links.querySelector('a[href*="giovani-volontari"]')) {
        const li = document.createElement('li');
        li.className = 'nav-mobile-only';
        li.innerHTML = `<a href="${giovani.getAttribute('href')}">Giovani Volontari</a>`;
        links.appendChild(li);
    }

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'nav-toggle';
    toggle.setAttribute('aria-controls', nav.id);
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Apri il menu');
    toggle.innerHTML = '<span aria-hidden="true"></span>';
    container.appendChild(toggle);

    const setOpen = (open) => {
        document.body.classList.toggle('nav-open', open);
        toggle.setAttribute('aria-expanded', String(open));
        toggle.setAttribute('aria-label', open ? 'Chiudi il menu' : 'Apri il menu');
    };

    toggle.addEventListener('click', () => setOpen(!document.body.classList.contains('nav-open')));
    links.addEventListener('click', (e) => { if (e.target.closest('a')) setOpen(false); });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && document.body.classList.contains('nav-open')) {
            setOpen(false);
            toggle.focus();
        }
    });
    document.addEventListener('click', (e) => {
        if (document.body.classList.contains('nav-open') && !navbar.contains(e.target)) setOpen(false);
    });
    window.matchMedia('(min-width: 1025px)').addEventListener('change', (mq) => { if (mq.matches) setOpen(false); });

    // Navbar "piena" dopo un po' di scroll
    const onScroll = () => navbar.classList.toggle('is-scrolled', window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    // Evidenzia la voce del menu della sezione visibile (solo link interni "#...")
    const sectionLinks = [...links.querySelectorAll('a[href^="#"]')];
    const sections = sectionLinks.map(a => document.querySelector(a.getAttribute('href'))).filter(Boolean);
    if (sections.length && 'IntersectionObserver' in window) {
        const spy = new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (!entry.isIntersecting) return;
                sectionLinks.forEach(a => a.classList.toggle('is-active', a.getAttribute('href') === '#' + entry.target.id));
            });
        }, { rootMargin: '-45% 0px -50% 0px' });
        sections.forEach(s => spy.observe(s));
    }
}

// -----------------------------------------------------------------------
// 2. ANIMAZIONI DI COMPARSA allo scroll (rispetta "movimento ridotto")
// -----------------------------------------------------------------------
function initReveal(root = document) {
    const items = root.querySelectorAll('[data-reveal]:not(.is-visible)');
    if (!items.length) return;
    if (prefersReducedMotion || !('IntersectionObserver' in window)) {
        items.forEach(el => el.classList.add('is-visible'));
        return;
    }
    // Piccolo ritardo a cascata per elementi fratelli nella stessa griglia
    items.forEach(el => {
        const siblings = [...el.parentElement.children].filter(c => c.hasAttribute('data-reveal'));
        const idx = siblings.indexOf(el);
        if (idx > 0) el.style.setProperty('--reveal-delay', Math.min(idx * 0.08, 0.4) + 's');
    });
    const io = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('is-visible');
                io.unobserve(entry.target);
            }
        });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    items.forEach(el => io.observe(el));
}

// -----------------------------------------------------------------------
// 3. GALLERIA orizzontale: frecce avanti/indietro
// -----------------------------------------------------------------------
function initGallery() {
    const track = document.querySelector('.gallery-track');
    if (!track) return;
    const step = () => (track.querySelector('figure')?.offsetWidth || 300) + 18;
    document.querySelectorAll('[data-gallery]').forEach(btn => {
        btn.addEventListener('click', () => {
            const dir = btn.dataset.gallery === 'next' ? 1 : -1;
            track.scrollBy({ left: dir * step(), behavior: prefersReducedMotion ? 'auto' : 'smooth' });
        });
    });
}

// -----------------------------------------------------------------------
// 4. HOMEPAGE: prossimo appuntamento + griglia eventi in programma
// -----------------------------------------------------------------------
function createEventCard(event) {
    const card = document.createElement('article');
    card.className = event.past ? 'event-card past-card' : 'event-card';
    card.setAttribute('data-reveal', '');
    const tags = tagsFor(event) + (event.past ? '<span class="tag-badge tag-concluso"><i class="fa-solid fa-check"></i> Concluso</span>' : '');
    card.innerHTML = `
        <div class="event-image-wrapper">
            <img src="${event.image}" alt="${event.title}" class="event-image" loading="lazy" onerror="this.src='${FALLBACK_IMG}'">
            <div class="event-tags-container">${tags}</div>
        </div>
        <div class="event-content">
            <div class="event-date"><i class="fa-regular fa-calendar" aria-hidden="true"></i> ${event.date}</div>
            <h3>${event.title}</h3>
            <p>${event.short_desc}</p>
            <a href="${eventLink(event)}" class="btn-outline">${event.past ? 'Vedi dettagli' : 'Scopri di più'} <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a>
        </div>`;
    return card;
}

function renderNextEvent(box, event) {
    if (!event) {
        box.innerHTML = `
            <div class="next-event-empty">
                <div>
                    <p class="next-event-label"><span class="pulse" aria-hidden="true"></span> Prossimo appuntamento</p>
                    <h2>Il nuovo calendario è in preparazione</h2>
                    <p>Iscriviti al canale WhatsApp per conoscere per primo date e programmi.</p>
                </div>
                <a href="${WHATSAPP_CHANNEL}" target="_blank" rel="noopener" class="btn btn-whatsapp"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i> Avvisami</a>
            </div>`;
        return;
    }

    const start = parseDay(event.start_date);
    const meta = [
        `<span><i class="fa-regular fa-calendar" aria-hidden="true"></i>${event.date}</span>`,
        event.time ? `<span><i class="fa-regular fa-clock" aria-hidden="true"></i>${event.time}</span>` : '',
        event.location ? `<span><i class="fa-solid fa-location-dot" aria-hidden="true"></i>${event.location}</span>` : ''
    ].join('');

    let booking = '';
    if (event.booking_link) {
        const isWa = /wa\.me|whatsapp/.test(event.booking_link);
        booking = `<a href="${event.booking_link}" ${isWa ? 'target="_blank" rel="noopener"' : ''} class="btn ${isWa ? 'btn-whatsapp' : 'btn-phone'}">
            <i class="${isWa ? 'fa-brands fa-whatsapp' : 'fa-solid fa-phone'}" aria-hidden="true"></i> ${event.booking_label || 'Prenota'}</a>`;
    }

    box.innerHTML = `
        <div class="next-event-inner">
            <div class="next-event-media"><img src="${event.image}" alt="${event.title}" onerror="this.src='${FALLBACK_IMG}'"></div>
            <div class="next-event-body">
                <p class="next-event-label"><span class="pulse" aria-hidden="true"></span> Prossimo appuntamento</p>
                <h2>${event.title}</h2>
                <div class="next-event-meta">${meta}</div>
                ${start && start > new Date() ? '<div class="countdown" aria-label="Tempo mancante all\'evento"></div>' : ''}
            </div>
            <div class="next-event-actions">
                <a href="${eventLink(event)}" class="btn btn-primary">Scopri il programma</a>
                ${booking}
            </div>
        </div>`;

    const cd = box.querySelector('.countdown');
    if (cd && start) {
        const tick = () => {
            const diff = Math.max(0, start - new Date());
            const d = Math.floor(diff / 86400000);
            const h = Math.floor(diff / 3600000) % 24;
            const m = Math.floor(diff / 60000) % 60;
            cd.innerHTML = `<div><strong>${d}</strong><span>giorni</span></div><div><strong>${h}</strong><span>ore</span></div><div><strong>${m}</strong><span>min</span></div>`;
        };
        tick();
        setInterval(tick, 30000);
    }
}

function initHomeEvents() {
    const eventsContainer = document.getElementById('events-container');
    const nextBox = document.getElementById('next-event');
    if (!eventsContainer && !nextBox) return;

    fetchEvents()
        .then(events => {
            const upcoming = events
                .filter(e => !e.past)
                .sort((a, b) => (a.start_date || '9999').localeCompare(b.start_date || '9999'));

            if (nextBox) renderNextEvent(nextBox, upcoming[0]);

            if (eventsContainer) {
                eventsContainer.innerHTML = '';
                const featured = upcoming.filter(e => e.featured);
                const list = (featured.length ? featured : upcoming).slice(0, 6);

                if (list.length === 0) {
                    // Nessun evento futuro: mostriamo gli ultimi tre eventi conclusi come "ultimi appuntamenti"
                    const recent = events.filter(e => e.past)
                        .sort((a, b) => (b.end_date || '').localeCompare(a.end_date || ''))
                        .slice(0, 3);
                    eventsContainer.innerHTML = `
                        <div class="events-empty">
                            <i class="fa-regular fa-calendar-plus" aria-hidden="true"></i>
                            <h3>Nessun evento in programma al momento</h3>
                            <p>Stiamo preparando le prossime iniziative. Intanto rivivi gli ultimi appuntamenti.</p>
                        </div>`;
                    recent.forEach(e => eventsContainer.appendChild(createEventCard(e)));
                } else {
                    list.forEach(e => eventsContainer.appendChild(createEventCard(e)));
                }
                initReveal(eventsContainer);
            }
        })
        .catch(error => {
            console.error('Errore caricamento eventi:', error);
            if (nextBox) renderNextEvent(nextBox, null);
            if (eventsContainer) eventsContainer.innerHTML = '<div class="events-empty"><h3>Eventi non disponibili</h3><p>Riprova più tardi o consulta l\'archivio completo.</p></div>';
        });
}

// -----------------------------------------------------------------------
// 5. PAGINA DEL SINGOLO EVENTO (evento.html?id=...)
// -----------------------------------------------------------------------
function initEventDetail() {
    const container = document.getElementById('event-detail-container');
    if (!container) return;

    const eventId = new URLSearchParams(window.location.search).get('id');
    if (!eventId) {
        container.innerHTML = `<h2>Evento non trovato</h2><p>L'ID dell'evento non è specificato.</p>`;
        return;
    }

    fetchEvents()
        .then(events => {
            const event = events.find(e => e.id === eventId);
            if (!event) {
                container.innerHTML = `<h2>Evento non trovato</h2><p>L'evento richiesto non esiste.</p>`;
                return;
            }

            let tagsHTML = tagsFor(event);
            if (event.past) tagsHTML += `<span class="tag-badge tag-concluso"><i class="fa-solid fa-check"></i> Concluso</span>`;

            const pastNoticeHTML = event.past ? `
                <div class="past-event-notice">
                    <i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i>
                    <span>Questo evento si è svolto in data <strong>${event.date}</strong> ed è concluso.</span>
                </div>` : '';

            let metaHTML = `<div class="meta-item"><i class="fa-regular fa-calendar" aria-hidden="true"></i> ${event.date || 'Data da definire'}</div>`;
            if (event.time) metaHTML += `<div class="meta-item"><i class="fa-regular fa-clock" aria-hidden="true"></i> ${event.time}</div>`;
            if (event.location) metaHTML += `<div class="meta-item"><i class="fa-solid fa-location-dot" aria-hidden="true"></i> ${event.location}</div>`;
            if (event.price) metaHTML += `<div class="meta-item"><i class="fa-solid fa-ticket" aria-hidden="true"></i> ${event.price}</div>`;
            if (event.website) metaHTML += `<div class="meta-item"><i class="fa-solid fa-globe" aria-hidden="true"></i> <a href="${event.website}" target="_blank" rel="noopener noreferrer">Sito web</a></div>`;

            let actionsHTML = `<a href="tutti-eventi.html" class="btn btn-secondary"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i> Archivio eventi</a>`;
            if (event.booking_link && !event.past) {
                const isWa = event.booking_link.includes('wa.me') || event.booking_link.includes('whatsapp');
                const isTel = event.booking_link.startsWith('tel:');
                let btnClass = 'btn btn-primary';
                let btnText = 'Prenota ora';
                let targetAttr = 'target="_blank" rel="noopener"';
                if (isWa) {
                    btnClass = 'btn btn-whatsapp';
                    btnText = '<i class="fa-brands fa-whatsapp" aria-hidden="true"></i> Prenota su WhatsApp';
                } else if (isTel) {
                    btnClass = 'btn btn-phone';
                    btnText = `<i class="fa-solid fa-phone" aria-hidden="true"></i> ${event.booking_label || 'Chiama per prenotare'}`;
                    targetAttr = '';
                }
                actionsHTML += `<a href="${event.booking_link}" ${targetAttr} class="${btnClass}">${btnText}</a>`;
            }

            let mediaHTML;
            const gallery = event.gallery && event.gallery.length ? event.gallery : null;
            if (gallery) {
                const slides = gallery.map((img, idx) => `
                    <div class="carousel-slide ${idx === 0 ? 'active' : ''}">
                        <img src="${img}" alt="${event.title} - foto ${idx + 1}" class="event-detail-hero" onerror="this.src='${FALLBACK_IMG}'">
                    </div>`).join('');
                const dots = gallery.map((_, idx) => `
                    <button type="button" class="carousel-dot ${idx === 0 ? 'active' : ''}" data-idx="${idx}" aria-label="Foto ${idx + 1}"></button>`).join('');
                mediaHTML = `
                    <div class="carousel-container" id="event-carousel">
                        <div class="carousel-track">${slides}</div>
                        ${gallery.length > 1 ? `
                        <button type="button" class="carousel-btn prev-btn" aria-label="Foto precedente"><i class="fa-solid fa-chevron-left" aria-hidden="true"></i></button>
                        <button type="button" class="carousel-btn next-btn" aria-label="Foto successiva"><i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button>
                        <div class="carousel-dots">${dots}</div>` : ''}
                    </div>`;
            } else {
                mediaHTML = `<img src="${event.image}" alt="${event.title}" class="event-detail-hero" onerror="this.src='${FALLBACK_IMG}'">`;
            }

            container.innerHTML = `
                <article class="event-detail-card">
                    ${mediaHTML}
                    <div class="event-detail-body">
                        <h1 class="event-detail-title">${event.title}</h1>
                        <div style="margin-bottom: 15px; display: flex; gap: 6px; flex-wrap: wrap;">${tagsHTML}</div>
                        ${pastNoticeHTML}
                        <div class="event-detail-meta">${metaHTML}</div>
                        <div class="event-detail-desc">
                            ${event.full_desc ? event.full_desc.split('\n').map(p => `<p>${p}</p>`).join('') : '<p>Dettagli non disponibili.</p>'}
                        </div>
                        <div class="event-detail-actions">${actionsHTML}</div>
                    </div>
                </article>`;
            document.title = `${event.title} | Proloco Monasterolo del Castello`;

            if (gallery && gallery.length > 1) initCarousel(container);
        })
        .catch(error => {
            console.error('Errore caricamento evento', error);
            container.innerHTML = `<h2>Errore</h2><p>Impossibile caricare i dettagli dell'evento. Riprova più tardi.</p>`;
        });
}

function initCarousel(root) {
    const slides = root.querySelectorAll('.carousel-slide');
    const dots = root.querySelectorAll('.carousel-dot');
    let current = 0;
    let timer;

    const show = (index) => {
        current = (index + slides.length) % slides.length;
        slides.forEach((s, i) => s.classList.toggle('active', i === current));
        dots.forEach((d, i) => d.classList.toggle('active', i === current));
    };
    const restart = () => {
        clearInterval(timer);
        if (!prefersReducedMotion) timer = setInterval(() => show(current + 1), 4000);
    };

    root.querySelector('.prev-btn').addEventListener('click', () => { show(current - 1); restart(); });
    root.querySelector('.next-btn').addEventListener('click', () => { show(current + 1); restart(); });
    dots.forEach(dot => dot.addEventListener('click', () => { show(Number(dot.dataset.idx)); restart(); }));

    // Scorrimento con il dito su smartphone
    let startX = null;
    const box = root.querySelector('.carousel-container');
    box.addEventListener('touchstart', e => { startX = e.touches[0].clientX; }, { passive: true });
    box.addEventListener('touchend', e => {
        if (startX === null) return;
        const dx = e.changedTouches[0].clientX - startX;
        if (Math.abs(dx) > 40) { show(current + (dx < 0 ? 1 : -1)); restart(); }
        startX = null;
    });

    restart();
}

// -----------------------------------------------------------------------
// AVVIO
// -----------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
    initNavbar();
    initReveal();
    initGallery();
    initHomeEvents();
    initEventDetail();
    document.querySelectorAll('[data-year]').forEach(el => { el.textContent = new Date().getFullYear(); });
});
