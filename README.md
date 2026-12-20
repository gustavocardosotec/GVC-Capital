<div align="center">

<img src="assets/logo-horizontal-escuro.png" alt="Logo do GVC Capital" width="320">

# GVC Capital

Do primeiro real ao último gasto, tudo no seu bolso.
Sistema pessoal de finanças, mobile first, feito para o dia a dia.

**Finanças Particulares** · Versão v1.8

🌐 Site oficial: [gvc-capital.vercel.app](https://gvc-capital.vercel.app)

</div>

---

## 📄 Sobre o app

Aplicativo web de uso pessoal para organizar o dinheiro sem planilha e sem caderno. Reúne rendas, contas, investimentos, caixinhas por objetivo e todos os gastos em um painel bonito, rápido e feito para abrir no celular a qualquer momento. No computador ganha menu lateral e painel em colunas.

## ✨ O que tem

- Tela de login segura, com senha oculta e botão para mostrar, e acesso automático quando o aparelho já está conectado.
- Painel inicial enxuto: patrimônio total com animação, entradas e saídas do mês, limite de gastos e últimos lançamentos.
- Rendas com nome, emoji e foto (SENAI, Pé de meia, salário…), com botão de "recebi agora".
- Contas e investimentos com saldo, percentual do CDI e rendimento estimado por mês.
- Caixinhas para separar a renda por objetivo, com porcentagem, meta e barra de progresso.
- Lançamentos de gasto, entrada e dinheiro guardado, com categorias e emojis. O saldo se atualiza sozinho.
- Comprovantes: anexe foto de notinha, comprovante, extrato ou print (com descrição) em qualquer lançamento e em cada renda. No Extrato aparece só um cardzinho com 📎; ao tocar, abre tudo. As imagens entram no backup. Ao subir, um compressor mostra a original e a comprimida lado a lado, com barra para escolher quanto comprimir, opção de preto e branco e ampliação para conferir a leitura. No computador, o botão "Usar o celular (QR code)" abre a câmera do celular na hora e a foto chega direto no PC, com recorte e giro.
- Câmera do celular no computador: ao anexar um comprovante no PC, um QR code abre a câmera do celular; a foto chega direto no computador, com recorte e giro antes de comprimir.
- Gráficos por categoria e dos últimos 6 meses, e planilha Excel ou CSV gerada na hora.
- Aba Backup para todo mundo: backup da conta em arquivo aberto (JSON), backup de cada mês, subir um backup com cópia de segurança e apagar os próprios dados com confirmação.
- Aba Admin (só o administrador): armazenamento do banco, contas (só números), backup de todas as contas, verificação de segurança e registro de ações, protegida por senha.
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

Sintaxe feita por: [**Claude**](https://www.anthropic.com/claude) (Anthropic).

## ⚖️ Direitos

Criação, conteúdo, logo e marca: Gustavo Vicente Cardoso.
© 2027 Gustavo Vicente Cardoso, GVC Capital · Todos os direitos reservados.

⚠️ Este repositório é público apenas para visualização. Não é permitido copiar, modificar, redistribuir ou usar o código, as imagens, a logo ou o nome da marca, no todo ou em parte, sem autorização por escrito do autor.
