// v1.7 · Comprovantes: notinhas, extratos e fotos ligados a um lançamento ou a uma renda.
// A imagem é comprimida no aparelho (a pessoa vê original x comprimida lado a lado e escolhe quanto) e guardada no banco (tabela "anexos"), por isso entra no backup.
// A lista (sem as imagens) vem junto com o resto dos dados; cada imagem só é baixada quando aparece na tela.
import qrcode from './vendor/qrcode.js';

export function criarAnexos({ S, db, esc, toast, popup, confirmar, uid, dataBR, atualizar }) {
  const TETO = 450000, MAX_ITEM = 10;
  const FOTO = /^data:image\/(png|jpeg|webp);base64,/;
  const cache = new Map();
  let pend = [];

  const doItem = (k, id) => (S.anexos || []).filter(a => a[k + '_id'] === id);
  const conta = (k, id) => doItem(k, id).length;

  /* ---------- comprimir (com comparação lado a lado) ---------- */
  const CFG = 'gvc.anx.cfg';
  const cfgLer = () => { try { const c = JSON.parse(localStorage.getItem(CFG) || '{}'); return { n: c.n >= 0 && c.n <= 100 ? Math.round(c.n) : 50, pb: !!c.pb }; } catch { return { n: 50, pb: false }; } };
  const cfgSalvar = c => { try { localStorage.setItem(CFG, JSON.stringify(c)); } catch { /* sem espaço: tudo bem */ } };
  const nivel = n => ({ lado: Math.round(2000 - n * 14), q: .9 - n * .0055 }); // 0% = quase original · 100% = bem pequena
  const kb = d => Math.max(1, Math.round(d.length * .75 / 1024));
  const tam = b => (b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.round(b / 1024) + ' KB');
  const abrirImg = file => new Promise((ok, no) => {
    if (!file || !/^image\//.test(file.type)) return no(new Error('Escolha uma imagem (foto ou print)'));
    if (file.size > 25e6) return no(new Error('Imagem grande demais (máx. 25 MB)'));
    const u = URL.createObjectURL(file), im = new Image();
    im.onerror = () => { URL.revokeObjectURL(u); no(new Error('Não consegui ler essa imagem')); };
    im.onload = () => ok({ im, u });
    im.src = u;
  });
  function gerar(im, n, pb) {
    const W = im.naturalWidth || im.width, H = im.naturalHeight || im.height, { lado, q } = nivel(n), k = Math.min(1, lado / Math.max(W, H));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(H * k));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
    if (pb) { // preto e branco com um pouco de contraste: texto de notinha fica nítido e o arquivo menor
      const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
      for (let i = 0; i < p.length; i += 4) { const g = Math.max(0, Math.min(255, (.299 * p[i] + .587 * p[i + 1] + .114 * p[i + 2] - 128) * 1.15 + 128)); p[i] = p[i + 1] = p[i + 2] = g; }
      x.putImageData(d, 0, 0);
    }
    return { dados: c.toDataURL('image/jpeg', q), w: c.width, h: c.height };
  }
  const nomeJpg = f => String(f.name || 'comprovante').replace(/\.[^.]+$/, '').slice(0, 100) + '.jpg';

  const paraCanvas = (src, max = 3000) => {
    const W = src.naturalWidth || src.width, H = src.naturalHeight || src.height, k = Math.min(1, max / Math.max(W, H));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(H * k));
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0, c.width, c.height); return c;
  };
  const girar = base => { const c = document.createElement('canvas'); c.width = base.height; c.height = base.width; const x = c.getContext('2d'); x.translate(c.width, 0); x.rotate(Math.PI / 2); x.drawImage(base, 0, 0); return c; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const doBlob = (c, q = .92) => new Promise(ok => c.toBlob(b => ok(b), 'image/jpeg', q));
  // data URL -> File sem fetch (o CSP só deixa o app falar com o próprio servidor)
  const dataParaFile = (d, nome) => { const b = atob(d.slice(d.indexOf(',') + 1)), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new File([u], nome, { type: d.slice(5, d.indexOf(';')) }); };

  // Recorte: arraste o retângulo (ou as bolinhas) e gire se a foto saiu deitada.
  // Devolve um canvas (recortado/girado), 'sem' (usar como está) ou null (descartar).
  async function recortar(fonte, descartar) {
    let base = paraCanvas(fonte), girou = false;
    const pr = popup({
      icone: '✂️', titulo: 'Recortar', texto: 'Arraste o retângulo para pegar só a notinha. Dá para girar se a foto saiu deitada.',
      html: '<div class="crp" id="crp"><canvas id="crpC"></canvas><div class="crp-box" id="crpB"><i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i><i data-h="n"></i><i data-h="s"></i><i data-h="e"></i><i data-h="w"></i></div></div><div class="row" style="justify-content:center;gap:8px;margin-top:10px;flex-wrap:wrap"><button type="button" class="btn sm sec" id="crpG">↻ Girar</button><button type="button" class="btn sm sec" id="crpT">Selecionar tudo</button></div>',
      botoes: [{ t: descartar ? 'Descartar foto' : 'Cancelar', r: false, cls: 'sec' }, { t: 'Usar sem recortar', r: 'sem', cls: 'sec' }, { t: '✂️ Recortar', r: true }]
    });
    const w = [...document.querySelectorAll('.ov.pop')].pop(), q = x => w.querySelector(x);
    w.querySelector('.pp').classList.add('pp-cmp');
    const cv = q('#crpC'), bx = q('#crpB'), wrap = q('#crp');
    let sc = 1, box = { x: 0, y: 0, w: 0, h: 0 };
    const pinta = () => Object.assign(bx.style, { left: box.x + 'px', top: box.y + 'px', width: box.w + 'px', height: box.h + 'px' });
    const desenha = () => {
      const maxW = Math.min((wrap.parentElement.clientWidth || 320) - 4, 780), maxH = Math.round(innerHeight * .5);
      sc = Math.min(maxW / base.width, maxH / base.height);
      cv.width = Math.max(40, Math.round(base.width * sc)); cv.height = Math.max(40, Math.round(base.height * sc));
      cv.getContext('2d').drawImage(base, 0, 0, cv.width, cv.height);
      box = { x: 0, y: 0, w: cv.width, h: cv.height }; pinta();
    };
    requestAnimationFrame(desenha);
    q('#crpG').addEventListener('click', () => { base = girar(base); girou = true; desenha(); });
    q('#crpT').addEventListener('click', desenha);
    let arr = null;
    bx.addEventListener('pointerdown', e => { arr = { h: (e.target.dataset && e.target.dataset.h) || 'm', x: e.clientX, y: e.clientY, b: { ...box } }; try { bx.setPointerCapture(e.pointerId); } catch { /* ok */ } e.preventDefault(); });
    bx.addEventListener('pointermove', e => {
      if (!arr) return;
      const dx = e.clientX - arr.x, dy = e.clientY - arr.y, b = arr.b, W = cv.width, H = cv.height, MIN = 36;
      let { x, y, w: ww, h: hh } = b;
      if (arr.h === 'm') { x = clamp(b.x + dx, 0, W - b.w); y = clamp(b.y + dy, 0, H - b.h); }
      else {
        if (arr.h.includes('w')) { const nx = clamp(b.x + dx, 0, b.x + b.w - MIN); ww = b.w + (b.x - nx); x = nx; }
        if (arr.h.includes('e')) ww = clamp(b.w + dx, MIN, W - b.x);
        if (arr.h.includes('n')) { const ny = clamp(b.y + dy, 0, b.y + b.h - MIN); hh = b.h + (b.y - ny); y = ny; }
        if (arr.h.includes('s')) hh = clamp(b.h + dy, MIN, H - b.y);
      }
      box = { x, y, w: ww, h: hh }; pinta();
    });
    ['pointerup', 'pointercancel'].forEach(t => bx.addEventListener(t, () => { arr = null; }));
    const { r } = await pr;
    if (r === false) return null;
    if (r === 'sem') return girou ? base : 'sem';
    const sw = Math.max(1, Math.round(box.w / sc)), sh = Math.max(1, Math.round(box.h / sc)), sx = Math.round(box.x / sc), sy = Math.round(box.y / sc);
    const c = document.createElement('canvas'); c.width = sw; c.height = sh;
    c.getContext('2d').drawImage(base, sx, sy, sw, sh, 0, 0, sw, sh);
    return c;
  }

  // Abre a janela de comparação. Devolve { id, dados, nome } ou null se a pessoa cancelar.
  async function comprimir(file, i, total, estado, opc = {}) {
    const { im, u } = await abrirImg(file);
    let fonte = im, tamOrig = file.size, urlOrig = u, urlCorte = null;
    try {
      if (opc.recorte && !estado.fixo) { // foto vinda do celular: já abre o recorte primeiro
        const rc = await recortar(im, true);
        if (rc === null) return null;
        if (rc !== 'sem') { const b = await doBlob(rc); fonte = rc; tamOrig = b.size; urlOrig = urlCorte = URL.createObjectURL(b); }
      }
      if (estado.fixo) { // "usar a mesma configuração nos próximos": sem janela, e aperta mais se passar do teto
        let n = estado.fixo.n, r = gerar(fonte, n, estado.fixo.pb);
        while (r.dados.length > TETO && n < 100) { n = Math.min(100, n + 10); r = gerar(fonte, n, estado.fixo.pb); }
        if (r.dados.length > TETO) throw new Error('Não consegui deixar essa imagem pequena o bastante');
        return { id: uid(), dados: r.dados, nome: nomeJpg(file) };
      }
      const c0 = cfgLer(), mais = total > 1 && i < total - 1;
      const pr = popup({
        icone: '🗜️', titulo: total > 1 ? `Comprimir imagem ${i + 1} de ${total}` : 'Comprimir imagem',
        texto: 'Mexa na barra e compare. Comprima o máximo que ainda dá para ler.',
        html: `<div class="cmp-g"><div><small class="mut" id="cmpOt">Original</small><div class="cmp-b" id="cmpO"><img id="cmpOimg" src="${urlOrig}" alt="Original"></div><small id="cmpOi" class="mut"></small></div><div><small class="mut">Comprimida</small><div class="cmp-b" id="cmpC"><img id="cmpCi" alt="Comprimida"></div><small id="cmpCinfo"></small></div></div>
        <label class="field"><span>Compressão: <b id="cmpN">${c0.n}</b>%</span><input type="range" id="cmpR" min="0" max="100" step="1" value="${c0.n}" aria-label="Quanto comprimir"></label>
        <div class="cmp-ops"><button type="button" class="btn sm sec" id="cmpCorte" style="justify-self:start">✂️ Recortar / girar</button><label class="chk"><input type="checkbox" id="cmpPB" ${c0.pb ? 'checked' : ''}> Preto e branco (fica menor)</label><label class="chk"><input type="checkbox" id="cmpZ"> 🔍 Ampliar para conferir a leitura</label>${mais ? '<label class="chk"><input type="checkbox" id="cmpT"> Usar esta configuração nas próximas imagens</label>' : ''}</div>
        <p class="hint hide" id="cmpA" style="color:var(--r)"></p>`,
        botoes: [{ t: 'Cancelar', r: false, cls: 'sec' }, { t: '✅ Usar esta', r: true }]
      });
      const w = [...document.querySelectorAll('.ov.pop')].pop(), q = x => w.querySelector(x), pp = q('.pp');
      pp.classList.add('pp-cmp');
      const R = q('#cmpR'), PB = q('#cmpPB'), Z = q('#cmpZ'), T = q('#cmpT'), usar = q('button[data-i="1"]'), CO = q('#cmpO'), CC = q('#cmpC');
      const infoOrig = () => { q('#cmpOi').textContent = `${fonte.naturalWidth || fonte.width}×${fonte.naturalHeight || fonte.height} · ${tam(tamOrig)}`; q('#cmpOt').textContent = urlCorte ? 'Recortada (antes de comprimir)' : 'Original'; };
      infoOrig();
      let res = null, t = null;
      const pinta = () => {
        const n = +R.value; q('#cmpN').textContent = n;
        res = gerar(fonte, n, PB.checked);
        q('#cmpCi').src = res.dados;
        const bytes = res.dados.length * .75, p = Math.round((1 - bytes / tamOrig) * 100);
        q('#cmpCinfo').innerHTML = `${res.w}×${res.h} · <b>${kb(res.dados)} KB</b> · ${p >= 0 ? `<span class="pos">−${p}%</span>` : `<span class="neg">+${-p}%</span>`}`;
        const grande = res.dados.length > TETO, A = q('#cmpA');
        A.textContent = grande ? `⚠️ Ainda grande demais para guardar (máx. ${Math.round(TETO * .75 / 1024)} KB). Aumente a compressão.` : '';
        A.classList.toggle('hide', !grande); usar.disabled = grande;
      };
      const agenda = () => { usar.disabled = true; clearTimeout(t); t = setTimeout(pinta, 70); };
      R.addEventListener('input', () => { q('#cmpN').textContent = R.value; agenda(); });
      PB.addEventListener('change', agenda);
      q('#cmpCorte').addEventListener('click', async () => {
        const rc = await recortar(fonte); if (!rc || rc === 'sem') return;
        const b = await doBlob(rc); if (urlCorte) URL.revokeObjectURL(urlCorte);
        fonte = rc; tamOrig = b.size; urlOrig = urlCorte = URL.createObjectURL(b); q('#cmpOimg').src = urlOrig; infoOrig(); agenda();
      });
      Z.addEventListener('change', () => pp.classList.toggle('cmp-zoom', Z.checked));
      let trava = false; // os dois quadros rolam juntos
      const junta = (a, b) => a.addEventListener('scroll', () => { if (trava) return; trava = true; b.scrollLeft = a.scrollLeft; b.scrollTop = a.scrollTop; requestAnimationFrame(() => { trava = false; }); });
      junta(CO, CC); junta(CC, CO);
      pinta();
      const { r } = await pr;
      if (!r || !res) return null;
      const n = +R.value, pb = PB.checked;
      cfgSalvar({ n, pb }); if (T && T.checked) estado.fixo = { n, pb };
      return { id: uid(), dados: res.dados, nome: nomeJpg(file) };
    } finally { URL.revokeObjectURL(u); if (urlCorte) URL.revokeObjectURL(urlCorte); }
  }

  /* ---------- pendentes (ainda não enviadas) ---------- */
  const pintaPend = () => {
    const el = document.querySelector('#sheet #anxP'); if (!el) return;
    el.innerHTML = pend.map(p => `<div class="anx-t"><img src="${esc(p.dados)}" alt="Comprovante a enviar"><button type="button" class="anx-x" data-a="anxRm" data-id="${p.id}" aria-label="Tirar">✕</button></div>`).join('');
    el.classList.toggle('hide', !pend.length);
  };
  const zerar = () => { pend = []; };
  async function escolher(input) {
    const files = [...(input.files || [])]; input.value = '';
    if (!files.length) return;
    const el = document.querySelector('#sheet #anxP'), estado = { fixo: null };
    for (let i = 0; i < files.length; i++) {
      const ja = pend.length + (document.querySelector('#sheet [data-anx-item]') ? conta(...document.querySelector('#sheet [data-anx-item]').dataset.anxItem.split(':')) : 0);
      if (ja >= MAX_ITEM) { toast(`Máximo de ${MAX_ITEM} comprovantes por item`, true); break; }
      if (el && estado.fixo) { el.classList.remove('hide'); el.insertAdjacentHTML('beforeend', '<div class="anx-t" data-tmp="1"><span class="spin"></span></div>'); }
      try { const r = await comprimir(files[i], i, files.length, estado); if (r) pend.push(r); } catch (e) { toast(e.message, true); }
      if (el) el.querySelectorAll('[data-tmp]').forEach(n => n.remove());
      pintaPend();
    }
  }
  const tirar = id => { pend = pend.filter(p => p.id !== id); pintaPend(); };

  /* ---------- enviar ao salvar ---------- */
  // pai = { lancamento_id } ou { renda_id }. O id da imagem nasce no aparelho: reenviar não duplica.
  async function subir(pai, form) {
    if (!pend.length) return 0;
    const nota = form && form.elements.anx_nota ? (form.elements.anx_nota.value || '').trim().slice(0, 300) || null : null;
    let n = 0;
    for (const p of [...pend]) {
      const r = await db('insert', 'anexos', { data: { id: p.id, ...pai, nome: p.nome, dados: p.dados, nota } });
      cache.set(r.id || p.id, { dados: p.dados, nome: p.nome });
      pend = pend.filter(x => x.id !== p.id); n++;
    }
    return n;
  }

  /* ---------- ver ---------- */
  async function obter(id) {
    if (cache.has(id)) return cache.get(id);
    const r = await db('anexo', null, { id });
    if (!FOTO.test(String(r.dados))) throw new Error('Imagem inválida');
    cache.set(id, r); return r;
  }
  async function miniaturas(raiz) {
    const lista = [...raiz.querySelectorAll('.anx-t[data-load]')];
    let i = 0;
    const roda = async () => { while (i < lista.length) { const b = lista[i++]; try { const r = await obter(b.dataset.load); b.innerHTML = `<img src="${esc(r.dados)}" alt="Comprovante">`; } catch { b.innerHTML = '⚠️'; } b.removeAttribute('data-load'); } };
    await Promise.all([roda(), roda(), roda()]);
  }
  async function ver(id) {
    const a = (S.anexos || []).find(x => x.id === id);
    let r; try { r = await obter(id); } catch (e) { return toast(e.message || 'Não consegui abrir', true); }
    await popup({ icone: '🧾', titulo: 'Comprovante', texto: '', html: `<img class="anx-big" src="${esc(r.dados)}" alt="Comprovante">${a && a.nota ? `<p style="margin:10px 0;text-align:left">${esc(a.nota)}</p>` : ''}<p class="hint">Enviado em ${esc(dataBR(String((a && a.created_at) || '').slice(0, 10)))}</p><a class="btn sm sec" style="margin:6px 0" download="${esc(r.nome || a?.nome || 'comprovante.jpg')}" href="${esc(r.dados)}">⬇️ Baixar imagem</a>`, botoes: [{ t: 'Fechar', r: true }] });
  }

  /* ---------- apagar ---------- */
  async function apagar(el) {
    const id = el.dataset.id;
    if (!await confirmar({ icone: '🗑️', titulo: 'Excluir este comprovante?', texto: 'A imagem e a descrição serão apagadas. Essa ação não pode ser desfeita.', ok: 'Excluir' })) return;
    await db('delete', 'anexos', { id });
    S.anexos = (S.anexos || []).filter(a => a.id !== id); cache.delete(id);
    const c = el.closest('.anx-c'), g = c && c.parentElement; if (c) c.remove();
    if (g && !g.children.length) g.outerHTML = '<p class="hint" id="anxVazio">Nenhum comprovante ainda.</p>';
    toast('Comprovante excluído'); if (atualizar) atualizar();
  }

  /* ---------- câmera do celular -> computador (QR code) ---------- */
  const esperar = ms => new Promise(r => setTimeout(r, ms));
  // PC: mostra o QR, fica de olho no banco e, a cada foto que chega, abre recorte + compressor.
  async function celular() {
    const itemEl = document.querySelector('#sheet [data-anx-item]');
    if (!itemEl) return;
    const sessao = uid(), url = `${location.origin}/#/camera/${sessao}`;
    let svg = '';
    try { const qr = qrcode(0, 'M'); qr.addData(url); qr.make(); svg = qr.createSvgTag({ cellSize: 6, margin: 2 }); } catch { return toast('Não consegui gerar o QR code', true); }
    const local = /^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname);
    const pr = popup({
      icone: '📱', titulo: 'Usar a câmera do celular',
      texto: 'Aponte a câmera do celular para o QR code. Se o app pedir, entre na MESMA conta. A câmera abre sozinha: tire a foto e ela aparece aqui.',
      html: `<div class="qr">${svg}</div><p class="hint" id="qrSt">⏳ Aguardando a foto do celular…</p>${local ? '<p class="hint" style="color:var(--r)">⚠️ Você abriu o app por um endereço local; o celular só alcança o site publicado.</p>' : ''}`,
      botoes: [{ t: 'Concluir', r: true }]
    });
    const w = [...document.querySelectorAll('.ov.pop')].pop(), st = t => { const e = w.querySelector('#qrSt'); if (e) e.textContent = t; };
    let ativo = true, recebidas = 0;
    pr.then(() => { ativo = false; });
    while (ativo) {
      let r = null;
      try { r = await db('transf_pegar', null, { sessao }); } catch { /* rede oscilou: tenta de novo */ }
      if (r && r.id && r.dados && ativo) {
        db('delete', 'transferencias', { id: r.id }).catch(() => {});
        const [k, id] = itemEl.dataset.anxItem.split(':');
        if (pend.length + (id ? conta(k, id) : 0) >= MAX_ITEM) { st(`Máximo de ${MAX_ITEM} comprovantes por item.`); toast(`Máximo de ${MAX_ITEM} comprovantes por item`, true); continue; }
        recebidas++; st('📥 Foto recebida! Recorte e comprima.');
        try {
          const rs = await comprimir(dataParaFile(r.dados, `celular-${recebidas}.jpg`), 0, 1, { fixo: null }, { recorte: true });
          if (rs) { pend.push(rs); pintaPend(); st(`✅ ${recebidas} foto(s) recebida(s). Tire outra no celular ou toque em Concluir.`); }
          else st('Foto descartada. Tire outra no celular ou toque em Concluir.');
        } catch (e) { toast(e.message || 'Não consegui usar essa foto', true); }
        continue; // já olha de novo, sem esperar
      }
      await esperar(2000);
    }
  }

  // Celular: tela de câmera (abre a rota #/camera/<sessão>). Tirou a foto -> vai para o computador.
  let camParar = () => {};
  const camSessao = () => (location.hash.match(/^#\/camera\/([0-9a-f-]{36})/i) || [])[1] || '';
  const telaCamera = () => camSessao()
    ? `<div class="cam-wrap"><div class="cam-top"><b>📷 Foto para o computador</b><small class="mut" id="camSt">Abrindo a câmera…</small></div>
      <div class="cam-vid"><video id="camV" playsinline autoplay muted></video><img id="camP" class="hide" alt="Foto tirada"></div>
      <div class="cam-bar" id="camLive"><button class="cam-shot" id="camShot" aria-label="Tirar foto" disabled>📸</button></div>
      <div class="cam-bar hide" id="camRev"><button class="btn sec" id="camOutra">↩️ Tirar outra</button><button class="btn" id="camEnv">✅ Enviar ao computador</button></div>
      <div class="row" style="justify-content:center;gap:8px;flex-wrap:wrap"><span class="btn sm sec filebtn">📂 Usar o app de câmera do celular<input type="file" accept="image/*" capture="environment" id="camF" aria-label="Usar o app de câmera"></span><a class="btn sm sec" href="#/home">Concluir</a></div></div>`
    : '<div class="card vazio"><b>📷</b>Escaneie o QR code que aparece no computador (em “Usar o celular”) para abrir esta tela.</div>';
  function camera(raiz) {
    camParar();
    const sessao = camSessao(); if (!sessao) return;
    const q = x => raiz.querySelector(x), V = q('#camV'), P = q('#camP'), st = t => { q('#camSt').textContent = t; };
    let stream = null, foto = null, envio = null;
    camParar = () => { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; camParar = () => {}; };
    const modo = rev => { q('#camLive').classList.toggle('hide', rev); q('#camRev').classList.toggle('hide', !rev); V.classList.toggle('hide', rev); P.classList.toggle('hide', !rev); };
    const dados = (src, W, H) => {
      let k = Math.min(1, 1800 / Math.max(W, H)), qq = .88, d = '';
      for (let i = 0; i < 6; i++) {
        const c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k);
        const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0, c.width, c.height);
        d = c.toDataURL('image/jpeg', qq); if (d.length <= 900000) break; if (qq > .6) qq -= .1; else k *= .85;
      }
      return d;
    };
    const revisar = d => { foto = d; envio = uid(); P.src = d; modo(true); st('Confira e envie. O computador recebe na hora.'); };
    q('#camShot').addEventListener('click', () => { if (!V.videoWidth) return; revisar(dados(V, V.videoWidth, V.videoHeight)); });
    q('#camOutra').addEventListener('click', () => { foto = null; modo(false); st('Aponte para a notinha e toque no botão.'); });
    q('#camEnv').addEventListener('click', async e => {
      const b = e.currentTarget; if (!foto) return; b.disabled = true; b.classList.add('load');
      try { await db('insert', 'transferencias', { data: { id: envio, sessao, dados: foto } }); foto = null; modo(false); st('✅ Enviada! Pode tirar outra ou tocar em Concluir.'); toast('Enviada ao computador ✅'); }
      catch (x) { toast(x.message || 'Não consegui enviar', true); }
      finally { b.disabled = false; b.classList.remove('load'); }
    });
    q('#camF').addEventListener('change', async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      try { const { im, u } = await abrirImg(f); const d = dados(im, im.naturalWidth, im.naturalHeight); URL.revokeObjectURL(u); revisar(d); } catch (x) { toast(x.message, true); }
    });
    (async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return st('Este navegador não abre a câmera aqui. Use o botão “app de câmera”.');
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        V.srcObject = stream; await V.play().catch(() => {});
        q('#camShot').disabled = false; st('Aponte para a notinha e toque no botão.');
      } catch { st('Não consegui abrir a câmera (permissão negada?). Use o botão “app de câmera”.'); }
    })();
  }

  /* ---------- telas ---------- */
  // k = 'lancamento' | 'renda'; id = do item já salvo (ou vazio para item novo)
  function caixa(k, id) {
    const L = id ? doItem(k, id) : [];
    const lista = L.length
      ? `<div class="anx-g">${L.map(a => `<div class="anx-c"><button type="button" class="anx-t" data-load="${a.id}" data-a="anxVer" data-id="${a.id}" aria-label="Abrir comprovante"><span class="spin"></span></button>${a.nota ? `<small>${esc(a.nota)}</small>` : ''}<button type="button" class="anx-del" data-a="anxDel" data-id="${a.id}" aria-label="Excluir comprovante">🗑️</button></div>`).join('')}</div>`
      : (id ? '<p class="hint" id="anxVazio">Nenhum comprovante ainda.</p>' : '');
    return `<div class="box anx" data-anx-item="${k}:${id || ''}"><b>📎 Comprovantes</b><small class="mut">Notinha, comprovante, extrato, print… Vai junto no backup.</small>${lista}<div class="anx-p hide" id="anxP"></div>
    <div class="row" style="flex-wrap:wrap;gap:8px"><span class="btn sm sec filebtn">📷 Tirar foto<input type="file" accept="image/*" capture="environment" data-anx aria-label="Tirar foto do comprovante"></span><span class="btn sm sec filebtn">🖼️ Escolher imagens<input type="file" accept="image/*" multiple data-anx aria-label="Escolher imagens do comprovante"></span>${matchMedia('(min-width:900px)').matches ? '<button type="button" class="btn sm sec" data-a="anxCel">📱 Usar o celular (QR code)</button>' : ''}</div>
    <label class="field"><span>Descrição do comprovante (opcional)</span><textarea name="anx_nota" maxlength="300" rows="2" placeholder="Ex.: nota do mercado, holerite de dezembro"></textarea></label></div>`;
  }
  function listaLeitura(k, id) {
    const lista = doItem(k, id);
    if (!lista.length) return '';
    return `<section class="det-comprovantes"><h3>Comprovantes</h3><div class="anx-g">${lista.map(a => `<div class="anx-c"><button type="button" class="anx-t" data-load="${esc(a.id)}" data-a="anxVer" data-id="${esc(a.id)}" aria-label="Abrir comprovante"><span class="spin"></span></button>${a.nota ? `<small>${esc(a.nota)}</small>` : ''}</div>`).join('')}</div></section>`;
  }
  const abriu = raiz => { zerar(); miniaturas(raiz); };

  return { telaCamera, camera, camParar: () => camParar(), celular, caixa, listaLeitura, abriu, escolher, tirar, subir, ver, apagar, conta, zerar, pintaPend, temPend: () => pend.length > 0 };
}
