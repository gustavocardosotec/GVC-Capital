// Service worker. A versão vem do version.js (gerado do version.json): mudou a versão -> este arquivo
// muda para o navegador -> instala, apaga o cache antigo e assume sozinho. Nunca guarda /api (dados financeiros).
importScripts('/version.js');
const V = 'gvc-capital-v' + self.GVC.versao;
const CASCO = ['/', '/version.js', '/css/style.css', '/js/app.js', '/js/api.js', '/js/ui.js', '/js/planilha.js', '/js/calc.js', '/js/banco.js', '/js/admin.js', '/js/anexos.js', '/js/vendor/qrcode.js', '/manifest.webmanifest', '/assets/icons/icon-192.png', '/assets/icons/icon-512.png'];
CASCO.push('/js/moeda.mjs', '/css/financeiro.css', '/js/financas.mjs', '/js/cdi.mjs', '/js/marcas.mjs');
CASCO.push(...['banco-do-brasil','bradesco','c6','caixa','inter','itau','mercado-pago','neon','nubank','original','pagbank','picpay','santander','sicoob','sicredi'].map(n => '/assets/logos-bancos/' + n + '.png'));
CASCO.push(...['amazonprime','applemusic','appletv','audible','crunchyroll','dazn','deezer','discord','disneyplus','globoplay','hbo','hulu','icloud','kick','max','mubi','netflix','paramountplus','patreon','plex','plutotv','soundcloud','spotify','steam','tidal','twitch','vimeo','youtube','youtubemusic'].filter(n => n !== 'steam').map(n => '/assets/logos-assinaturas/' + n + '.svg'));
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(CASCO.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('notificationclick', e => { e.notification.close(); const u = (e.notification.data && e.notification.data.url) || '/'; e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => { for (const c of l) if ('focus' in c) { c.navigate(u).catch(() => {}); return c.focus(); } return clients.openWindow(u); })); });
self.addEventListener('message', e => { if (e.data === 'pular') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('/')))
  );
});
