# Instalação MotionMRO — Ubuntu 24.04 ou 26.04 LTS

## Clientes no Windows

Após atualizar a VPS, abra **Admin → Instalador localhost → Baixar ZIP Windows**. Extraia o ZIP inteiro e abra `INSTALAR.cmd`; ele pede elevação e instala tudo nativamente no Windows, sem WSL, Docker ou virtualização: PostgreSQL, PostgREST, Node, Bun, FFmpeg, HyperFrames, Chromium e UVR opcional, com um serviço local próprio de login/arquivos (`deploy/windows/native/`). Windows 10/11 x64 e 10 GB livres são necessários. A instalação completa ainda precisa de validação em Windows real.

O estúdio abre em `http://localhost:8085`; inicia ao entrar no Windows por tarefa agendada. O login usa a conta do domínio `https://motionmro.com.br`: plano diferente de `none` e licença não bloqueada são exigidos. A API central revalida operações locais; sem internet não autoriza novas gerações/renderizações. A conta administrativa local configura somente seu próprio estúdio e token OpenAI; não recebe credenciais da VPS. Tokens ficam criptografados no computador. Ser administrador do computador permite modificar o código local; isso não é proteção contra adulteração do cliente.

Gerações e MP4s concluídos entram em uma fila de envio privada, repetida automaticamente com o serviço ativo. O Admin principal acompanha clientes, versões, últimas conexões, HTML e MP4. A publicação requer autorização opcional do cliente e aprovação do administrador; ocultar bloqueia novos links (links já emitidos expiram em até 60 segundos). Essas cópias de revisão são independentes do prazo de dois dias dos downloads.

YouTube só reaparece no editor da instalação Windows e exige autorização por download. Um processo Windows lê a sessão do navegador escolhido localmente, nunca a envia à VPS. Chrome/Edge podem impedir essa leitura; usar Firefox ou arquivos autorizados continua sendo a alternativa, sem garantia contra restrições do YouTube.

`ATUALIZAR.cmd` baixa o código atual do GitHub, reinstala dependências, aplica migrações e refaz a versão local, preservando `%USERPROFILE%\.local\share\motionmro` (banco, arquivos e chaves). `ABRIR.cmd` inicia a tarefa e abre o estúdio. Não exclua essa pasta de estado. Registros ficam em `logs` dentro dela.

APIs centrais: `/api/public/desktop` para autenticação, conferência de licença, HTML, autorização de upload e confirmação; `/api/public/desktop-showcase` devolve somente vídeos autorizados/aprovados com links curtos. O prefixo público não dispensa autenticação: operações privadas verificam sessão, licença e proprietário da instalação. Arquivos, segredos e `.git` são excluídos do ZIP.

## Comando único para a VPS

Em uma VPS Ubuntu **24.04 ou 26.04 LTS**, com acesso root/sudo e IP público, execute esta única linha:

```bash
curl -fsSL https://raw.githubusercontent.com/gabrielmaisresultadosonline/fa-a-f-cil/main/deploy/vps-install.sh -o /tmp/motionmro-install.sh && sudo bash /tmp/motionmro-install.sh
```

O instalador detecta o IP, baixa o código público do GitHub e instala o aplicativo, PostgreSQL, autenticação, arquivos privados, Nginx, FFmpeg, HyperFrames, yt-dlp, UVR e a fila de renderização. Ele cria serviços permanentes que voltam após uma reinicialização.

No final, informe o e-mail e uma senha de pelo menos oito caracteres para o administrador. A senha não fica no código nem aparece na lista de processos. O servidor de renderização é configurado automaticamente.

### Acesso após instalar

- Aplicativo: `http://IP-DA-VPS`
- Administração: `http://IP-DA-VPS/admin`
- Renderização: `http://IP-DA-VPS:4400` — já salvo nas configurações.
- Cadastros nesta fase: sem confirmação de e-mail, conforme a etapa de testes pelo IP.
- OpenAI: entre no admin e salve o token do estúdio antes de gerar vídeos.

O firewall libera somente SSH, a porta 80 do aplicativo e a porta 4400 da renderização. PostgreSQL, autenticação interna, armazenamento, aplicação Node e a fila interna ficam em portas locais. Uma regra específica na cadeia `DOCKER-USER` bloqueia também as portas Docker 54320–54329, que poderiam ignorar o UFW. O navegador acessa login e arquivos pelo mesmo endereço do app por meio do Nginx.

### Requisitos recomendados

- Ubuntu 24.04 ou 26.04 LTS, arquitetura AMD64 ou ARM64.
- 4 GB ou mais de RAM, 2 vCPUs, pelo menos 8 GB livres para instalar e 20 GB livres recomendados para vídeos e modelos de áudio.
- Porta SSH disponível e liberação do provedor para as portas 80 e 4400.

