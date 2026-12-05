# Integrar um sistema ao Kuro

Guia para quem integra um sistema ao Kuro, escrito a partir do caso do RegenteUDSP (R4, R6 e R8).
Os agentes são criados e mantidos **no repositório do sistema integrado**, e este guia explica como
fazer isso: o contrato de chamada, o que fazer em cada erro, o modo shadow e o fluxo de mudança
draft → eval → promote.

Ao atualizar o Kuro, leia as [notas de versão](notas-de-versao.md): cada versão diz o que exige
ação do sistema integrado. A versão no ar aparece em `GET /health` (`version`).

## 1. Quem faz o quê

O Kuro decide e o sistema integrado valida e executa.

| Kuro | Sistema integrado (ex.: Regente) |
|---|---|
| Prompt, modelo e parâmetros | Regras de negócio: preço, desconto, alçada, elegibilidade |
| Decisão estruturada, validada contra o `response_schema` | Revalidar todo número da decisão contra a fonte de verdade |
| Versão da configuração que decidiu (`agent_version`, `config_hash`) | Efeitos colaterais: mensagem, cobrança, acordo |
| Registro de cada execução: tokens, custo, latência, erros | Concorrência: claim por conversa, debounce, daemon |
| Concordância com o legado e avaliação antes de publicar | Fallback quando o Kuro falha, e as chaves liga/desliga |

**A saída da IA não é verdade de negócio.** Um `valor_proposto` ou `oferta_id` que vem do Kuro é
uma escolha do modelo. O sistema integrado confere o valor na fonte antes de usar.

## 2. Acesso

