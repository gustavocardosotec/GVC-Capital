export const BANCOS = [
  ['Banco do Brasil', 'banco-do-brasil', ['BB']], ['Bradesco', 'bradesco'],
  ['C6 Bank', 'c6', ['C6']], ['Caixa', 'caixa', ['Caixa Econômica Federal', 'CEF']],
  ['Inter', 'inter', ['Banco Inter']], ['Itaú', 'itau', ['Itaú Unibanco']],
  ['Mercado Pago', 'mercado-pago'], ['Neon', 'neon'], ['Nubank', 'nubank', ['Nu']],
  ['Banco Original', 'original', ['Original']], ['PagBank', 'pagbank', ['PagSeguro']],
  ['PicPay', 'picpay'], ['Santander', 'santander'], ['Sicoob', 'sicoob'], ['Sicredi', 'sicredi']
];
export const STREAMINGS = [
  ['Netflix', 'netflix'], ['Spotify', 'spotify'], ['YouTube', 'youtube'],
  ['YouTube Music', 'youtubemusic'], ['Disney+', 'disneyplus', ['Disney Plus']],
  ['Prime Video', 'amazonprime', ['Amazon Prime Video', 'Amazon Prime']],
  ['Max', 'max', ['HBO Max']], ['HBO', 'hbo'], ['Globoplay', 'globoplay'],
  ['Crunchyroll', 'crunchyroll'], ['Apple TV', 'appletv', ['Apple TV+']],
  ['Apple Music', 'applemusic'], ['Paramount+', 'paramountplus', ['Paramount Plus']],
  ['Hulu', 'hulu'], ['Pluto TV', 'plutotv'], ['Twitch', 'twitch'],
  ['DAZN', 'dazn'], ['Deezer', 'deezer'], ['Audible', 'audible'], ['Tidal', 'tidal'],
  ['SoundCloud', 'soundcloud'], ['Plex', 'plex'], ['MUBI', 'mubi'], ['Kick', 'kick'],
  ['Vimeo', 'vimeo'], ['Patreon', 'patreon'], ['Discord', 'discord'], ['iCloud', 'icloud']
];
const normalizar = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/\+/g, ' plus ').replace(/[^a-z0-9]+/g, ' ').trim();
export function marcaPorNome(nome, tipo) {
  const lista = tipo === 'banco' ? BANCOS : tipo === 'streaming' ? STREAMINGS : [...BANCOS, ...STREAMINGS];
  const n = normalizar(nome);
  const op = lista.flatMap(([rotulo, slug, apelidos = []]) => [rotulo, slug, ...apelidos].map(a => ({ n: normalizar(a), rotulo, slug })))
    .filter(x => x.n && (n === x.n || n.startsWith(x.n + ' '))).sort((a, b) => b.n.length - a.n.length)[0];
  if (!op) return null;
  const banco = BANCOS.some(x => x[1] === op.slug);
  return { nome: op.rotulo, slug: op.slug, url: '/assets/logos-' + (banco ? 'bancos/' : 'assinaturas/') + op.slug + (banco ? '.png' : '.svg') };
}
