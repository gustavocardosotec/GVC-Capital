// ÚNICA fonte da versão: version.json. Este script copia para os lugares que precisam de um arquivo próprio.
//   node scripts/versao.mjs          -> sincroniza tudo com o version.json
//   node scripts/versao.mjs 1.2      -> muda a versão para 1.2 e sincroniza
//   node scripts/versao.mjs --check  -> só confere (sai com erro se algo estiver fora de sincronia)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const p = f => join(raiz, f);
const arg = process.argv[2];
const v = JSON.parse(readFileSync(p('version.json'), 'utf8'));

if (arg && arg !== '--check') {
  if (!/^\d+\.\d+(\.\d+)?$/.test(arg)) { console.error('Versão inválida. Use algo como 1.2 ou 1.2.1'); process.exit(1); }
  v.versao = arg;
  writeFileSync(p('version.json'), JSON.stringify(v, null, 2) + '\n');
}
const semver = v.versao.split('.').concat(['0', '0']).slice(0, 3).join('.');

// o que o navegador e o service worker leem (importScripts conta para a detecção de atualização)
const versaoJs = `// GERADO por scripts/versao.mjs a partir do version.json. Não edite à mão.\nself.GVC = ${JSON.stringify(v)};\n`;
const pkg = JSON.parse(readFileSync(p('package.json'), 'utf8')); pkg.version = semver;
let readme = readFileSync(p('README.md'), 'utf8')
  .replace(/Versão v[\d.]+/, `Versão v${v.versao}`)
  .replace(/Site oficial: \[[^\]]*\]\([^)]*\)/, `Site oficial: [${v.site}](https://${v.site})`);

const alvos = [['version.js', versaoJs], ['package.json', JSON.stringify(pkg, null, 2) + '\n'], ['README.md', readme]];
let fora = 0;
for (const [f, novo] of alvos) {
  const velho = existsSync(p(f)) ? readFileSync(p(f), 'utf8') : '';
  if (velho === novo) continue;
  if (arg === '--check') { console.error(`✗ ${f} fora de sincronia com version.json`); fora++; } else { writeFileSync(p(f), novo); console.log(`✓ ${f} atualizado`); }
}
if (arg === '--check') process.exit(fora ? 1 : (console.log(`Tudo em v${v.versao}`), 0));
else console.log(`Versão ${v.versao} aplicada.`);
