# Servidor MCP do Kuro

O servidor MCP do Kuro expõe as operações da CLI `kuro` como tools [MCP](https://modelcontextprotocol.io).
Um agente de IA (Claude Code, ou qualquer cliente MCP) cria, testa, avalia e promove agentes do
Kuro chamando tools tipadas, sem montar comandos de shell nem interpretar o stdout. O MCP fala com
o serviço pela API, o mesmo caminho da CLI e do console, e não acessa o banco.

## Conectar

Três jeitos, do mais simples ao que exige mais do servidor:

| Jeito | Quando | Precisa de |
|---|---|---|
| [Pelo SSH](#pelo-ssh-kuro-connect) (`kuro connect`) | Você entra no servidor por SSH. **O padrão** | SSH e o uv na sua máquina |
| [Pela URL](#pela-url-mcp) (`/mcp`) | O serviço tem domínio com HTTPS (profile `tls`) | Nada além do Claude Code |
| [Com o `kuro-mcp` na sua máquina](#com-o-kuro-mcp-na-sua-máquina) | Sem SSH nem domínio; ou o serviço local | O uv, e a porta aberta no firewall do provedor |

### Pelo SSH: `kuro connect`

Na sua máquina, um comando (troque `root@meu-servidor` pelo seu acesso SSH). Funciona igual no
bash, no zsh e no PowerShell:

```bash
uv run https://raw.githubusercontent.com/Arthur-Marques-IA/kuro-agent-platform/master/src/agent_service/kuro_connect.py root@meu-servidor
```

Não instala o Kuro: o `kuro_connect.py` é um arquivo só, que usa apenas a biblioteca padrão do
Python, e o uv o roda direto da URL (com o cache vazio, leva cerca de 1,5 s para começar). Sem o uv,
baixe o arquivo e rode com `python3 kuro_connect.py root@meu-servidor` (Python 3.10 ou mais novo).
Com o Kuro já instalado, o mesmo código é o `kuro connect root@meu-servidor`. O
`kuro mcp-config`, rodado no servidor, imprime esse comando com o endereço dele já preenchido.

O MCP passa a rodar **dentro do container** do serviço, chamado pelo SSH, e fala com o serviço por
dentro:

```text
cliente MCP  ──ssh──▶  ~/.kuro/bin/kuro-mcp  ──docker exec──▶  kuro-mcp no container  ──▶  agent-service
```

Por isso não precisa de porta aberta, de certificado nem da chave de API na sua máquina: o
container já tem a chave admin, e o firewall do provedor deixa o SSH passar. O comando confere cada
passo antes do próximo:

1. entra pelo SSH sem senha, porque o cliente MCP não tem como digitar nada. Se não entrar, diz
   qual dos três casos é:
   - **o servidor pede senha:** oferece criar uma chave SSH e instalá-la (pede a senha uma última
     vez). Com `--passphrase`, a chave nova nasce com senha de proteção e vai para o ssh-agent;
   - **a sua chave tem senha de proteção (passphrase) e não está num ssh-agent:** manda carregá-la
     (`ssh-add`; no Windows, o serviço `ssh-agent` ligado), em vez de criar outra chave;
   - **o servidor só aceita chave** e nenhuma das suas foi aceita: pôr a chave pública no
     `authorized_keys` pelo console do provedor, ou apontar a certa com `-i`. Pedir senha não adiantaria;
2. acha o container do `agent-service` (`docker ps` pelo rótulo do compose). Com mais de um Kuro na
   máquina, escolha com `--container`;
3. confere se a imagem já tem o MCP. Imagem de antes desta versão: `docker compose up -d --build`;
4. grava no servidor o `~/.kuro/bin/kuro-mcp`, um script de poucas linhas que roda o `kuro-mcp` no
   container. O cliente o chama com o container de agora: com dois Kuros na máquina, cada registro
   fica no seu; se esse container sumir (a pasta do projeto mudou de nome, o projeto foi clonado de
   novo), o script acha o novo pelo rótulo do compose. Se não der para gravar o script, o registro
   usa o `docker exec` direto, com o nome do container;
5. sobe o MCP com o mesmo comando que o cliente vai usar e chama a tool `health`;
6. só então registra em cada cliente que achar nesta máquina, e diz como ativá-lo:

| Cliente | Como registra | Para ativar |
|---|---|---|
| Claude Code | `claude mcp add` (escopo `user`) | sessão nova; numa aberta, `/mcp` |
| Claude Desktop | `mcpServers` do `claude_desktop_config.json`¹ | fechar por completo e abrir de novo |
| Cursor | `mcpServers` do `~/.cursor/mcp.json` | reiniciar o Cursor |
| VS Code | `code --add-mcp` | `MCP: List Servers` → kuro → Start |

¹ No macOS, em `~/Library/Application Support/Claude`; no Linux, em `~/.config/Claude`; no Windows, em
`%APPDATA%\Claude` ou, na instalação nova (Microsoft Store), em `%LOCALAPPDATA%\Claude-Data\<id>`, que
é para onde o `%APPDATA%\Claude` aponta.

No terminal, pergunta uma vez onde registrar, e avisa se vai trocar um `kuro` que já existe; sem
terminal, registra em todos os que achar e só troca um registro existente com `--yes`. Os arquivos
JSON ganham só a entrada do `kuro`: o resto fica como estava, e o original vai para `<arquivo>.bak`.
Um arquivo com comentários não é reescrito (perderia os comentários): o comando diz o que colar.
Para qualquer outro cliente, a saída traz o `.mcp.json` e o comando do Codex (`codex mcp add`).

| Opção | Para quê |
|---|---|
| `-p 2222`, `-i ~/.ssh/chave`, `-o Opção=valor` | Porta, chave e opções do ssh. Um alias do `~/.ssh/config` também serve como destino |
| `--container nome` | O container, quando há mais de um Kuro rodando |
| `--client nome` | Registra só nesse cliente: `claude-code`, `claude-desktop`, `cursor` ou `vscode` (repetível) |
| `--name`, `--scope` | Nome do servidor nos clientes e escopo no Claude Code (padrão `kuro`, `user`) |
| `--print` | Testa, mas não registra: mostra o comando, o `.mcp.json` e o do Codex |
| `--yes` | Troca um registro com o mesmo nome sem perguntar |
| `--passphrase` | Se precisar criar a chave SSH, cria com senha de proteção e a carrega no ssh-agent |
| `--json`, `--no-input` | Saída em JSON; nunca perguntar nada |

O usuário do SSH precisa poder usar o Docker: `root`, ou alguém no grupo `docker`.

O comando registrado leva keepalive (`ServerAliveInterval=15`, `ServerAliveCountMax=3`,
`ConnectTimeout=15`). Com a rede caída (troca de Wi-Fi, notebook que dormiu), o ssh desiste em
cerca de 45 s em vez de deixar a tool pendurada até o timeout do cliente. O Claude Code não religa
sozinho um servidor que caiu: rode `/mcp` e reconecte o `kuro`.

O comando antigo, `uvx --from "agent-service[mcp] @ git+..." kuro connect`, continua funcionando,
mas instala o projeto inteiro (cerca de 90 pacotes) e, no Windows, o clone falha no limite de tamanho
de caminho se o git não tiver `core.longpaths` ligado.

### Pela URL: `/mcp`

O próprio serviço atende o MCP em `/mcp` (Streamable HTTP), exigindo a chave **admin**. Com um
domínio e o HTTPS do profile `tls` (certificado do Let's Encrypt), não precisa instalar nada:

```bash
claude mcp add --transport http kuro https://kuro.suaempresa.com/mcp -s user --header "Authorization: Bearer sua-chave-admin"
```

`kuro mcp-config --show-key`, no servidor, imprime esse comando pronto quando há domínio no `.env`.

Só com certificado público: o Claude Code não confia na CA própria do profile `ip`, e por HTTP puro
a chave iria em texto claro. O serviço precisa rodar com **um worker** só (o padrão do compose),
porque a confirmação de remover volta para a mesma sessão.

**Sem domínio próprio**, um DNS curinga dá o certificado público do mesmo jeito:
`KURO_API_DOMAIN=203-0-113-10.sslip.io` (o IP da VPS com hífens) e
`docker compose --profile tls up -d`. Precisa das portas 80 e 443 livres e abertas no firewall do
provedor; as condições estão em [Sem domínio próprio: sslip.io](operacao.md#sem-domínio-próprio-sslipio).
Depois, o `kuro mcp-config` imprime o `claude mcp add --transport http` com
`https://203-0-113-10.sslip.io/mcp`.

### Com o `kuro-mcp` na sua máquina

O `kuro-mcp` roda na sua máquina, por stdio, e fala com a URL do serviço:

```text
Claude Code  ──stdio──▶  kuro-mcp (sua máquina)  ──HTTPS──▶  agent-service
```

No servidor, `kuro mcp-config` imprime o comando pronto, em bash e PowerShell:

```bash
docker compose exec agent-service kuro mcp-config --show-key
```

O endereço sai sozinho, nesta ordem:

| No servidor | Endereço que o MCP usa |
|---|---|
| `KURO_PUBLIC_URL=https://...` no `.env` | Esse, como está |
| `KURO_API_DOMAIN=kuro.suaempresa.com` no `.env` (profile `tls`, Let's Encrypt) | `https://kuro.suaempresa.com` |
| O profile `ip` de pé (`docker compose --profile ip up -d`) | `https://<ip-público>:58443`, com o certificado da CA para salvar |
| Nenhum dos três | `http://127.0.0.1:58000`, que só serve para um MCP rodando no próprio servidor |

`--url` sobrepõe tudo isso. Com o profile `ip`, a saída traz também o comando que salva o
certificado da CA em `~/.kuro/`; ele chega pela sua sessão SSH, então é o autêntico. A porta 58443
precisa estar aberta no **firewall do painel do provedor**, que fica fora da VPS: se o MCP diz que
a porta "não respondeu", é ele. Sem acesso ao painel, use o SSH.

A conexão usa as mesmas variáveis da CLI:

| Variável | Para quê |
|---|---|
| `KURO_API_URL` | Endereço do serviço, ex.: `https://kuro.suaempresa.com`. Padrão: `http://127.0.0.1:58000` |
| `KURO_API_KEY` | Chave de escopo **admin**. Sem ela, quase toda tool responde 401 |
| `KURO_CA_BUNDLE` | `.pem` da CA, se o certificado do serviço vem de uma CA própria |
| `KURO_INSECURE=1` | Não valida o certificado. Só para teste local com certificado autoassinado |
| `KURO_TIMEOUT` | Timeout das requisições em segundos (padrão 300 — um `eval` longo leva tempo) |

A partir de um clone deste repositório, com o serviço local:

```bash
claude mcp add kuro --env KURO_API_URL=http://127.0.0.1:58000 --env KURO_API_KEY="$KURO_API_KEY" -- uv --directory "$PWD" run kuro-mcp
```

Ou num `.mcp.json` do projeto onde seus agentes trabalham. A chave fica fora do arquivo: o Claude
Code expande `${KURO_API_KEY}` a partir do seu ambiente, então o `.mcp.json` pode ir para o git.

```json
{
  "mcpServers": {
    "kuro": {
      "command": "uv",
      "args": ["--directory", "/caminho/para/Microservice_Agent", "run", "kuro-mcp"],
      "env": {
        "KURO_API_URL": "https://kuro.suaempresa.com",
        "KURO_API_KEY": "${KURO_API_KEY}"
      }
    }
  }
}
```

### Conferir

Abra uma sessão nova do Claude Code e peça "use a tool health do kuro": ela devolve a versão do
serviço, se a autenticação está ligada e os provedores com credencial. Uma falha de conexão diz
para onde tentou ir. O `claude mcp list` mostrar "Connected" só quer dizer que o processo do MCP
subiu; quem confirma que ele alcança o serviço é a tool `health`.

## O que dá para fazer

| Área | Tools |
|---|---|
| Diagnóstico e modelos | `health`, `providers_list`, `provider_models`, `credentials_list`, `credentials_test` |
| Agentes | `agents_list`, `agent_get`, `agent_apply`, `agent_set`, `agent_replace_text`, `agent_versions`, `agent_revisions`, `agent_integration`, `agents_export`, `agent_rollback`†, `agent_promote`†, `agent_delete`\* |
| Executar | `chat`, `analyze`, `eval`, `tool_invoke` |
| Feedback | `feedback_show`, `feedback_versions`, `feedback_send`, `feedback_remove`, `feedback_rollback`, `feedback_clear`\* |
| Tools | `tools_list`, `tool_get`, `tool_catalog`, `tool_apply`, `tool_invoke`, `tool_delete`\* |
| Execuções | `runs_list` (com `check_failed`/`check`), `run_show`, `run_related`, `run_feedback`, `runs_stats`, `runs_overview`, `runs_sessions`, `run_score` |
| Modo shadow | `runs_agreement`, `runs_reference`, `runs_export` |
| Feedback por trecho do RAG | `run_chunk_feedback`, `chunk_feedback_list`, `chunk_feedback_status`, `chunk_feedback_flagged`, `chunk_feedback_export` |
| Conversas | `sessions_list`, `session_show`, `session_delete`\* |
| Bases de conhecimento | `collections_list`, `collection_get`, `collection_embedders`, `collection_create`, `collection_set`, `collection_versions`, `collection_docs`, `collection_search`, `collection_add`, `collection_edit_doc`, `collection_doc_revisions`, `collection_retest`, `collection_reindex`, `collection_rm_doc`\*, `collection_add_site`, `collection_sources`, `collection_sync_site`, `collection_rm_site`\* |

\* Pede confirmação ao usuário pelo cliente MCP (ver abaixo).
† Em dois passos: prévia, pergunta do agente à pessoa e confirmação (ver abaixo).

O fluxo seguro para mudar um agente em produção é o mesmo da CLI, e o servidor o descreve ao
cliente nas instruções de conexão:

1. `agent_promote(source="r8", to="r8-draft")` cria o draft como cópia da produção;
2. `agent_set` / `agent_apply` no draft;
3. `eval(agent_type="r8-draft", cases_file="casos.jsonl", compare_with="r8")` — veja `verdict.ok`;
4. `agent_promote(source="r8-draft", to="r8")` devolve a prévia; o agente mostra à pessoa, pergunta e,
   com o sim, chama de novo com o `confirm`.

No modo shadow, o dataset do passo 3 sai das próprias execuções, também sem deixar o MCP:

1. `runs_agreement(agent_type="r8")` mostra onde o agente discorda do legado, campo a campo;
2. `runs_reference(run_id, reference={...})` grava (ou corrige) a decisão de referência de um run;
3. `runs_export(agent_type="r8")` devolve os runs com referência como casos `{id, input, dependencies,
   expected}`, prontos para `eval(cases=...)`. Nenhum caso vem cortado: o que não cabe na resposta
   fica de fora e `omitted` diz quantos (filtre com `since`/`agent_version`, ou use `kuro runs export`).

Num agente `analysis` sem legado, a referência vem de um humano: `run_feedback(run_id, value=0,
comment=..., reference={...})` grava o 👎 e a saída correta, e o run entra no `runs_export` do mesmo
jeito. `run_related(run_id)` mostra os runs do mesmo fluxo (mesmo `ciclo_id`, por padrão) em ordem.

## Testar como a integração chama

`chat` aceita a entrada estruturada do `/chat`, além de `message`:

- `events`: o que aconteceu desde a última resposta do agente, em ordem
  (`[{"role": "contact", "content": "...", "at": "..."}]`). Com um evento `contact`, `message` é
  dispensável.
- `context`: o contexto da sessão em blocos (`[{"key", "title", "content", "volatile"}]`). Ausente,
  vale o último enviado na mesma `session_id`; uma lista substitui; `[]` limpa.

É o jeito de reproduzir, em `dry_run`, uma conversa de um agente que roda com contexto em blocos
(configuração, cliente, dívida) e mensagens como eventos, sem escrever um script do lado da
integração. O formato completo está em [integracao.md](integracao.md).

O `eval` continua só para agentes `kind="analysis"`: um agente conversacional ainda não tem
avaliação por dataset.

## Editar um prompt longo

`agent_replace_text(agent_type, old_text, new_text)` troca um trecho das `instructions` sem
reenviar o prompt inteiro, e devolve só o entorno do trecho trocado. Recusa se `old_text` não
aparecer exatamente uma vez. `agent_set` com `instructions` continua valendo para reescrever tudo.

`agents_list` e `agent_get` trazem `prompt_version` (só as instructions) e `agent_version` (a
configuração inteira, o número dos runs). `agent_revisions` traz `changed`: os campos em que cada
revisão difere da anterior.

## Tools são compartilhadas

Uma tool é uma só para todos os agentes que a usam. `tool_apply` numa tool usada por `r8` e por
`r8-draft` muda os dois na hora, e cada um ganha uma revisão de configuração nova sem passar por
promoção. A resposta traz `warnings` com os agentes atingidos. Para testar uma mudança de tool só no
draft, use nele uma cópia da tool com outro nome. Antes de promover, aplique a mudança na tool
original e volte o draft para ela: a promoção copia a lista de `tools`, então promover com a cópia
levaria a cópia (e o nome novo, que aparece no prompt e nos traces) para a produção. Versão de tool
por agente, promovida junto com ele, ainda não existe.

## Confirmação do usuário

Toda operação que na CLI exige `--yes` exige, aqui, **confirmação da pessoa**: remover agente,
tool, conversa ou documento, restaurar uma versão do prompt, promover e zerar a nota de feedback.

**Remover e zerar a nota:** o servidor pede pelo próprio cliente MCP (*elicitation*), que
mostra a pergunta à pessoa e devolve a resposta. Recusar ou cancelar não envia nada ao serviço.
Nessas tools não existe parâmetro que o modelo possa preencher para se autoconfirmar. Se o cliente
MCP não suporta elicitation, a tool falha e devolve o comando equivalente da CLI (ex.:
`kuro agents delete suporte --yes`), para a própria pessoa rodar no terminal.

**Promover (`agent_promote`) e restaurar (`agent_rollback`) são em dois passos**, e quem pergunta é
o agente, na conversa. Há clientes que declaram elicitation e recusam sem mostrar janela nenhuma, e
mudar a produção não pode travar nisso. As duas têm volta (revisões e histórico do prompt); o que
apaga de vez continua na confirmação do cliente. Na promoção:

A prévia é a de `GET /agents/{t}/promote/preview`, a mesma que o console e a CLI mostram, e o
`confirm` vai ao serviço como `expect`: é ele quem recusa (409) se algo mudou.

1. `agent_promote(source, to)` sem `confirm` não grava nada. Devolve `direction` (`origem → destino`),
   `changed` (os campos que mudam no destino), `prompt_diff`, `feedback_rules` (as regras de feedback que
   o destino perde e ganha), `warnings` e um código `confirm`.
   O aviso mais importante: o destino foi alterado **depois** da origem, sinal de direção invertida
   (promover `r8` → `r8-draft` por cima de um draft já editado).
2. O agente mostra a prévia à pessoa e pergunta. Com o sim, chama `agent_promote(source, to,
   confirm="...")`. Se a origem ou o destino mudou desde a prévia, o código não vale mais e a tool
   pede uma prévia nova.

`agent_rollback(agent_type, version)` segue o mesmo desenho: sem `confirm` devolve `prompt_diff` (do
prompt atual para o texto da versão escolhida) e o código; com o `confirm`, grava. Se a versão já é
igual ao prompt atual, responde `unchanged` sem pedir nada.

O diff vem inteiro até 12 mil caracteres. Acima disso ele é cortado, a resposta traz
`prompt_diff_truncated: true` e a instrução ao agente passa a dizer que a pessoa viu só parte; o
diff completo está no console e em `kuro agents promote ... --dry-run`.

O código garante que se grava exatamente o estado que gerou a prévia. Ele **não** prova que a pessoa foi
consultada: isso depende de o agente seguir a instrução. Se você precisa dessa garantia, use a CLI
(`kuro agents promote ... --yes`, `kuro agents rollback ... --yes`) ou o console.

Editar um agente (`agent_set`, `agent_apply`), uma tool (`tool_apply`) ou as regras de feedback não
pede confirmação, como na CLI: tem histórico e versão para voltar. Isso inclui editar direto o
agente de produção, sem passar pelo draft. Essas tools levam `destructiveHint`, porque sobrescrevem
o que existia. As de leitura levam `readOnlyHint`, e só `run_score` e `collection_add`, que apenas
acrescentam, ficam sem nenhuma das duas. `collection_add_site` aceita `include_files` (padrão: sim — os PDF, DOCX, PPTX e XLSX linkados no
escopo entram, lidos sem formatador e com a página em cada trecho). `collection_add_site` e
`collection_sync_site` levam também
`openWorldHint` (saem para a web), e a segunda `destructiveHint` (troca e remove páginas da base). É por essas anotações que o cliente MCP decide o que
pede permissão antes de chamar.

## Diferenças em relação à CLI, de propósito

- **Testes são `dry_run` por padrão.** `chat`, `analyze`, `tool_invoke` e `eval` mandam
  `dry_run: true`, e as tools do agente recebem `X-Kuro-Dry-Run: true`. Um agente testando outro
  não deveria fechar um acordo de verdade por engano. Passe `dry_run=false` quando quiser o efeito.
- **Chave de modelo não passa pelo MCP.** Cadastrar ou trocar uma credencial colocaria a chave no
  contexto do modelo. Use `kuro credentials add` ou o console; `credentials_list` só lista.
- **A sessão de chat é explícita.** A CLI guarda a conversa por agente em `~/.kuro/sessions.json`;
  o MCP não mexe nesse arquivo, para não atropelar as suas conversas. `chat` sem `session_id`
  começa uma conversa nova e devolve o `session_id`; repasse-o para continuar e para
  `feedback_send`. O `user_id` do `chat` é `mcp` (o da CLI é `cli`); `sessions_list`,
  `session_show` e `session_delete` sem `user_id` olham as conversas de todos, e `sessions_list`
  pagina (`page`, com `meta.total_pages`). `session_show` devolve a
  [linha do tempo da sessão](integracao.md#linha-do-tempo-da-sessão): por turno os eventos, a fala, os
  blocos de contexto com `changed`, as tools em `steps`, as fontes e a resposta, paginada por
  `limit`/`cursor`; `raw=true` devolve os runs crus do Agno. O resumo da sessão e as memórias do
  contato não vêm nela.
- **Os testes ficam de fora das listas por padrão.** `runs_list`, `runs_overview` e
  `procedure_funnel` tiram os runs em `dry_run`, para a visão de produção não misturar testes.
  Como o `chat` daqui é `dry_run`, o run que ele acabou de criar se acha por `run_show(run_id)`,
  por `runs_list(session_id=...)` (filtrar pela conversa inclui os testes) ou com
  `include_tests=true`. `runs_sessions` e `runs_stats` não separam os testes.
- **Anexos e correlação.** `chat` e `analyze` aceitam `attachments` (`[{url | content_base64,
  mime_type, filename}]`) e `metadata`, como o `/chat` e o `/analyze`. Prefira `url`: o base64
  passa inteiro pelo contexto do modelo. `analyze` aceita só anexos, sem `document`.
- **Respostas com teto.** Listas vêm resumidas e textos longos (traces, transcrições) são cortados
  em 4000 caracteres com um aviso, para não estourar o contexto do modelo. Além disso, a resposta
  inteira tem teto de ~30 mil caracteres: passou disso (um `run_show` com dezenas de spans, por
  exemplo), textos e listas são cortados até caber e a resposta traz `truncated: true`.
  `agent_versions` lista as versões resumidas (tamanho e começo do texto); `version=N` traz o
  texto inteiro de uma. `agent_get(editable=true)` nunca é cortado, porque volta no `agent_apply`.
  O `eval` devolve só os casos que falharam, junto com o resumo.
- **Cada parâmetro tem descrição** no schema da tool, com os valores aceitos e um exemplo.
- **Tools `kind="python"` só pela CLI ou pelo console** quando o MCP roda no servidor (SSH e `/mcp`):
  o código dela executa dentro do processo do serviço, ao alcance dos segredos do container, e
  `tool_apply` recusa criar ou alterar uma. Com o `kuro-mcp` na sua máquina, funciona como antes.
- **Arquivos por caminho, só com o `kuro-mcp` na sua máquina.** `analyze(document_file=...)`,
  `eval(cases_file=..., rules_file=...)` e `collection_add(file=...)` leem da máquina onde o MCP
  roda. Pelo SSH e pela URL ele roda no servidor, então esses parâmetros são recusados: o caminho
  seria do container, e ler o `.env` dele entregaria os segredos do serviço a quem só tem a chave
  admin. Mande o conteúdo em `document`, `cases`, `rules` ou `text`.

## Desenvolvimento

O servidor fica em `src/agent_service/mcp_server.py` e usa o mesmo cliente HTTP da CLI
(`agent_service/cli/client.py`). O `/mcp` o monta em `src/agent_service/api/mcp_routes.py`. O
`kuro connect` mora em `src/agent_service/kuro_connect.py`, que só pode importar a biblioteca padrão
(é o que o `uv run <url>` baixa sozinho; um teste confere), e `src/agent_service/cli/connect.py` é a
casca da CLI. Os testes ligam um cliente MCP a uma API falsa (`httpx.MockTransport`), sem serviço no
ar: em memória (`tests/test_mcp_server.py`), por HTTP num uvicorn de verdade
(`tests/test_mcp_http.py`), e o `kuro connect` com `ssh`, `claude` e `code` falsos e o teste do MCP
contra um servidor stdio de verdade (`tests/test_connect.py`):

```bash
uv run pytest tests/test_mcp_server.py tests/test_mcp_http.py tests/test_connect.py
```

Para ver as tools num cliente de verdade, o MCP Inspector:

```bash
npx @modelcontextprotocol/inspector uv run kuro-mcp
```
