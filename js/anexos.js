// v1.7 · Comprovantes: notinhas, extratos e fotos ligados a um lançamento ou a uma renda.
// A imagem é comprimida no aparelho (a pessoa vê original x comprimida lado a lado e escolhe quanto) e guardada no banco (tabela "anexos"), por isso entra no backup.
// A lista (sem as imagens) vem junto com o resto dos dados; cada imagem só é baixada quando aparece na tela.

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

  // Abre a janela de comparação. Devolve { id, dados, nome } ou null se a pessoa cancelar.
  async function comprimir(file, i, total, estado) {
    const { im, u } = await abrirImg(file);
    const fonte = im, tamOrig = file.size, urlOrig = u;
    try {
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
        <div class="cmp-ops"><label class="chk"><input type="checkbox" id="cmpPB" ${c0.pb ? 'checked' : ''}> Preto e branco (fica menor)</label><label class="chk"><input type="checkbox" id="cmpZ"> 🔍 Ampliar para conferir a leitura</label>${mais ? '<label class="chk"><input type="checkbox" id="cmpT"> Usar esta configuração nas próximas imagens</label>' : ''}</div>
        <p class="hint hide" id="cmpA" style="color:var(--r)"></p>`,
        botoes: [{ t: 'Cancelar', r: false, cls: 'sec' }, { t: '✅ Usar esta', r: true }]
      });
      const w = [...document.querySelectorAll('.ov.pop')].pop(), q = x => w.querySelector(x), pp = q('.pp');
      pp.classList.add('pp-cmp');
      const R = q('#cmpR'), PB = q('#cmpPB'), Z = q('#cmpZ'), T = q('#cmpT'), usar = q('button[data-i="1"]'), CO = q('#cmpO'), CC = q('#cmpC');
      const infoOrig = () => { q('#cmpOi').textContent = `${fonte.naturalWidth || fonte.width}×${fonte.naturalHeight || fonte.height} · ${tam(tamOrig)}`; q('#cmpOt').textContent = 'Original'; };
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
    } finally { URL.revokeObjectURL(u); }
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

  /* ---------- telas ---------- */
  // k = 'lancamento' | 'renda'; id = do item já salvo (ou vazio para item novo)
  function caixa(k, id) {
    const L = id ? doItem(k, id) : [];
    const lista = L.length
      ? `<div class="anx-g">${L.map(a => `<div class="anx-c"><button type="button" class="anx-t" data-load="${a.id}" data-a="anxVer" data-id="${a.id}" aria-label="Abrir comprovante"><span class="spin"></span></button>${a.nota ? `<small>${esc(a.nota)}</small>` : ''}<button type="button" class="anx-del" data-a="anxDel" data-id="${a.id}" aria-label="Excluir comprovante">🗑️</button></div>`).join('')}</div>`
      : (id ? '<p class="hint" id="anxVazio">Nenhum comprovante ainda.</p>' : '');
    return `<div class="box anx" data-anx-item="${k}:${id || ''}"><b>📎 Comprovantes</b><small class="mut">Notinha, comprovante, extrato, print… Vai junto no backup.</small>${lista}<div class="anx-p hide" id="anxP"></div>
    <div class="row" style="flex-wrap:wrap;gap:8px"><span class="btn sm sec filebtn">📷 Tirar foto<input type="file" accept="image/*" capture="environment" data-anx aria-label="Tirar foto do comprovante"></span><span class="btn sm sec filebtn">🖼️ Escolher imagens<input type="file" accept="image/*" multiple data-anx aria-label="Escolher imagens do comprovante"></span></div>
    <label class="field"><span>Descrição do comprovante (opcional)</span><textarea name="anx_nota" maxlength="300" rows="2" placeholder="Ex.: nota do mercado, holerite de dezembro"></textarea></label></div>`;
  }
  const abriu = raiz => { zerar(); miniaturas(raiz); };

  return { caixa, abriu, escolher, tirar, subir, ver, apagar, conta, zerar, pintaPend, temPend: () => pend.length > 0 };
}
