# Bot Discord: Tickets + Transcripts + Embeds

## Requisitos
- Node.js 18.18 ou superior (recomendado Node 20 LTS)
- Um aplicativo/bot criado no Discord Developer Portal
- Permissões no servidor: View Channels, Send Messages, Embed Links, Attach Files, Read Message History, Manage Channels e Manage Roles (para sobrescrever permissões de canais).

## Instalação
1. Instale o Node.js.
2. Extraia esta pasta.
3. Abra o terminal nesta pasta e execute:
   ```bash
   npm install
   ```
4. Renomeie `.env.example` para `.env` e preencha:
   - `DISCORD_TOKEN`: token do bot (nunca compartilhe).
   - `CLIENT_ID`: Application ID do bot.
   - `GUILD_ID`: ID do servidor (opcional, mas recomendado durante a configuração).
5. No Developer Portal, em OAuth2 > URL Generator, selecione `bot` e `applications.commands`. Convide o bot ao servidor com as permissões listadas acima.
6. Inicie:
   ```bash
   npm start
   ```

## Comandos

### Configurar tickets
`/ticket-configurar canal_painel:#painel canal_logs:#logs_transcripts cargo_suporte:@Equipe`

### Gerenciar painel
- `/ticket-painel-editar titulo:... descricao:... botao:...`
- `/ticket-painel-enviar`

### Gerenciar categorias
- `/ticket-categoria-adicionar nome:Financeiro descricao:Dúvidas financeiras emoji:💳`
- `/ticket-categorias`
- `/ticket-categoria-editar id:1 nome:... descricao:... emoji:...`
- `/ticket-categoria-remover id:1`

As categorias aparecem em um menu suspenso no painel. O Discord permite no máximo 25 opções por menu.

### Criar embeds
Use `/embed` e preencha título, descrição, cor (`#00ff88`), rodapé, URLs de imagens (separadas por espaço ou vírgula) e/ou os campos de anexos `imagem1` até `imagem10`.

O Discord aceita no máximo 10 anexos por mensagem. Links e arquivos são combinados; imagens adicionais são enviadas em mensagens/embeds seguintes quando necessário.

## Observações
- O banco `bot.sqlite` é criado automaticamente na primeira inicialização. Faça backup desse arquivo para preservar configurações e categorias.
- O transcript é gerado ao fechar o ticket e enviado ao canal de logs configurado.
- O transcript pode não ser enviado se o bot não tiver acesso ao histórico ou permissão para anexar arquivos no canal de logs.
- O bot precisa ter permissão para gerenciar canais e alterar permissões.
- O comando `/ticket-painel-enviar` publica um novo painel; ele não edita mensagens antigas automaticamente.
- O campo `botao` do painel fica armazenado como configuração para personalização futura; o painel atual usa o menu de categorias como controle de abertura.
- O token é secreto. Nunca envie seu `.env` ou token para outras pessoas.
