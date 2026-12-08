# Roadmap MotionMRO
## Apresentação no destaque da página inicial
- [x] Colocar apresentação no lugar da composição inicial, mover Crie impacto para a seção do estúdio e manter título antes do vídeo no celular
- [x] Reprodução automática muda a 10% de opacidade; Assista reinicia com som, controles de pausa, som e reinício
- [x] Navegador confirmou autoplay mudo a 10%, reinício com som, pausa/play, mudo e reinício em 1280px e 390px com MP4 de teste; catálogo da prévia não tem apresentação publicada
- [ ] Confirmar vídeo publicado na VPS real — depende da atualização da VPS
## Áudio recortado na renderização
- [x] Aceitar áudio recortado ou esticado além do fim do vídeo, enviando só a parte que toca; 15 testes do renderizador passaram
- [ ] Validar no Windows real — depende de update-vps.sh e Atualizar MotionMRO
## Atualização rápida, repouso por inatividade e Limpar tudo
- [x] Atalho Atualizar MotionMRO pula etapas já concluídas; INSTALAR refaz tudo
- [x] Após 1 hora sem uso, encerrar serviços, banco e ícone; atalho MotionMRO inicia de novo
- [x] Perfil > Limpar tudo com confirmação, preservando tokens, configurações, foto de rosto e login
- [x] Testes: 8 de inatividade/limpeza, 43 do instalador em PowerShell simulado, sintaxe de todos os scripts; compilação limpa
- [ ] Validar num Windows real — depende de update-vps.sh e Atualizar MotionMRO
## Luna no Motion e no Overlay
- [x] Usar Luna na direção, roteiro, planejamento, composição e regeneração dos dois; preservar as regras compartilhadas de legibilidade e enquadramento
- [x] 52 testes passaram: seleção Luna, envio das regras, criação e regeneração de Motion/Overlay; respostas controladas, sem chamada paga
- [ ] Validar geração com OpenAI real no localhost — depende da atualização VPS/Windows e conta do cliente
## Luna no Motion e regras de legibilidade
- [x] Voltar direção, roteiro e composição do Motion para Luna; manter Terra somente no Overlay
- [x] Incorporar o anexo de contraste, hierarquia, proteção de texto, enquadramento e auditoria a todas as etapas que usam as regras compartilhadas
- [x] 67 testes passaram e a compilação ficou limpa; criação, retomada, reparo e regeneração recebem as regras compartilhadas, sem reprovação visual automática de Overlay
- [ ] Validar geração com a conta OpenAI real — depende do token do cliente e da atualização da VPS/Windows
## Edição pendente no editor localhost
- [x] Mostrar aba de progresso com edição aguardando aplicação, etapas e porcentagem durante a montagem
- [x] Aplicar, cancelar processamento e descartar edição pendente sem perder overlays ou áudios
- [x] 28 testes passaram; conta temporária com MP4 privado confirmou cancelamento, descarte, aplicação, overlays recuperados e render liberado após reabrir; 390px sem rolagem lateral. Respostas do processamento local controladas, sem IA paga
- [ ] Validar processamento na instalação Windows real — depende de atualizar VPS e Windows
## Ícones próprios, avisos gadget e códigos promocionais
- [x] Ícones MotionMRO e Atualizar nos atalhos e no relógio
- [x] Avisos do Admin no canto da tela do Windows com registro de recebido/visto/fechado/clicado e clientes conectados
- [x] Códigos promocionais com dias de teste, contagem de uso e bloqueio geral com aviso
- [ ] Confirmar gadget e ícones num Windows real — depende de update-vps.sh e Atualizar MotionMRO
## Distribuição econômica conforme anexo
- [x] Centralizar Luna na criação completa de Motion e nas demais etapas editoriais, Terra somente no Overlay, Flare nas imagens novas e Sunburst nas referências; Responses com esforço por etapa e JSON editorial
- [x] Preservar imagens Commons; gerar uma imagem somente quando não houver resultado, com cache privado para imagens novas e rosto, sem repetição automática paga
- [x] 84 testes passaram: modelos por etapa, Responses, esforço editorial, uma imagem medium, cache privado sem chamada paga, Motion, Overlay, cortes e custos; código sem erros
- [ ] Comparar qualidade e custo com vídeos reais — depende da conta OpenAI do cliente e atualização da VPS/Windows
## Motion com imagem de rosto no localhost
- [x] Revisar envio da foto salva e diagnóstico seguro; novo modelo de referência centralizado, MIME restaurado e imagem incluída nos testes de Motion/Overlay
- [x] Impedir que uma falha opcional da imagem com rosto encerre a reserva e bloqueie as cenas seguintes; informar a continuação sem essa imagem
- [x] 35 testes passaram: foto recusada não encerra a reserva; Motion e Overlay continuam, geram e salvam sem a imagem, inclusive na regeneração; compilação sem erros
- [ ] Validar imagem e criação com a conta OpenAI real — depende do token do cliente e da atualização da VPS/Windows
## Compatibilidade FFmpeg 9 no Windows
- [x] Trocar filter_complex_script removido por -/filter_complex; manter arquivos privados e compatibilidade com versões antigas somente após rejeição da opção
- [x] 21 testes passaram: sintaxe atual executada no FFmpeg 8.1.3, MP4 sintético real de oito minutos, rejeição da opção antiga simulada, compatibilidade antiga e limpeza após falha; código sem erros
- [ ] Confirmar vídeo real no notebook — depende de atualização da VPS e Atualizar MotionMRO no Windows
## OpenAI econômica por etapa
- [x] Distribuição atual: Luna na direção, roteiro e composição do Motion, em cortes, narração e demais textos; Terra somente no planejamento/composição dos Overlays, com seleção no servidor
- [x] Registrar modelo realmente usado; preço Luna salvo e confirmado no banco, incluído nos custos e na atualização local sem substituir taxas personalizadas ou registros antigos
- [x] Exigir contraste entre cada texto e seu fundo, inclusive em fundos escuros e na regeneração de Motion/Overlay
- [x] 67 testes passaram: escolha por agente, chamada e registro do mesmo modelo, rejeição de substituição pelo cliente, ausência de fallback caro, custos, Motion, Overlay, cortes, narração e imagens
- [x] Auditoria: criação, retomada e regeneração de Motion/Overlay, reparo de Motion, duas análises dos cortes e textos de narração usam runAgent; transcrição Whisper, imagem OpenAI e voz ElevenLabs mantêm modelos próprios. Totais SQL usam a tabela de preços; referências históricas permanecem intactas
- [ ] Validar geração e qualidade reais — depende do token OpenAI do cliente e atualização da VPS/Windows; testes usaram respostas controladas, sem gasto pago
## Comando longo na renderização Windows
- [x] Retirar FFmpeg/FFprobe do CMD e transferir filtros de ambos motores e áudio para arquivos privados temporários, encurtando caminhos locais
- [x] 24 testes passaram, incluindo MP4 sintético real de 480s com filtros maiores que 8191 caracteres, limpeza após falha e concorrência
- [x] Auditoria: Motion/Overlay/editor enviam manifestos à mesma fila; execução, retomada, normalização, transparência e áudio usam o comando corrigido; cortes manuais/inteligentes já usam comandos diretos por trecho e lista em arquivo; narração/extração/limpeza usam o executor de áudio. Banco guarda referências e não executa FFmpeg; vídeos concluídos e permissões não foram alterados
- [ ] Validar o vídeo do cliente no Windows — depende de atualização da VPS e Atualizar MotionMRO no notebook
## Ordem profissional dos assuntos nos cortes
- [x] IA classifica abertura, desenvolvimento e encerramento e pode mover ideias completas, inclusive chamada de WhatsApp para o final
- [x] Montagem local aceita nova ordem sem sobrepor trechos nem duplicar falas nas margens; transcrição e overlays acompanham a sequência
- [x] 50 testes do app e 6 do renderizador passaram, incluindo MP4 real montado fora da ordem original e chamada de WhatsApp movida ao fim
- [ ] Validar escolha semântica com fala real no Windows — depende de update-vps.sh, ATUALIZAR no PC, vídeo e token OpenAI do cliente
## Seleção múltipla e duplicação no editor
- [x] Selecionar a camada inteira e arrastar um retângulo sobre trechos de várias trilhas
- [x] Mover, excluir e duplicar a seleção na mesma camada, mantendo Desfazer e os limites do vídeo
- [x] 26 testes passaram; navegador confirmou seleção, Ctrl+D, movimento, exclusão, Desfazer, persistência após recarregar e 390px sem erros ou rolagem lateral
- [ ] Validar na instalação Windows real — depende de update-vps.sh e ATUALIZAR no PC
## Andamento e sincronização dos overlays
- [x] Mostrar etapas animadas e progresso real dentro de Criar overlays no editor, mantendo apenas essa cascata aberta
- [x] Garantir que overlays criados na prévia ou no editor apareçam imediatamente nos dois, inclusive na camada própria, sem leitura antiga apagar progresso
- [x] 44 testes focados passaram; navegador com projeto/vídeo reais e produção controlada confirmou prévia → editor → prévia, animação, camada e 390px sem erros ou rolagem lateral, sem chamadas de IA
- [ ] Validar criação com IA real no Windows — depende de update-vps.sh, ATUALIZAR no PC e token do cliente
## Instalações vinculadas por cliente
- [x] Identificar cada máquina com instalação e segredo próprios; registrar sistema, IP e último acesso na VPS sem bloquear troca de IP na mesma máquina
- [x] Recusar login em máquina nova quando o limite for atingido, sem aceitar identificação ou quantidade enviada pelo cliente como autorização
- [x] Admin define de 1 a 10 instalações por cliente, vê máquinas e pode resetar vínculos sem apagar gerações; instalações antigas são vinculadas no próximo login atualizado
- [x] Oito regras passaram em PostgreSQL real: primeira máquina, IP novo, cópia em outro PC, limite 1/3, reinstalação, reset, propriedade, revogação e concorrência; Admin alterou 1→3 e resetou pela UI
- [ ] Validar identificação MachineGuid e login no Windows real — depende de update-vps.sh e ATUALIZAR no PC
## Overlays sem reprovação automática
- [x] Remover aprovação visual e segunda geração automática do Overlay; salvar cada animação e continuar a lista, mantendo revisão posterior no editor e proteção de enquadramento
- [x] 13 testes passaram: conclusão dos 20 overlays sem bloqueio visual, preservação dos já salvos, retomada sem duplicação e regeneração sem nova chamada automática; código verificado sem erros
- [ ] Confirmar criação com o vídeo real no Windows — depende de ATUALIZAR no PC e token do cliente
## Autorização permanente de exemplos
- [x] Manter Publicação de exemplos sempre autorizada, sem aviso de conexão ou atualização manual; Admin continua moderando a vitrine
- [x] Forçar a autorização em instalações antigas, troca de conta e sincronização do domínio; atualizar envios já guardados sem publicá-los automaticamente
- [x] 31 testes passaram; navegador confirmou autorização marcada/bloqueada contra alteração, texto permanente, nenhum aviso de conexão ou botão manual e nenhum erro; migração aplicada sem alterar publicação
- [ ] Validar sincronização na instalação Windows real — depende de ATUALIZAR no PC; domínio próprio depende de update-vps.sh
## Editor em cascata e menu compacto
- [x] Reunir camadas, efeitos, volumes, áudio, gravação, YouTube e cortes numa única cascata à direita, com somente uma seção aberta
- [x] Ocultar Criar overlays depois da conclusão; manter todas as funções e a responsividade
- [x] Menu lateral em ícones, expansão temporária por oito segundos e tema acima da logo
- [x] 12 testes passaram; navegador confirmou as oito ferramentas no modo local simulado, abertura exclusiva, menu 80/240px com recolhimento, temas e layouts 390/1280px sem erros ou rolagem lateral; nenhuma chamada de IA
- [ ] Validar na instalação Windows real — depende de ATUALIZAR no PC
## Efeitos sem perder overlays
- [x] Aplicar aparência sem alterar a revisão da linha do tempo nem reconstruir o editor; preservar overlays e camadas salvos
- [x] Testes de efeitos, criação e fila passaram; overlays e camadas permanecem idênticos ao aplicar/remover aparência, inclusive alinhando projetos antigos, e somente cortes/velocidade geram nova revisão
- [ ] Validar na instalação Windows real — depende de ATUALIZAR no PC
## Editor Overlay compacto e exposição
- [x] Recolher Cortes inteligentes em cascata e compactar Adicionar áudio, Gravar áudio e YouTube local junto à prévia
- [x] Exibir Criar overlays na prévia quando ainda não houver overlays, preservando a revisão obrigatória dos cortes
- [x] Adicionar exposição negativa/positiva à prévia e à montagem FFmpeg, sem empilhar efeitos
- [x] 14 testes passaram, incluindo MP4 realmente clareado/escurecido; navegador confirmou botão da prévia, cascata, áudio, YouTube e exposição em 390/1280px sem erros ou rolagem lateral; modo local simulado, sem chamadas de IA
- [ ] Validar na instalação Windows real — depende de ATUALIZAR no PC
## Histórico e navegação rápida no localhost
- [ ] Carregar listas e dashboard sem baixar vídeos/áudios de todos os projetos; reutilizar histórico por conta e atualizar após salvar
- [ ] Manter a produção e o histórico do Overlay ao navegar entre páginas, sem cancelar cortes nem duplicar geração ao voltar
- [ ] Verificar testes, navegação conectada e troca de página durante produção; Windows real depende de ATUALIZAR no PC
## Retomada automática opcional no localhost
- [x] Opção em Perfil e nas telas Motion/Overlay; continuar etapas pendentes após erro, com espera progressiva, logs, cancelamento e bloqueio de tentativas simultâneas, sem ultrapassar revisão manual dos cortes
- [x] 23 testes passaram; conta temporária conferiu falhas controladas, retomadas repetidas, desligamento, término e leitura do resultado salvo em Motion/Overlay; 887/390px sem erros ou rolagem lateral. Geração e modo desktop simulados, dados privados salvos/lidos realmente
- [ ] Validar na instalação Windows real — depende de ATUALIZAR no PC e token OpenAI do cliente
## Revisão dos cortes, velocidade e compactação no localhost
- [x] Parar após os cortes e abrir editor; criar overlays somente com confirmação
- [x] Cortar/aparar/remover trechos, ajustar velocidade de 0,25× a 4× e compactar seleção consecutiva sem perder a origem
- [x] Aplicar montagem local completa antes dos overlays, com áudio sincronizado, progresso, revisão de versão salva e original preservado
- [x] 63 testes do app e 4 testes de MP4 passaram; conta conectada reproduziu 2×, compactou, dividiu, removeu, salvou 1,5× e leu a montagem FFmpeg real (1,35s), transcrição retimada e original; 390/1280px sem erros ou rolagem lateral. Transporte local foi controlado no teste; não havia token OpenAI para gerar overlays reais
- [ ] Validar geração completa e aplicação no Windows — depende de ATUALIZAR no PC e token OpenAI do cliente
## Revisão profissional dos cortes de fala
- [x] Análise por tamanho real da transcrição e conferência global obrigatória antes de cortar; comparar tomadas, corrigir seleção e restaurar informação útil, usando transcrição completa ou mapas de todas as partes
- [x] Preservar frases completas e margem inicial de 3 ms; impedir união através de falas descartadas e reinserção na transcrição retimada; guarda conservadora para retomadas idênticas e falsas partidas próximas
- [x] 47 testes passaram (44 da seleção/pipeline e 3 de MP4 local); MP4 sintético confirmou original preservado, somente tentativa boa de 700 Hz no áudio, tentativa descartada de 250 Hz ausente e transcrição correspondente
- [ ] Validar escolha semântica com gravação de fala real no Windows — depende de ATUALIZAR no PC, vídeo e token OpenAI do cliente; testes usaram decisões de IA controladas e áudio sintético
## Preparação automática do Windows
- [x] Preparar permissões, pastas, catálogo protegido de integridade e comunicação local antes de INSTALAR/ATUALIZAR, sem desativar proteções; preservar usuário original no UAC e dados existentes
- [x] 42 testes PowerShell/pacote passaram: origem/SHA256, assinatura inválida, arquivos alterados, links, extração/cópia, bloqueios de permissão, loopback, downloads e recuperação; Windows 8/8.1 identificado antes dos downloads, pois a pilha atual exige Windows 10/11 x64
- [ ] Compatibilidade completa Windows 8/8.1 — depende de versões compatíveis e mantidas de Node/Bun/navegador e motores de áudio; a pilha atual não oferece esse suporte e não será forçada desativando segurança
- [ ] Validar UAC, Defender/SmartScreen e instalação completa em Windows real — depende do PC do cliente
## Falhas de acesso nos cortes automáticos
- [x] Corrigir renovação de sessão e distinguir falha de conexão de bloqueio real; renovação passa pelo plano central e token local válido, bloqueios não são contornados
- [x] Registrar causa dos cortes e acesso em Logs, sem expor tokens; etapas de cortes e códigos de conexão são filtrados por proprietário
- [x] Preservar vídeo original e evitar erro não tratado quando o salvamento falhar; substituir vídeo somente após salvar e soltar prévia antes de revogar URL
- [x] 40 testes passaram, incluindo MP4 realmente cortado, interrupção, sessão expirada, falha de salvamento e isolamento dos logs; conta temporária recuperou original 4s e editado 2.02s no editor, sem erros de navegador
- [ ] Confirmar cortes completos na instalação Windows — depende de ATUALIZAR no PC e dos tokens do cliente; falha real dessa máquina não reproduzida aqui
## Cadastros unificados e planos sem créditos
- [x] Listar todos os cadastrados no Admin, inclusive sem instalação, e liberar os mesmos planos reconhecidos no localhost
- [x] Retirar liberação e exibição de créditos, mantendo custos administrativos e projetos existentes
- [x] 26 testes passaram; conta temporária sem instalação recebeu plano mensal no Admin e leu o mesmo plano, 30 dias e download liberado no portal; controles e lista do instalador conferidos, sem erros. Windows/VPS reais dependem da atualização pelo operador
## Cortes automáticos e motores de áudio no localhost
- [x] Transcrever por blocos com tempos de palavras, selecionar trechos coerentes e cortar localmente com progresso real e interrupção antes dos overlays; regras e ordem testadas
- [x] Preservar original cinza, oculto e mudo acima do vídeo editado; reprodução e alternância conferidas com conta temporária e MP4 realmente cortado, sem erros no navegador ou rolagem lateral em 390px
- [x] Corrigir caminho do RNNoise e dependências do DeepFilterNet no Windows; exigir teste real RNNoise no instalador e usá-lo antes da limpeza simples; RNNoise e interrupção testados com mídia real (39 testes passaram; PowerShell/DeepFilterNet Windows não executados aqui)
- [ ] Validar geração completa no Windows — depende do PC e dos tokens do cliente
## Controle central e tutoriais
- [x] Mostrar clientes conectados e enviar mensagens pelo Admin central
- [x] Bloquear acesso local por pausa, cancelamento ou vencimento, com motivo e suporte em aviso obrigatório; 7 regras testadas
- [x] Administrar módulos, capas e vídeos MP4 públicos na VPS; ocultos e caminhos inválidos recusados em testes
- [x] Criar /tutoriais público e acesso interno no localhost; página conferida em 390/1280px sem rolagem lateral
- [ ] Validar envio real de MP4 e bloqueio no Windows — depende de update-vps.sh e ATUALIZAR no PC do cliente
## Promoção em /ferramentamropromo
- [ ] Localizar página original — caminho ausente neste projeto; aguarda link completo do usuário para preservar os valores normais
- [ ] Em dezembro de 2026: anual 12 × R$33 e vitalício 12 × R$100 sem juros, com tarjas grandes e pequenas de “Promoção de fim de ano”, válidas até 31/12/2026
- [ ] De 01/01/2027 a 31/01/2027: mesmas parcelas sem juros e avisos “Promoção início de ano — feliz 2027”; em 01/02/2027 restaurar valores normais e retirar avisos automaticamente
- [ ] Testar limites das datas e condições de preço na página localizada
## Login nativo com conta do domínio
- [x] Studio local em portas privadas (não 8080/4400) e cadastro local recusado; instalador recusa servidor de desenvolvimento no lugar do estúdio; 2 testes do gateway e 22 do instalador passaram (Windows real pendente)
- [x] Configuração local explícita na compilação e login exclusivo de e-mail/senha; validação central existente preservada
- [x] Configuração efetiva do Vite, isolamento de chaves e políticas testados; tela conferida em 390/1280px, páginas públicas do domínio preservadas
- [ ] Confirmar login com a conta real após ATUALIZAR — depende do Windows e da conta na VPS do operador; erro de chave na instalação atual não reproduzido neste ambiente
## Entrada direta no localhost
- [x] Abrir dashboard protegido/login sem vendas ou cadastro local, preservando autenticação e licença central e as páginas públicas do domínio
- [x] Verificar entrada/ambiente/licenças: 19 testes passaram; login sem cadastro conferido em 390px com modo desktop simulado e cadastro do domínio preservado
- [ ] Validar login central completo no instalador — depende de Windows real e atualização da VPS/ZIP pelo operador
## Resultado das etapas no Windows PowerShell
- [x] Preservar código real de saída em configuração do banco, aplicativo, renderizador, UVR, parada e elevação; 22 testes passaram, incluindo continuidade após sucesso, falha real e processos rápidos; abertura automática e execução nativa conferidas por leitura (Windows real ainda pendente; banco criado preservado)
## Primeira instalação sem banco criado
- [x] Pular parada do PostgreSQL ausente ou já parado e evitar falhas por stderr nativo; seis testes de ciclo de vida e três de pacote passaram, sintaxe validada; criação do banco, INSTALAR/ATUALIZAR/ABRIR e inicialização automática conferidos por leitura (Windows real ainda pendente)
## Abertura do instalador no Windows
- [x] Corrigir formato dos três arquivos CMD (ASCII/CRLF e PowerShell pelo caminho do Windows), preservar CRLF no Git e normalizar entradas do ZIP; três testes de pacote passaram (execução em Windows real ainda pendente)
## Progresso do instalador Windows
- [x] Mostrar etapas, porcentagem real/MB/velocidade nos downloads, progresso de extração/cópia, avisos de espera e etapa de falha; nove testes PowerShell/pacote passaram, incluindo download sem dados por 60s (instalação completa em Windows continua pendente)
## Narração opcional ElevenLabs
- [x] Configurar token criptografado e voz própria no Admin central e local
- [x] Gerar fala contínua opcional, ajustar ao tempo do Motion e integrar prévia, editor e MP4
- [x] Testar regras e ajuste de duração: 85 testes do app e 3 do renderizador passaram
- [ ] Validar fala real — depende de token ElevenLabs e da atualização da VPS
## Instalação Windows para clientes
- [x] Preparar ZIP com INSTALAR.cmd, dependências, inicialização automática e atualização preservando dados
- [x] Validar sessão, licença, propriedade e revogação central por API; nenhuma credencial privilegiada distribuída
- [x] Integrar configurações locais de OpenAI, geração/renderização e YouTube com autorização explícita; 43 testes focados passaram
- [x] Enviar HTML e MP4 privados para o Admin; envio real, leitura e reprodução verificados com conta temporária
- [x] Disponibilizar instalador e controle de instalações no Admin, verificados em desktop e 390px
- [ ] Executar INSTALAR e login completo em Windows, testar geração OpenAI, renderização e YouTube local — modo nativo sem virtualização; depende de um Windows real e token do cliente
- [ ] Aplicar atualização e baixar ZIP em motionmro.com.br — depende da execução de update-vps.sh pelo operador
## Progresso da regeneração do Overlay
- [x] Mostrar progresso por etapas em regenerar/aplicar ajuste, incluindo correção, salvamento, conclusão e falha; oito testes passaram, tela verificada com conta temporária no início e erro de OpenAI não configurada, sem chamadas pagas
## Observações no Overlay
- [x] Adicionar observações opcionais de cores e direção criativa, salvar no projeto e encaminhar ao planejamento e às animações; dez testes passaram, campo e recuperação após recarregar verificados com conta temporária em celular/computador, sem chamadas pagas
## Envio de vídeo no Overlay
- [x] Mostrar porcentagem real após criar overlays, impedir envios duplicados e informar falhas; oito testes passaram e envio real verificado com conta temporária, recuperando vídeo de 3s/944158 bytes sem erros no navegador
## Domínio e HTTPS na VPS
- [ ] Apontar motionmro.com.br e www para 189.24.24.252; nameservers públicos atuais são a.auto.dns.br e b.auto.dns.br, diferentes dos informados
- [ ] Executar deploy/configure-domain.sh após o DNS propagar; script preparado, mas não testado numa VPS real
## Tela do editor e renderização
- [x] Remover do editor o seletor "Meu navegador/Servidor", o botão e o diálogo do auxiliar; download sempre pelo servidor
- [x] Remover os seletores de motor (FFmpeg/HyperFrames) e a página de gravação no navegador; renderização sempre FFmpeg no servidor
- [x] Esconder a etiqueta do motor na fila e no status de renderização

