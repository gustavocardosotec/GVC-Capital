<div align="center">

<img src="assets/logo-horizontal-escuro.png" alt="Logo do GVC Capital" width="320">

# GVC Capital

Do primeiro real ao último gasto, tudo no seu bolso.
Sistema pessoal de finanças, mobile first, feito para o dia a dia.

**Finanças Particulares** · Versão v1.10

🌐 Site oficial: [gvc-capital.vercel.app](https://gvc-capital.vercel.app)

</div>

---

## 📄 Sobre o app

Aplicativo web de uso pessoal para organizar o dinheiro sem planilha e sem caderno. Reúne rendas, contas, investimentos, caixinhas por objetivo e todos os gastos em um painel bonito, rápido e feito para abrir no celular a qualquer momento. No computador ganha menu lateral e painel em colunas.

## ✨ O que tem

- Minha conta completa: perfil, números de uso, senha com medidor de força, preferências e controle de sessão por aparelho.
- Tela de login segura, com senha oculta e botão para mostrar, e acesso automático quando o aparelho já está conectado.
- Painel inicial enxuto: patrimônio total com animação, entradas e saídas do mês, limite de gastos e últimos lançamentos.
- Rendas com nome, emoji e foto (SENAI, Pé de meia, salário…), com botão de "recebi agora".
- Contas e investimentos com saldo, percentual do CDI e rendimento estimado por mês.
- CDI do Banco Central, estimativa por período e conferência de saldo com registro de centavos.
- Pagamentos por Pix, cartão, dinheiro, boleto ou transferência, com agendamento de dívidas e contas fixas.
- Assinaturas em aba própria, com cobrança mensal ou anual, testes grátis e lembretes de cancelamento.
- Catálogo de logos de bancos e serviços, com opção de enviar uma imagem própria.
- Edição e exclusão de lançamentos, com atualização dos saldos relacionados.
- Caixinhas para separar a renda por objetivo, com porcentagem, meta e barra de progresso.
- Lançamentos de gasto, entrada e dinheiro guardado, com categorias e emojis. O saldo se atualiza sozinho.
- Comprovantes: anexe foto de notinha, comprovante, extrato ou print (com descrição) em qualquer lançamento e em cada renda. No Extrato aparece só um cardzinho com 📎; ao tocar, abre tudo. As imagens entram no backup. Ao subir, um compressor mostra a original e a comprimida lado a lado, com barra para escolher quanto comprimir, opção de preto e branco e ampliação para conferir a leitura. No computador, o botão "Usar o celular (QR code)" abre a câmera do celular na hora e a foto chega direto no PC, com recorte e giro.
- Câmera do celular no computador: ao anexar um comprovante no PC, um QR code abre a câmera do celular; a foto chega direto no computador, com recorte e giro antes de comprimir.
- Gráficos por categoria e dos últimos 6 meses, e planilha Excel ou CSV gerada na hora.
- Aba Backup para todo mundo: backup da conta em arquivo aberto (JSON), backup de cada mês, subir um backup com cópia de segurança e apagar os próprios dados com confirmação.
- Aba Admin (só o administrador): central de controle em painel único, com visão geral, armazenamento do banco, contas (só números), backup, segurança, atividade e sistema, protegida por senha.
- Painel do celular: abre numa tela só com patrimônio, entradas, dívidas, contas a pagar e caixinhas, sem botões de mexer, e o app completo a um toque.
- Menu rápido da conta (trocar de conta ou sair) e exportação para Excel ou CSV por mês, por ano ou de tudo.
- Tema escuro e claro, instalável no celular e no PC, com modo offline para consulta.
- Botão para sair e remover a conta por completo do aparelho, e outro para apagar todos os dados.

## 🔒 Segurança

Nenhuma chave existe neste repositório nem no navegador. O login e o acesso ao banco passam pelo backend na Vercel (`/api`), que usa variáveis de ambiente. Cada pessoa só enxerga o que é dela por regras de segurança no banco (RLS). Cabeçalhos de segurança e política de conteúdo (CSP) estão em `vercel.json`.

Variáveis necessárias na Vercel (veja `.env.example`): `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY`.

## 👤 Créditos

Criado por **Gustavo Vicente Cardoso (GVC Dev)**  
Instagram: [@gvc.dev](https://www.instagram.com/gvc.dev/)  

Sintaxe feita por: [**Claude**](https://www.anthropic.com/claude) (Anthropic) e [**CODEX**](https://openai.com/codex/) (OpenIA).

## Versão 1.10

Antes de usar, faça um backup e execute `LOCAL/sql/v1.10.sql` no editor SQL do Supabase. Publique a pasta `BUILD` e atualize o aplicativo antes de voltar a lançar pagamentos. A migração acrescenta campos e atualiza a contagem de parcelas vinculadas.

O CDI automático usa a [série 12 do Banco Central](https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados?formato=json) e a conversão diária em base de 252 dias úteis descrita pela [B3](https://www.b3.com.br/pt_br/produtos-e-servicos/negociacao/juros/programa-de-treinamento-di/02-taxas-de-juros.htm). O valor estimado é bruto. O crédito real só entra no extrato após a conferência com o saldo do banco. Feriados e condições de cada produto podem alterar a previsão.

Os logos bancários foram fornecidos pelo autor. Os demais ícones vêm do [Simple Icons](https://github.com/simple-icons/simple-icons) e do Wikimedia Commons, nas páginas de [Disney+](https://commons.wikimedia.org/wiki/File:Disney%2B_logo.svg), [Globoplay](https://commons.wikimedia.org/wiki/File:Globoplay_icon.svg), [Prime Video](https://commons.wikimedia.org/wiki/File:Amazon_Prime_Video_logo.svg), [Pluto TV](https://commons.wikimedia.org/wiki/File:Pluto_TV_logo_2020.svg) e [Hulu](https://commons.wikimedia.org/wiki/File:Hulu_Logo.svg). As marcas pertencem aos seus titulares.

Testes dos cálculos locais em `BUILD` com `npm test`.

## ⚖️ Direitos

Criação, conteúdo, logo e marca: Gustavo Vicente Cardoso.
© 2027 Gustavo Vicente Cardoso, GVC Capital · Todos os direitos reservados.

⚠️ Este repositório é público apenas para visualização. Não é permitido copiar, modificar, redistribuir ou usar o código, as imagens, a logo ou o nome da marca, no todo ou em parte, sem autorização por escrito do autor.