- URL: `https://<host>`. Suba o Kuro com o profile `tls`, porque a chave trafega no header. Sem
  domínio próprio, `<ip-com-hífens>.sslip.io` serve para o piloto (ver
  [operação](operacao.md#sem-domínio-próprio-sslipio)).
- `Authorization: Bearer <RUNTIME_API_KEY>` para executar agentes (`/chat`, `/analyze`) e gravar
  score e referência. A chave `ADMIN_API_KEY` é para a CI que cria e publica agentes. Não use a
  chave admin em produção. A troca da chave runtime não derruba ninguém: por um tempo, a nova e a
  antiga valem juntas ([rotacionar as chaves](operacao.md#rotacionar-as-chaves)).
- **O contrato de cada agente** sai pronto de `GET /agents/{t}/integration` (chave admin;
  `kuro agents integrate <t>`, a aba Integração do console ou a tool `agent_integration` do MCP):
  endpoint com a URL pública do serviço, `dependencies` obrigatórias, campos do corpo, exemplo de
  requisição e de resposta, eventos do stream e a tabela de erros. A URL vem de `KURO_PUBLIC_URL`,
  `KURO_API_DOMAIN` ou do profile `ip`, nessa ordem.
- **OpenAPI de quem integra:** `GET /integration/openapi.json` abre com a chave runtime e traz só as
  rotas que ela alcança, para gerar o cliente (ex.: `openapi-generator` para PHP). O `/docs` e o
  `/openapi.json` completos exigem a chave admin.
- **OpenAPI de um agente só:** `GET /agents/{t}/openapi.json`, também com a chave runtime, traz só
  as rotas que esse agente usa, com `agent_type` fixo (`enum` de um valor), as `dependencies`
  tipadas (com `enum` e as obrigatórias) e, num analista, o `result` no formato do `response_schema`.
  `servers` aponta para a URL pública. É o melhor para gerar o cliente e validar no seu CI. Não traz
  instructions, tools nem modelo. O contrato (`agent_openapi_url`) traz o endereço.
- `GET /ready` (aberta) responde 200 quando o processo está de pé e o banco responde, e 503 quando
  não. É ela que o circuit breaker deve olhar, e não o `/health`.

## 3. O contrato do `/analyze`

```http
POST /analyze
Authorization: Bearer <RUNTIME_API_KEY>
Content-Type: application/json

{
  "agent_type": "r8",
  "document": "{\"lead\": {...}, \"catalogo\": [...], \"historico\": [...], \"ultima_mensagem\": \"...\"}",
  "dependencies": {"canal": "whatsapp"},
  "session_id": "conv-98231",
  "metadata": {"conversation_id": "98231", "ciclo": "webhook", "lead_id": 4412}
}
```

- `document` é o contexto que o seu sistema já monta (hoje o prompt do `ServiceLLM::chatJson()`),
  como texto ou JSON serializado. O teto é `MAX_INPUT_CHARS` (200 mil caracteres).
- `dependencies` são campos declarados em `dependency_fields` do agente, validados por tipo e por
  `enum`. **Eles entram no contexto do modelo.**
- `session_id` agrupa as decisões de uma conversa em `/observability/sessions`. Não cria
  histórico: o analista continua one-shot, e o contexto é sempre o que você manda.
- `metadata` guarda até 20 pares chave/valor que **não vão para o modelo**. Eles ficam gravados
  no run e servem de filtro: `kuro runs list --meta conversation_id=98231`.

Resposta 200:

```json
{
  "agent_type": "r8",
  "result": {"acao": "responder", "enviar_ficha": false, "lead": {"oferta_id": 42, "valor_proposto": 890.0}},
  "run_id": "5b1e…",
  "trace_id": "3f0c…",
  "agent_version": 7,
  "config_hash": "62e6a369f9ea",
  "sources": []
}
```

Guarde `run_id`, `agent_version` e `config_hash` junto com a decisão no seu banco. O `run_id` é o
id da decisão na trilha de auditoria (decisão → validação → efeito), e
`kuro runs show <run_id>` mostra tudo o que aconteceu naquela execução.

### Fontes consultadas (`sources`)

Um agente com `knowledge_collection` consulta a base durante o run. A resposta do `/chat` e do
`/analyze` traz em `sources` os documentos que essas buscas devolveram — as citações da resposta.
No `/chat/stream`, o mesmo campo chega no evento `sources` (`{"sources": [...]}`), logo antes do
`done`, só quando o run terminou sem erro.

```json
"sources": [
  {"title": "Política de trocas", "document": "docs.exemplo.com", "source_url": "https://docs.exemplo.com/trocas",
   "content_id": "a1b2…", "collection": "manuais", "score": 0.91, "chunk_ids": ["c9…", "d4…"]},
  {"title": "Manual de garantia", "document": "Manual de garantia", "source_url": null,
   "content_id": "e5f6…", "collection": "manuais", "score": 0.72, "chunk_ids": ["7a…"]}
]
```

- Um item por documento (ou página de site): os trechos do mesmo documento vêm juntos em
  `chunk_ids`, mesmo que o modelo tenha buscado mais de uma vez. A ordem é do melhor `score` para o
  pior.
- `title` é o título da página num site e o nome do documento num arquivo. `source_url` só existe
  quando o conteúdo veio de uma URL — é o link para mostrar ao usuário.
- É o que o agente **leu**, não necessariamente o que ele citou no texto. Sem busca, `[]`; num
  agente procedural, sempre `[]`.
- O texto de cada trecho não vem na resposta: está no trace (`kuro runs show <run_id>`, span
  `search_knowledge_base`, `metadata.references`).

### Entrada estruturada

No `/chat` e no `/chat/stream`, cada trecho do que o seu sistema sabe pode ir no seu próprio campo,
em vez de tudo concatenado em `message`. O servidor monta o que o modelo lê com gabaritos fixos, e
o run guarda os trechos separados: o console e a transcrição mostram a fala, o histórico e o
contexto sem precisar adivinhar onde cada um começa. Os campos são opcionais: uma chamada só com
`message`, numa sessão que nunca teve contexto, continua exatamente como antes.

| Campo | O que é |
|---|---|
| `message` | A fala nova do contato. Passa a ser opcional quando `events` traz ao menos um evento `contact`: aí a fala é o último deles. Com os dois, `message` é a fala e `events` é o que veio antes dela. Sem nenhum dos dois, 422 |
| `events` | O que aconteceu **desde a última resposta do agente**, em ordem (até 200). `role`: `contact` (o contato), `human_agent` (um atendente humano), `agent_sent` (o que a instituição de fato enviou em nome do agente, que pode diferir do que ele respondeu) ou `system`. Cada item aceita `content`, `at` (ISO 8601), `kind` (`text` ou `document`) e `attachments` |
| `context` | O **contexto da sessão**, em blocos de texto (até 30): `key` (identificador estável, o mesmo a cada turno e único na requisição), `title` (o rótulo, que vira o título do bloco no prompt), `content` e `volatile` (`true` no bloco que muda todo turno, como o contexto temporal: ele não conta como "o contexto mudou") |

**O contexto é estado da sessão.** O servidor lembra o último contexto de cada `session_id`, e o
campo diz o que fazer com ele:

| Na requisição | O contexto da sessão |
|---|---|
| `context` ausente | continua o último enviado nesta `session_id` (nenhum, se nunca houve) |
| `context: [blocos]` | passa a ser exatamente essa lista: não há atualização de um bloco só, mande todos |
| `context: []` | a sessão fica sem contexto |

- **O modelo lê o contexto uma vez por turno, no prompt de sistema**, depois das instruções, e não
  na mensagem. Por isso ele **não entra no histórico**: um bloco que mudou aparece só com o valor
  novo, sem a versão antiga ao lado, e um turno sem `context` não perde o contexto. Mande o
  `context` quando ele mudar; mandá-lo inteiro em todo turno também funciona, e custa o mesmo.
- **Quando um bloco muda, o turno leva um aviso do sistema.** Se o `context` enviado difere do
  vigente (bloco alterado, novo ou removido; os `volatile` não contam), o servidor põe na mensagem
  daquele turno uma linha `[Sistema] O contexto desta conversa foi atualizado agora: bloco "<título>".
  Vale o contexto atual, não o que foi dito antes.` Sem ela, as respostas antigas do agente, que
  ficam no histórico depois do contexto, às vezes venciam o valor novo: num teste com modelo real,
  o agente repetiu o valor antigo em 4 de 16 conversas sem o aviso e em 0 de 18 com ele. O aviso
  fica no histórico (é um fato da conversa); o conteúdo dos blocos, não. O primeiro contexto de
  uma sessão não gera aviso.
- **Uma `session_id` é uma conversa.** Se o canal passa a atender outra pessoa, use outra
  `session_id`: na mesma, o contexto (e o histórico) da pessoa anterior continuaria valendo até
  você mandar outro `context` ou `[]`.
- **Uma chamada só com `message` numa sessão que já tem contexto** herda esse contexto, como um
  `context` ausente, e conta como turno estruturado.

Regras dos campos:

- **`context` não é `dependencies`.** `dependencies` são valores tipados (`cpf`, `canal`), validados
  contra os `dependency_fields` do agente e entregues às tools por `source="dependency"`. `context` é
  texto livre para o modelo ler, sem validação nem uso pelas tools. Um dado que uma tool precisa
  continua em `dependencies`; um parágrafo sobre a situação do contato vai em `context`. Onde cada um
  aparece: os dois vão ao modelo no prompt de sistema, `context` num bloco `# Contexto` que a sessão
  herda até você trocá-lo, `dependencies` num bloco `<additional context>` (JSON) logo depois, só no
  turno em que foram enviadas. Nenhum dos dois entra na mensagem do usuário nem no histórico.
- **`attachments` de um evento só descrevem** o arquivo (`filename`, `mime_type`, `url`,
  `size_bytes`); o modelo vê a descrição, não o conteúdo. Para o modelo ler o arquivo, mande-o em
  `attachments` do corpo, como sempre. Um `content_base64` dentro de um evento é recusado (422).
- **Limites:** a soma dos textos (`message`, o `content` de cada evento, o `title` e o `content` de
  cada bloco) respeita `MAX_INPUT_CHARS` (200 mil caracteres), também no `/chat/stream`. Os rótulos
  do gabarito não contam.
- **422 também** para `key` repetida, `role` fora da lista, bloco sem `key` ou `title` e evento sem
  `content` e sem `attachments`.
- **Agente procedural recusa** `events` e `context` com 422. A extração dele procura na mensagem os
  dados que a pessoa informou: com o contexto junto, pegaria o CPF dos dados do contato como se ela
  tivesse dito. Mande a fala em `message` e os dados que você já tem em `dependencies`, que já
  preenchem as etapas de coleta.
- `GET /agents/{t}/integration` traz `structured_request_example`, e o OpenAPI do agente descreve os
  campos (`InputEvent`, `ContextBlock`).

Os gabaritos. No fim do prompt de sistema, depois das instruções, o contexto vigente (some quando
a sessão não tem contexto):

```text
# Contexto

Este é o contexto atual desta conversa. Ele substitui qualquer versão anterior.

## <title do bloco 1>
<content do bloco 1>

## <title do bloco 2>
<content do bloco 2>
```

O conteúdo dos blocos chega ao modelo como veio: chaves (`{cpf}`) e `$` não são lidos como
variáveis. A mensagem do turno, que é o que vai para o histórico (cada seção vazia some):

```text
# Conversa desde a sua última resposta

[Enviado em seu nome · 2026-11-11T12:36:10Z]
<content>

[Contato · 2026-11-11T12:37:01Z]
<content>

# Mensagem nova do contato

<a fala>
```

Os papéis aparecem como `Contato`, `Atendente humano`, `Enviado em seu nome` e `Sistema`; `at` com
fuso sai em UTC; um evento `kind="document"` ganha `· documento` no rótulo e cada anexo uma linha
`(anexo: nome, tipo)`. Se o último evento for `contact` com o mesmo texto de `message`, ele é a fala
e não se repete na conversa. Sem `message`, a fala é o último evento `contact`, e o que veio depois
dele entra numa seção `# Depois dessa mensagem`. Um evento `agent_sent` com o mesmo texto da última
resposta do agente na sessão (ignorando espaços nas pontas e diferenças de quebra de linha e de
espaço) não entra no texto, porque o histórico já traz essa resposta; ele fica gravado com
`echo: true`. Diferente (a instituição editou a resposta ou mandou outra coisa), entra como sempre.

#### Antes e depois: uma chamada do Regente

Antes, tudo num texto só (resumido):

```json
{
  "agent_type": "r6", "user_id": "aluno-4412", "session_id": "conv-98231",
  "message": "CONFIGURAÇÃO: EFETIVAÇÃO: LIGADA...\nDADOS DO ALUNO:\nNome: Maria\nCurso: Pedagogia\nCONTEXTO DA DÍVIDA: SEM parcela vencida...\nANOTAÇÕES INTERNAS: ...\nCONTEXTO TEMPORAL: Janela 24h ABERTA\nHISTÓRICO DA CONVERSA\n[ATENDENTE] Maria, recebi seus dados...\n[ALUNO] Para finalizar o diploma. Obrigada.\n[FALA DO CONTATO] boa tarde, me envia novamente o comprovante",
  "dependencies": {"cpf": "12345678900"},
  "metadata": {"conversation_id": "98231"}
}
```

Depois, cada trecho no seu campo:

```json
{
  "agent_type": "r6", "user_id": "aluno-4412", "session_id": "conv-98231",
  "message": "boa tarde, me envia novamente o comprovante",
  "events": [
    {"role": "agent_sent", "content": "Maria, recebi seus dados...", "at": "2026-11-11T12:36:10Z"},
    {"role": "contact", "content": "Para finalizar o diploma. Obrigada.", "at": "2026-11-11T12:37:01Z"}
  ],
  "context": [
    {"key": "configuracao", "title": "Configuração desta conversa", "content": "EFETIVAÇÃO: LIGADA..."},
    {"key": "dados_aluno", "title": "Dados do aluno", "content": "Nome: Maria\nCurso: Pedagogia"},
    {"key": "divida", "title": "Contexto da dívida", "content": "SEM parcela vencida..."},
    {"key": "anotacoes", "title": "Anotações internas", "content": "..."},
    {"key": "temporal", "title": "Contexto temporal", "content": "Janela 24h ABERTA", "volatile": true}
  ],
  "dependencies": {"cpf": "12345678900"},
  "metadata": {"conversation_id": "98231"}
}
```

No turno seguinte, se nada no contexto mudou, a chamada vai sem `context` (o servidor usa o desta
sessão); quando a dívida mudar, vai a lista inteira de novo, com o bloco `divida` atualizado. O
`agent_sent` acima, se for exatamente a última resposta do agente, não se repete no texto do modelo.

#### Guia de migração

Cada trecho do texto de hoje tem um lugar. Monte cada campo direto da fonte que já gera o trecho
(não recorte o texto que você monta hoje):

| Trecho de hoje | Vai para |
|---|---|
| Configuração da conversa (EFETIVAÇÃO, chaves liga/desliga) | `context`, `key: "configuracao"` |
| Dados do aluno | `context`, `key: "dados_aluno"`. O CPF ou o id que uma tool usa continua **também** em `dependencies` |
| Contexto da dívida | `context`, `key: "divida"` |
| Anotações internas | `context`, `key: "anotacoes"`: um bloco como os outros. Quando uma anotação nova chega, mande a lista de blocos com o `anotacoes` atualizado |
| Linha temporal (`CONTEXTO TEMPORAL: ...`, janela 24h) | `context`, `key: "temporal"`, com `volatile: true` |
| Histórico com `[ALUNO]` / `[ATENDENTE]` | `events`: `[ALUNO]` vira `role: "contact"`; `[ATENDENTE]` vira `human_agent` quando foi uma pessoa, ou `agent_sent` quando foi a mensagem do agente que o Regente enviou. Mande só o que aconteceu **depois da última resposta do agente** |
| A fala nova (`[FALA DO CONTATO]`, `ÚLTIMA MENSAGEM DO ALUNO:`) | `message` (ou o último evento `contact`) |

- **Não reenvie a conversa inteira em `events`.** Com `num_history_runs > 0`, o histórico da sessão já
  devolve ao modelo os turnos anteriores (cada um com os eventos e a fala daquele turno, sem o
  contexto). Reenviar tudo em `events` a cada turno faz o modelo ver o mesmo turno duas vezes. Se o
  agente roda com `num_history_runs: 0` e o seu sistema é a fonte do histórico, aí sim mande o
  histórico em `events`.
- **Mande o `context` quando ele mudar** (ou em todo turno, se for mais simples de montar: o custo é
  o mesmo). Instruções do tipo "vale sempre o contexto mais recente" ou "ignore o contexto de
  mensagens anteriores" deixam de ser necessárias: o modelo só vê o contexto vigente. Pode tirá-las
  do prompt no draft.
- **Conversa nova, `session_id` nova.** Se o número de WhatsApp passa a falar com outra pessoa (ou
  outro atendimento começa), use outra `session_id`, em vez de reaproveitar a da conversa anterior:
  na mesma, o contexto e o histórico da pessoa anterior seguiriam valendo.
- Mantenha as `key` iguais de um turno para o outro: é por elas (e pelo hash de cada bloco, que o run
  guarda) que o console diz se o contexto mudou.
- Teste num draft antes (`kuro agents promote r6 --to r6-draft`, eval com casos no formato novo): o
  texto que o modelo lê muda de forma, e as instructions que citam os rótulos antigos ("veja a
  seção HISTÓRICO DA CONVERSA") precisam citar os novos. O contexto agora fica no fim do prompt de
  sistema, sob `# Contexto`, e não mais na mensagem.

#### O que o run guarda

`runs.message` guarda a mensagem do turno que o modelo leu (na entrada estruturada, os eventos e a
fala montados pelo gabarito, **sem o contexto**), para os filtros e buscas de sempre. Três colunas
guardam os trechos, e saem no detalhe do run (`GET /observability/runs/{run_id}/trace`,
`kuro runs show`):

- `run.input_message`: a fala pura (também na listagem de runs);
- `input_events`: os eventos na ordem recebida, `{role, content, at, kind, attachments, speech}`;
  `speech: true` marca o evento que é a fala nova, quando ela veio como evento, e `echo: true` o
  `agent_sent` igual à última resposta, que ficou fora do texto do modelo;
- `input_context`: o contexto **vigente** no turno (o enviado, ou o herdado da sessão quando o
  `context` não veio), `{key, title, content, volatile, hash}`, com `hash` = sha256 do `content`. É
  daqui que o servidor tira o contexto da sessão: o do run mais recente que tem contexto.

Numa chamada só com `message` numa sessão sem contexto, as três ficam nulas. Os runs e as sessões de
antes da `0.3.0` ficam como **entrada não estruturada**: não há retrocarga, porque separar o texto
antigo seria adivinhar. Os runs estruturados gravados pela `0.3.0` guardam em `runs.message` o texto
com o contexto colado, como era; o contexto deles continua em `input_context`.

#### Linha do tempo da sessão

`GET /observability/sessions/{session_id}/timeline` devolve a conversa pronta para ler, um turno
por run, do mais antigo ao mais novo — é o que o console, o `kuro sessions show` e a tool MCP
`session_show` mostram. Parâmetros: `user_id` (só os runs dele), `limit` (turnos por página, padrão
100, máximo 200) e `cursor` (o `next_cursor` da página anterior). Escopo admin, como o resto de
`/observability`; 404 se a sessão não tem runs; 501 com `TRACE_STORE_BACKEND=langfuse`.

```json
{
  "session_id": "conv-98231", "user_id": "aluno-4412", "agent_types": ["r6"],
  "started_at": "2026-11-11T12:00:00Z", "ended_at": "2026-11-11T12:05:02Z", "duration_ms": 302000.0,
  "turns": 2, "error_count": 0, "input_tokens": 200, "output_tokens": 40, "total_tokens": 240,
  "cost_usd": 0.002, "next_cursor": null,
  "items": [
    {
      "run_id": "...", "at": "2026-11-11T12:05:00Z", "agent_type": "r6", "agent_version": 10,
      "status": "success", "status_message": null, "dry_run": false, "structured": true,
      "events": [{"role": "contact", "content": "quero parcelar", "at": "2026-11-11T12:05:00Z",
                  "kind": "text", "attachments": [], "speech": true}],
      "message": "quero parcelar", "raw_input": null,
      "context": [{"key": "divida", "title": "Contexto da dívida", "content": "1 parcela vencida",
                   "volatile": false, "hash": "<sha256>", "changed": true,
                   "previous_content": "SEM parcela vencida"}],
      "steps": [{"tool": "regente_r6_decidir", "args": {"acao": "transferir", "departamento": "Secretaria"},
                 "ok": true, "failure": null, "http_status": null, "error": null,
                 "result_preview": "HTTP 200: {\"ok\": true}", "side_effect": false, "latency_ms": 150.0}],
      "sources": [], "output": "resposta do agente",
      "usage": {"input_tokens": 100, "output_tokens": 20, "total_tokens": 120, "cost_usd": 0.001,
                "latency_ms": 2000.0}
    }
  ]
}
```

- **`changed`** compara o `hash` de cada bloco com o do bloco de mesma `key` no turno estruturado
  anterior da sessão (turnos não estruturados no meio são pulados, e a comparação atravessa as
  páginas). No primeiro turno estruturado nenhum bloco conta como mudado. Bloco que aparece
  depois disso é `changed: true` com `previous_content: null`; bloco que mudou traz o texto anterior
  em `previous_content`, para mostrar a diferença sem outra chamada. Bloco `volatile` nunca é
  `changed`. `context` é o contexto vigente do turno: num turno que não mandou `context`, vem o
  herdado, com `changed: false` em todos os blocos.
- **`steps`**: cada chamada de tool, na ordem. `ok: false` segue o critério de `tool_failures`
  (argumento inválido, auth, indisponível, configuração, exceção); um 404 é `ok: true` com
  `failure: "not_found"`. `side_effect` vem da classificação atual da tool (não classificada =
  `false`). `result_preview` é o começo do resultado; o inteiro está no trace do run.
- **Run não estruturado** (só `message` numa sessão sem contexto, ou anterior a esta entrada): `structured: false`, `events` e
  `context` vazios, `message: null` e o texto inteiro em `raw_input`. Nada é recortado.
- Os totais do envelope (`turns`, tokens, custo, `agent_types`, início e fim) são da sessão inteira,
  não só da página.
- **`contact_name` e `channel`** (no envelope, e também em cada item de `GET /observability/sessions`,
  que traz ainda `last_message`, a prévia da última fala) vêm do run mais recente da sessão, lidos de
  campos com nome conhecido, nesta ordem: uma `dependency` `contact_name`, `nome_contato`, `nome` ou
  `name`; um bloco de `context` com uma dessas `key` (a primeira linha não vazia); a linha que começa
  com `nome:` de um bloco `dados_contato`, `dados_aluno` ou `dados_cliente`. O canal sai da
  `metadata` ou de uma `dependency` `channel`/`canal`. Sem nenhum deles, `null`, e o console mostra o
  `user_id`. Para o nome aparecer, mande um bloco `contact_name` (ou o `dados_aluno` com a linha
  `Nome:`), ou a dependency, se o agente a declara em `dependency_fields`.

## 4. Erros e fallback

| Status | Significa | O que fazer |
|---|---|---|
| 200 | Decisão válida contra o schema, com `enum` respeitado | Revalidar os números e executar |
| 401 / 403 | Chave ausente ou de escopo errado | Erro de configuração: alertar, não repetir |
| 404 | `agent_type` não existe | Erro de configuração: alertar, não repetir |
| 409 | Agente procedural: outra mensagem da mesma sessão ainda está sendo processada. Ou: a mesma `Idempotency-Key` ainda em andamento | Esperar a resposta dela e reenviar |
| 502 / 504 num agente procedural | Pode ter vindo depois da ação já executada | Ler `GET /agents/{t}/procedures/{session_id}` antes do fallback |
| 422 | Requisição inválida: dependency faltando ou de tipo errado, texto grande demais, agente não é `analysis` | Bug de quem chama: não repetir, alertar |
| 429 com `Retry-After` | A chave passou de `RATE_LIMIT_PER_MINUTE` chamadas no último minuto (`/chat`, `/chat/stream` e `/analyze` somados). Corpo: `{"detail", "error": "rate_limited"}`. Desligado por padrão ([operação](operacao.md#limite-de-requisições)) | **Fallback agora**, repetir depois do `Retry-After`. Não é erro de configuração; se acontece sempre, peça um limite maior a quem opera o Kuro |
| 502 | Falha do provedor de modelo ou saída que não fecha com o schema | **Fallback.** Pode tentar no próximo ciclo |
| 503 com `Retry-After` | Sem vaga de execução (a fila de espera cheia, ou a espera nela esgotada), ou banco fora | **Fallback agora**, repetir depois do `Retry-After` |
| 503 com `error` | Configuração do Kuro: `model_provider_not_configured` (sem chave do provedor do modelo) ou `encryption_not_configured` (sem `CREDENTIALS_ENCRYPTION_KEY`). O `detail` diz o que falta | **Fallback** e alertar quem opera o Kuro: repetir não resolve |
| 504 | A execução passou do `timeout_seconds` do agente | **Fallback.** Veja o run no `kuro runs` |
| Rede ou timeout do cliente | O Kuro não respondeu | **Fallback** |

- **Repetir é seguro.** O `/analyze` não tem efeito colateral: repetir só gera outro run. Quem
  garante que a mesma mensagem não vire duas ações é o claim do seu sistema, como já acontece hoje.
- **No `/chat`, repetir pode repetir a ação.** Num agente conversacional com tool de efeito colateral
  (abrir chamado, fechar acordo), a repetição depois de um timeout roda o turno de novo: a tool é
  chamada outra vez e o turno aparece duas vezes no histórico. Para repetir com segurança, mande o
  header **`Idempotency-Key`** (ver abaixo).

### Repetir sem duplicar: `Idempotency-Key`

`/chat` e `/analyze` aceitam o header `Idempotency-Key: <uma chave por operação>` (um UUID serve;
até 255 caracteres). Gere a chave antes da primeira tentativa e repita com a mesma:

| Situação | Resposta |
|---|---|
| Primeira vez | Roda normalmente |
| Mesma chave e mesmo corpo, a primeira já respondeu | A **resposta guardada** (o mesmo `run_id`), com o header `Idempotent-Replayed: true`. Nada roda de novo |
| Mesma chave, a primeira ainda em andamento | **409**: espere alguns segundos e repita com a mesma chave |
| Mesma chave com outro corpo | **422**: bug de quem chama (cada operação leva a sua chave) |
| A primeira falhou (4xx, 502, 503, 504) | A chave é liberada: a repetição roda de verdade |

- A chave vale por endpoint e agente durante `IDEMPOTENCY_TTL_HOURS` (24 h); depois disso, roda de novo.
- **As tools recebem a mesma chave** em `dependencies.idempotency_key`, sem o agente declarar o
  campo. Se a primeira tentativa falhou depois de a tool ter chamado o seu sistema, a repetição roda e
  a tool chama de novo com a mesma chave: é por ela que o seu sistema reconhece o pedido repetido.
  Declare o parâmetro de header na tool, como na etapa `action` abaixo, com `required: false` se nem
  todo cliente manda o header. É uma chave por requisição: duas chamadas da mesma tool no mesmo turno
  recebem a mesma.
- O valor do header vence um `idempotency_key` mandado em `dependencies`, e fica no `metadata` do run
  (`kuro runs list --meta idempotency_key=...`).
- O `/chat/stream` recusa o header com 422: a resposta sai aos pedaços e não há o que guardar. Para
  uma chamada que precisa ser repetida, use o `/chat`.
- **O timeout do cliente deve cobrir a fila e o agente**: `QUEUE_MAX_WAIT_SECONDS + timeout_seconds
  + 5`. Com os padrões e um agente de 30 s, isso dá 65 s. Acima de `MAX_CONCURRENT_RUNS` (16
  execuções simultâneas), a chamada espera uma vaga por até `QUEUE_MAX_WAIT_SECONDS` (30 s) antes de
  o run começar, e o `timeout_seconds` só conta depois disso. Com o timeout certo, o 503 ou o 504
  do Kuro chega antes, e o run fica registrado com o motivo. Um run com status `interrupted` quer
  dizer que quem chamou desistiu antes do fim. Credencial faltando não aparece assim: ela responde
  503 antes de o run começar.
- **Prefere falhar rápido a esperar?** Um daemon que já repete no próximo ciclo, como o do Regente,
  pode pedir ao operador do Kuro `QUEUE_MAX_WAIT_SECONDS=0`. Sem fila, quem passa do limite recebe
  503 na hora, e `timeout_seconds + 5` volta a bastar.
- `GET /health` mostra `model_credentials`: `enabled`, ou o motivo de não dar para cadastrar chaves
  de modelo. `kuro health` mostra o mesmo. `trace_writes` traz os contadores da gravação de trace
  ([operação](operacao.md#gravação-de-trace)).
- **Fallback** é o que o seu sistema já faz sem IA: transferir para humano, não responder, ou
  deixar para o próximo ciclo. Para o R6 a regra é firme: sem decisão válida, nada de efeito
  financeiro.

### Agente procedural: o estado da conversa

Um agente `kind="procedural"` é chamado pelo `/chat`, como um conversacional, e a resposta traz
também `state` — a etapa em que a conversa está, o que já foi coletado e o que falta. No
`/chat/stream`, o mesmo objeto chega no evento `state`, antes do `done`.

```json
{"content": "Para entender o problema, me diga a categoria.",
 "state": {"stage": "problema", "stage_index": 1, "stages_total": 4,
           "collected": {"cpf": "12345678901", "nome": "Ana"},
           "missing": [{"name": "categoria", "label": "Categoria", "type": "string", "enum": ["internet", "tv"]}],
           "invalid": {}, "done": false, "result": null}}
```

- **Acabou quando `state.done` é verdadeiro.** O resultado vem em `state.result`: os dados
  coletados (`collected`) e o que cada etapa `action` devolveu (`actions`).
- **409: outra mensagem da mesma sessão está em andamento.** Espere a resposta dela e reenvie. É
  essa trava que impede uma ação de rodar duas vezes. O debounce por conversa do seu sistema evita
  quase todos os casos.
- **A tool de uma etapa `action`** recebe os dados coletados como argumentos e em `dependencies`,
  mais `dependencies.idempotency_key`. A chave é a mesma enquanto os dados não mudam: se a ação
  passou do tempo e a pessoa confirmou de novo, a nova tentativa chega com a mesma chave, e o seu
  sistema reconhece que é o mesmo pedido. Corrigir um dado gera outra chave. Para mandá-la no
  header que o seu sistema espera, declare na tool um parâmetro de header com o nome do header:
  `{"name": "Idempotency-Key", "location": "header", "source": "dependency", "dependency": "idempotency_key"}`.
  `dry_run` chega a ela como em qualquer tool.
- `GET /agents/{t}/procedures/{session_id}` devolve o `state` de uma conversa e aceita a chave
  `runtime`. O funil, `GET /agents/{t}/procedures` (conversas paradas em cada etapa, sem os testes
  em `dry_run`), exige `admin`.
- **Um 502 ou 504 pode chegar depois de a ação ter rodado**: ela é gravada antes da resposta. Antes
  de cair no fallback, leia o estado da sessão; se a etapa `action` está `done`, o efeito aconteceu.

## 5. O agente como código

O repositório do sistema integrado guarda um JSON por agente. O formato é o mesmo do
`POST /agents`:

```json
{
  "agent_type": "r8",
  "name": "R8 — vendas",
  "kind": "analysis",
  "instructions": ["Você é o agente de vendas da FASPEC...", "Nunca cite preço fora do catálogo."],
  "model_provider": "google",
  "model_id": "gemini-2.5-flash",
  "model_params": {"temperature": 0.3, "thinking_budget": 0},
  "timeout_seconds": 30,
  "response_schema": [
    {"name": "acao", "type": "string", "required": true, "enum": ["responder", "resolver", "transferir", "nada"]},
    {"name": "etapa", "type": "string", "enum": ["qualificacao", "negociacao", "fechamento"]},
    {"name": "resposta", "type": "string", "required": true},
    {"name": "enviar_ficha", "type": "boolean", "required": true},
    {"name": "lead", "type": "object", "fields": [
      {"name": "oferta_id", "type": "integer"},
      {"name": "valor_proposto", "type": "number"},
      {"name": "parcelas", "type": "integer"}
    ]}
  ]
}
```

- **`enum`** restringe a saída: o provedor recebe os valores permitidos, e uma resposta fora
  deles vira 502, em vez de uma `acao` inventada. Vale para `string`, `integer` e `number`, dentro
  de `items` também.
- **`model_params`** aceita `temperature`, `top_p`, `max_tokens`, `reasoning` (`off`, `low`,
  `medium`, `high`; google e openai), `thinking_budget` (ajuste fino do Gemini 2.5) e
  `prompt_cache`. Sem ele, vale o padrão do provedor. Para ter paridade com o agente legado,
  repita a temperatura dele.
- **`prompt_cache`** (`5m` ou `1h`, só anthropic) guarda as instructions e as tools no cache do
  Claude, e as chamadas seguintes pagam uma fração desse trecho. Gemini e OpenAI fazem esse cache
  sozinhos quando o começo do prompt se repete. Em todos, os tokens lidos do cache aparecem na span
  do modelo (`kuro runs show <run_id>`, `metadata.cache_read_tokens`). O que cresce ao longo de uma
  conversa é o **histórico**, e isso o cache não resolve: limite com `num_history_runs` ou ligue
  `session_summary`.
- **`model_id`**: `kuro providers models google` marca os modelos `preview` e `alias` (`-latest`).
  Os dois podem mudar sem aviso; em produção, fixe um modelo estável. A marcação é deduzida do
  nome, porque nenhum provedor a informa na listagem.
- **`timeout_seconds`** vai de 1 a 600. Sem ele, vale o `RUN_TIMEOUT_SECONDS` do serviço (90 s).

Qualquer mudança nesses campos gera uma versão nova da configuração (`kuro agents revisions r8`).

## 6. Tools que chamam o seu sistema

### Rede Docker

Quando o Kuro e o seu sistema rodam em Docker na mesma máquina, as tools alcançam o seu sistema pelo
nome do container. Não use `docker network connect`: a ligação some no próximo `docker compose up`.
Use o override que o compose lê sozinho:

```bash
cp docker-compose.override.example.yml docker-compose.override.yml
# ajuste o nome da rede (docker network ls) e o host
docker compose up -d
```

O exemplo faz duas coisas, e as duas são necessárias:

1. põe o `agent-service` na rede do seu sistema (`networks`, com `external: true`);
2. libera o host em `TOOL_EGRESS_ALLOWLIST`. Dentro da rede Docker o container responde num IP
   privado, e as tools só alcançam endereços públicos por padrão. Sem a liberação, a chamada volta
   como "Chamada recusada".

O sentido inverso já funciona com a mesma rede: o seu sistema chama o Kuro em
`http://agent-service:8000`.

### Modo teste (`dry_run`)

Mande `"dry_run": true` no `/chat` ou no `/analyze` quando a execução for um teste. O Kuro não
decide o que simular. Ele avisa as tools, e a API de cada uma decide:

- toda chamada HTTP de tool (`kind="api"` e `kind="python"`) leva o header `X-Kuro-Dry-Run: true`;
- um parâmetro `{"source": "dependency", "dependency": "dry_run"}` recebe `true` ou `false`. O agente
  não precisa declarar esse campo em `dependency_fields`, e um `dry_run` enviado nas `dependencies`
  não tem efeito: vale o flag da requisição;
- o run fica com `metadata.dry_run = "true"` (`kuro runs list --meta dry_run=true`).

O Playground do console manda `dry_run` ligado por padrão. Na CLI, use `--dry-run` em `kuro chat`,
`kuro analyze`, `kuro eval` e `kuro tools invoke`. Tool com efeito colateral (cobrança, acordo,
mensagem) deve tratar o header e, nesse caso, só registrar a intenção.

### Provisionar tools e agentes

Não faça "GET para ver se existe, POST se der 404". Use o `apply`, que cria ou atualiza:

```bash
kuro --json tools apply -f tools/consulta_lead.json
kuro --json agents apply -f agentes/
```

Se fizer pela API, trate os status separadamente: **401** é chave ausente, **403** é chave inválida
ou sem escopo admin, e só **404** quer dizer que o item não existe. Um **401 com a chave configurada**
quer dizer que ela não chegou ao serviço: a variável está vazia no ambiente do script, o header tem
outro nome ou formato (vale `Authorization: Bearer <chave>`, com o prefixo `Bearer `, ou
`X-API-Key: <chave>`), ou um proxy no caminho remove o `Authorization`. Trocar a chave não resolve esse caso; chave errada ou vencida dá 403. Tratar "qualquer coisa que não
seja 200" como "não existe" esconde erro de autenticação e tenta criar o que já existe.

## 7. Mudar um agente sem risco: draft → eval → promote

```bash
export KURO_API_URL=https://kuro.exemplo KURO_API_KEY=<ADMIN_API_KEY>

kuro agents promote r8 --to r8-draft --yes            # o draft começa igual à produção
kuro agents apply -f agentes/r8-draft.json --dry-run  # valida no servidor, não grava
kuro agents apply -f agentes/r8-draft.json            # aplica no draft
kuro eval r8-draft -f casos/r8.jsonl -r regras/r8.json --compare r8   # sai com 1 se piorou
kuro agents promote r8-draft --to r8 --yes            # só se o eval passou
```

Numa CI, o `--dry-run` roda no PR e o resto no merge, **com o promote condicionado ao código de
saída do eval**. `kuro agents apply -f agentes/` aplica o diretório inteiro e só envia os campos
que mudaram, então aplicar de novo não gera versão. `kuro agents export -o agentes/` traz o que já
existe no servidor para o repositório.

Casos (`casos/r8.jsonl`, um por linha):

```json
{"id": "desconto-acima", "input": {"lead": {...}, "ultima_mensagem": "faz por 500?"}, "expected": {"acao": "transferir"}}
```

Regras de política (`regras/r8.json`), para o que nenhuma saída pode fazer:

```json
[
  {"name": "ficha só em fechamento", "when": {"field": "enviar_ficha", "op": "eq", "value": true},
   "field": "etapa", "op": "eq", "value": "fechamento"},
  {"name": "teto da alçada", "field": "lead.valor_proposto", "op": "lte", "value": {"$dep": "valor_maximo"}}
]
```

A comparação é determinística, campo a campo. Os operadores são `eq`, `ne`, `in`, `not_in`, `lt`,
`lte`, `gt`, `gte`, `exists` e `not_exists`. `{"$dep": "x"}` lê o valor das `dependencies` do caso.

## 8. Modo shadow

O agente legado continua respondendo ao usuário. O Kuro decide em silêncio, sobre a mesma
entrada:

```
mensagem → claim → monta o contexto → legado decide (e executa, como hoje)
                                    ↘ Kuro /analyze (metadata: conversation_id) → run_id
                                    → POST /observability/references {run_id, reference: <decisão do legado>}
```

```http
POST /observability/references
Authorization: Bearer <RUNTIME_API_KEY>

{"run_id": "5b1e…", "reference": {"acao": "transferir", "departamento": "Financeiro"}, "source": "legacy"}
```

- A referência tem o mesmo formato do `result`. Só os campos presentes nela entram na comparação.
- Se a referência chegar logo depois do `/analyze` e der 404, repita após 1 s: a gravação do run
  sai do caminho da resposta.
- Uma falha no shadow nunca pode afetar o fluxo legado: chame o Kuro com timeout curto e ignore
  os erros.

Com os dados acumulados:

```bash
kuro runs agreement -a r8                   # concordância campo a campo e por versão da configuração
kuro runs agreement -a r8 --version 7 --fields acao,etapa
kuro runs export -a r8 -o casos/r8.jsonl    # vira o dataset do kuro eval
```

Promova do shadow para produção quando a concordância nos campos de decisão (`acao`,
`departamento`, `oferta_id`...) atingir a meta que vocês definirem. As discordâncias vêm listadas,
e cada uma aponta para um `run_id`.

## 9. Esboço de cliente em PHP

```php
final class KuroClient
{
    public function __construct(private string $url, private string $key, private int $timeout = 65) {}

    /** @return array{result: array, run_id: string, agent_version: int, config_hash: string}|null  null = fallback */
    public function analyze(string $agent, string $document, array $deps = [], array $meta = [], ?string $session = null): ?array
    {
        $body = ['agent_type' => $agent, 'document' => $document, 'dependencies' => $deps ?: null,
                 'metadata' => $meta ?: null, 'session_id' => $session];
        [$status, $json] = $this->post('/analyze', $body);
        if ($status === 200) {
            return $json;
        }
        if (in_array($status, [401, 403, 404, 422], true)) {
            error_log("Kuro $agent: configuração/requisição inválida ($status): " . json_encode($json));
        }
        return null; // 502/503/504/rede: fallback
    }

    public function reference(string $runId, array $decision): void
    {
        $this->post('/observability/references', ['run_id' => $runId, 'reference' => $decision, 'source' => 'legacy']);
    }

    private function post(string $path, array $body): array
    {
        $ch = curl_init($this->url . $path);
        curl_setopt_array($ch, [
            CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $this->timeout,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Authorization: Bearer ' . $this->key],
            CURLOPT_POSTFIELDS => json_encode($body, JSON_UNESCAPED_UNICODE),
        ]);
        $raw = curl_exec($ch);
        $status = $raw === false ? 0 : curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        return [$status, $raw === false ? null : json_decode($raw, true)];
    }
}
```

## 10. Checklist antes de ligar em produção

- [ ] Profile `tls` ativo e `ADMIN_API_KEY`/`RUNTIME_API_KEY` definidas; o sistema integrado usa só
      a runtime.
- [ ] O circuit breaker olha o `/ready`, e o fallback está testado para 502, 503, 504 e rede.
- [ ] O timeout do cliente cobre a fila e o agente (`QUEUE_MAX_WAIT_SECONDS + timeout_seconds + 5`), ou o
  Kuro roda com `QUEUE_MAX_WAIT_SECONDS=0`.
- [ ] `run_id`, `agent_version` e `config_hash` ficam gravados junto com cada decisão.
- [ ] Todo número da decisão é revalidado na fonte antes de qualquer efeito.
- [ ] O agente tem `enum` nos campos de decisão e `model_params` com a temperatura do legado.
- [ ] O dataset e as regras do `kuro eval` estão no repositório, e o promote depende do eval.
- [ ] O shadow rodou até a concordância atingir a meta (`kuro runs agreement`).
- [ ] `MAX_CONCURRENT_RUNS` está dimensionado para o pico de conversas simultâneas.
- [ ] `kuro health` mostra o cadastro de chaves de modelo ligado e o provedor do agente com credencial.
- [ ] O modelo do agente é estável (nem `preview` nem `alias` em `kuro providers models`).
- [ ] Tools com efeito colateral tratam `X-Kuro-Dry-Run`, e os testes usam `dry_run`.
- [ ] Se as tools chamam o seu sistema pela rede Docker, a rede está no
      `docker-compose.override.yml` e o host em `TOOL_EGRESS_ALLOWLIST`.