## Download de música do YouTube
- [ ] Importar cookies pelo terminal enquanto o acesso for por IP/HTTP; wrapper seguro preparado, sem liberar sessões em HTTP aberto; importação fictícia criptografada e 34 testes passaram
- [ ] Adicionar envio, ativação e remoção de cookies no admin com verificação de administrador e armazenamento privado criptografado; nunca incluir cookies no código
- [x] Auxiliar no computador do usuário removido do produto a pedido: download sempre pelo servidor com cookies do admin; sessão local nunca publicada
- [ ] Conferir formato do arquivo enviado sem expor dados; orientar renovação da sessão compartilhada no chat
- [x] Ativar Node/EJS, atualizar yt-dlp nos três instaladores e no atualizador, proteger cookies e testar download/conversão: 27 testes passaram; aviso de runtime ausente no teste real do link informado
- [ ] Confirmar download real na VPS com cookies ativos + provedor de tokens PO (rodar update-vps.sh e test-youtube.sh e ler o resultado)
## Compatibilidade com acesso pelo IP
- [x] Substituir randomUUID direto no navegador por UUID seguro compatível com HTTP; 30 testes passaram e Chromium confirmou 1.000 UUIDs únicos e validação de cena sem randomUUID em origem HTTP não segura; criação autenticada na VPS aguarda atualização pelo usuário
## Instalação VPS em comando único
- [x] Corrigir acesso público ao login, banco e arquivos usando o IP da VPS e Nginx
- [x] Executar build de produção e manter app, backend e renderização ativos com systemd
- [x] Entregar uma linha de instalação/atualização, administrador seguro e documentação para motionmro.com.br depois
- [x] Validar sintaxe, regras de firewall e separação das credenciais com testes automatizados
- [ ] Concluir a instalação na VPS Ubuntu 26.04.1 do usuário — disco total informado: 50 GB; UVR parou por espaço, então caches foram removidos e temporários direcionados ao disco do app; aguardando nova execução
- [x] Criar update-vps.sh: um comando que baixa o código novo, mostra o que mudou, aplica migrações novas, refaz o build e reinicia app e render; 6 testes passaram