A separação de voz pode exigir mais memória. O primeiro download das imagens e modelos demora mais; execuções seguintes preservam banco, projetos, chaves e arquivos. O instalador limpa somente caches recriáveis do apt/pip e interrompe com uma orientação clara se houver menos de 8 GB livres.

## Atualizar ou reparar

Depois de instalado, atualize a VPS com o código mais novo do GitHub em um único comando:

```bash
sudo bash /home/motionmro/app/deploy/update-vps.sh
```

Ele baixa a versão mais nova, mostra os arquivos que mudaram, instala dependências, aplica migrações novas do banco, refaz o build de produção, reinicia o aplicativo e a fila de renderização e confere se os dois responderam. Bancos, projetos, chaves e arquivos de clientes não são tocados.

Para reparar a instalação inteira, execute novamente a linha de instalação. Não apague `/home/motionmro/.local/share/motionmro`: essa pasta contém a configuração, a chave de proteção e os arquivos locais.

Logs:

```bash
sudo journalctl -u motionmro-app -f
sudo journalctl -u motionmro-render -f
sudo journalctl -u motionmro-db -f
```

## Domínio e HTTPS: motionmro.com.br

A VPS informada usa o IP público `189.24.24.252`. No provedor DNS, crie:

| Tipo | Nome | Valor |
| --- | --- | --- |
| A | `@` | `189.24.24.252` |
| A | `www` | `189.24.24.252` |

Para usar a Hostinger como DNS, troque no registro do domínio os nameservers para `hermes.dns-parking.com` e `artemis.dns-parking.com` e crie os dois registros na Hostinger. Se preferir manter o DNS atual, basta criar os registros lá. Não é necessário trocar os nameservers e criar registros em dois lugares.

Depois que os dois endereços apontarem para a VPS, execute:

```bash
sudo bash /home/motionmro/app/deploy/configure-domain.sh motionmro.com.br 189.24.24.252
```

O comando confere o DNS antes de alterar serviços, atualiza os retornos de autenticação, refaz o build, emite o certificado para o domínio e `www`, ativa HTTPS e coloca a renderização em `https://motionmro.com.br/render`. A porta pública 4400 é fechada ao final. Projetos, contas, chaves e arquivos de clientes são preservados; uma cópia da configuração anterior fica em `/etc/motionmro/domain-backup-*`. O script ainda precisa ser validado numa VPS real.

Só habilite compras reais pela InfinitePay depois de conferir o domínio e o HTTPS.

## Cookies do YouTube enquanto estiver no IP

O navegador não envia uma sessão do YouTube por HTTP público. Copie o `cookies.txt` para a VPS e importe pelo terminal:

```bash
sudo bash /home/motionmro/app/deploy/import-youtube-cookies.sh /root/cookies.txt
```

O root faz uma cópia temporária legível pelo serviço, o importador valida e criptografa o arquivo, ativa seu uso e apaga a cópia temporária. O conteúdo nunca é exibido. Depois use **Consultar status** no admin para confirmar; ativação, desativação e remoção continuam disponíveis na tela. Com HTTPS, o envio pelo próprio admin também funciona.

## Limitações desta verificação

- Os scripts e regras são testados no projeto; a execução completa ainda precisa ser conferida em uma VPS Ubuntu real. A remoção de voz usa um Python 3.12 próprio, baixado pelo instalador, mesmo no Ubuntu 26.04.
- Geração OpenAI depende do token e dos modelos disponíveis na conta do estúdio.
- Pagamentos reais ficam desligados até HTTPS, domínio e uma compra autorizada de validação.
- Recuperação de senha por e-mail real exigirá SMTP na etapa seguinte; cadastro e login sem confirmação funcionam sem SMTP.
- YouTube pode bloquear downloads automatizados, e modelos UVR são baixados na primeira utilização.

## Outros instaladores

- [LOCALHOST.md](LOCALHOST.md): ambiente separado para desenvolvimento local, com confirmação por caixa postal de testes.
- `install-ubuntu.sh`: instalador anterior **somente do servidor de vídeos**, ainda ligado ao backend Cloud; não use para a VPS independente.
- `install-vps-ubuntu.sh`: versão anterior para execução a partir de uma pasta já clonada; o comando único acima é o recomendado.

## Redefinir acesso do administrador

```bash
sudo bash /home/motionmro/app/deploy/reset-admin.sh
```
Pede e-mail e nova senha; cria a conta se não existir, confirma o e-mail e dá permissão de administrador.