## Impacto do Overlay
- [x] Centralizar novas composições e regenerações, alternando escurecimento e fundo sólido de tela inteira
- [x] Reforçar transições de texto e fundo sem alterar áudio, câmera, editor ou exportação
- [x] Verificar planejamento, regeneração e preservação dos projetos existentes: 24 testes passaram; geração OpenAI real continua pendente do token do estúdio
## Ambiente independente local
- [x] Preparar instalação isolada de PostgreSQL, autenticação e arquivos privados em localhost
- [x] Criar inicialização do app e renderização com credenciais locais, sem alterar o ambiente Cloud
- [x] Validar sintaxe dos instaladores, seis testes de credenciais e esquema/regras em PostgreSQL 17 descartável
- [ ] Executar instalação completa e login pela UI local — depende de Docker e da máquina do usuário; não disponível neste sandbox

## Renovação visual pública
- [x] Refinar vendas, cadastro e login com composição tecnológica e luzes, sem alterar acesso ou regras
- [x] Verificar navegação, formulários e apresentação em celular, tablet e computador

## Área de clientes e vendas
- [x] Testar primeiro em localhost: login admin/cliente, resgate de teste, projetos privados e render FFmpeg com download pela UI
- [x] Ativar armazenamento em nuvem e contas com nome, e-mail e WhatsApp
- [x] Separar administração protegida e dashboard de clientes
- [x] Aplicar planos, créditos e teste único por IP com orçamento total de 90 segundos
- [x] Implementar InfinitePay com pedidos persistentes, confirmação por API e acompanhamento limitado a dez minutos no servidor Node
- [x] Centralizar clientes, gerações e custos na administração
- [x] Isolar projetos por cliente e excluir MP4s após dois dias; preservar dados antigos por importação explícita do admin
- [x] Criar página de vendas, cadastro e login
- [x] Preparar instalador do servidor de renderização para Ubuntu 24.04; sintaxe verificada, não instalado nesta máquina
- [x] Validar acesso, orçamento de teste, reembolso idempotente, reservas concorrentes e isolamento em contas reais
- [ ] Validar pagamento InfinitePay real — depende de publicação pública e compra autorizada; nenhum pagamento realizado
- [ ] Validar geração OpenAI real por cliente — depende do token do estúdio na administração
- [ ] Instalação e teste em Ubuntu/VPS — depende de acesso à máquina; contas e aplicativo continuam hospedados no Lovable Cloud
- [ ] Hospedagem totalmente independente em uma VPS — exige migração própria de autenticação, dados e segredos; não está no instalador de vídeos
- [ ] Imagens geradas por IA — depende de habilitar e configurar geração de imagens na conta OpenAI (pendência anterior)
- [x] Enquadramento automático em prévia/exportação; validação visual e uma tentativa de correção no Motion e Overlay
- [x] Direção visual com SVG e ilustrações para todos os modelos; testes em formatos vertical, quadrado e horizontal
- [x] Pedido original completo em Meus projetos, cópia e reutilização
- [x] Nome excluído do pedido enviado à IA; telas verificadas em 375, 887 e 1440px
- [x] Fase 1–3: dashboard, Motion IA com agentes, editor com prévia e exportação HTML
- [x] Fase 4: Video Overlay IA (envio, transcrição, overlays)
- [x] Exportação MP4 no servidor próprio (FFmpeg / HyperFrames)

## Editor de vídeo por camadas
- [x] Remover a narração automática e as configurações de voz da criação e da Administração
- [x] Abrir editor após a prévia de Motion e Overlay, com vídeo e camadas de áudio separadas
- [x] Adicionar arquivos, gravar áudio e baixar música por link no servidor com yt-dlp
- [x] Separar voz da música no servidor com UVR, mantendo a faixa original recuperável
- [x] Selecionar, mover, cortar, dividir, aparar, excluir e ajustar volume, graves e agudos
- [x] Renderizar no servidor todas as camadas e edições com FFmpeg ou HyperFrames
- [x] Testar regras do editor, fila de áudio, páginas e formatos responsivos

## Renderização em segundo plano
- [x] Fila persistente no servidor com progresso e recuperação após reinício
- [x] Envio de Motion IA e Overlay, acompanhamento e download do MP4
- [x] Testes de fila e recuperação; Motion IA real em ambos motores e Overlay FFmpeg com navegador fechado, retorno e download H.264/AAC

## Perfil e diagnóstico do localhost
- [x] Ocultar modelo, motor e planos no PC; preservar tokens protegidos e consentimento explícito
- [x] Perfil com licença central, produções, tempo medido, espaço ocupado e limpeza segura
- [x] Saudação, suporte WhatsApp e página de registros locais ao vivo; conferidos com conta temporária e dados locais simulados em 390/1280px
- [x] Ajustar execução do PowerShell no YouTube nativo e registrar falhas sem sessões; 54 testes focados e 3 testes do pacote passaram
- [ ] Validar download real do YouTube, licença e limpeza no Windows — depende de ATUALIZAR e do PC do cliente; diagnóstico real da falha anterior ainda não fornecido

## Renderização localhost até Full HD
- [x] Limitar saída e processamento a Full HD, preservando formato e overlays; reduzir a entrada antes do HyperFrames e liberar navegador de camadas antes de iniciar outro
- [x] Verificar execução independente da página e progresso de codificação; acompanhar normalização e aplicação final pelo tempo codificado, ler saída dos dois canais
- [x] 21 testes passaram: limites, fila persistente, recuperação e 3 MP4s reais (4K paisagem/retrato e HD) com áudio alinhado; navegador confirmou layouts originais reduzidos e centralizados
- [ ] Medir o caso IMG_1760.MOV no Windows — arquivo não anexado e PC inacessível; aplicar ATUALIZAR e reenviar a renderização para usar o novo limite
## Teste inicial ajustável no Admin
- [x] Duração editável, lista de quem se cadastrou, travar/liberar todos com aviso para falar com o administrador; WhatsApp abre com a mensagem de suporte
- [ ] Conferir na tela do Admin da VPS — depende de update-vps.sh
