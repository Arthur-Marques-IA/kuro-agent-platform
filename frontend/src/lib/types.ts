/*
 * Os tipos daqui foram escritos à mão; os que já vêm do OpenAPI do serviço
 * (`api-types.gen.ts`, `npm run gen:types`) são re-exportados de lá com o mesmo
 * nome. Migrar um tipo: troque a interface por `Schemas["<NomeNoOpenAPI>"]` e
 * rode `npm run build` — ver docs/desenvolvimento.md.
 */
import type { components } from "./api-types.gen";

type Schemas = components["schemas"];

/** Anexo de `/chat` e `/analyze`: imagem, áudio, vídeo ou arquivo. */
export interface Attachment {
  content_base64?: string;
  url?: string;
  mime_type?: string | null;
  filename?: string | null;
}

export interface ChatRequest {
  agent_type: string;
  user_id: string;
  session_id: string;
  message: string;
  dependencies?: Record<string, unknown>;
  attachments?: Attachment[];
  /** Execução de teste: as tools recebem `X-Kuro-Dry-Run: true`. */
  dry_run?: boolean;
}

export interface AnalyzeRequest {
  agent_type: string;
  document: string;
  dependencies?: Record<string, unknown>;
  attachments?: Attachment[];
}

export interface AnalyzeResponse {
  agent_type: string;
  /** Validado contra o `response_schema` do agente. */
  result: Record<string, unknown>;
  run_id: string;
  trace_id?: string | null;
}

/** Uma regra da nota de comportamento (`GET /agents/{tipo}/feedback`). Gerado do OpenAPI. */
export type FeedbackRule = Schemas["FeedbackRule"];

/**
 * `GET /agents/{tipo}/feedback`. `content` é o markdown derivado das regras (o que entra
 * nas instructions); `diff` só vem na resposta do POST (o que o merge mudou). Gerado do OpenAPI.
 */
export type FeedbackNote = Schemas["FeedbackOut"];

/** `GET /agents/{tipo}/feedback/versions`. Gerado do OpenAPI. */
export type FeedbackVersion = Schemas["FeedbackVersionOut"];

/** `GET /agents/{tipo}/integration` — o contrato que quem integra precisa. */
export interface DependencyContract {
  name: string;
  type: string;
  required: boolean;
  label: string;
  description: string;
  example: unknown;
  /** Tools do agente que consomem este campo — elas falham sem ele. */
  required_by_tools: string[];
}

/** Um campo do corpo do `/chat` ou do `/analyze`, como o contrato descreve. */
export interface RequestFieldContract {
  name: string;
  type: string;
  required: boolean;
  description: string;
}

export interface StreamEventContract {
  event: string;
  /** A forma do `data` (JSON) desse evento. */
  data: string;
}

export interface ErrorContract {
  status: string;
  meaning: string;
  action: string;
}

export interface IntegrationContract {
  agent_type: string;
  name: string;
  kind: AgentKind;
  prompt_version: number;
  agent_version?: number | null;
  /** O endereço dos exemplos: o pedido, ou o público que o agent-service conhece. */
  base_url: string;
  /** `explicit` | `domain` | `ip` | `local` (o serviço só escuta no host). */
  base_url_source: string;
  /** OpenAPI só das rotas da chave `runtime` — abre com ela, diferente do `/docs`. */
  openapi_url: string;
  /** `/chat` num conversacional, `/analyze` num analista. */
  endpoint: string;
  chat_url: string;
  stream_url: string | null;
  response_schema: SchemaField[];
  /** Só em `kind: "procedural"`. */
  stages?: ProcedureStage[];
  /** Só em `kind: "procedural"`: onde ler o estado de uma conversa (`{session_id}` a trocar). */
  state_url?: string | null;
  dependencies: DependencyContract[];
  request_fields: RequestFieldContract[];
  request_example: Record<string, unknown>;
  response_example: Record<string, unknown>;
  /** Eventos do stream, na ordem em que podem chegar. Vazio em analista. */
  stream_events: StreamEventContract[];
  errors: ErrorContract[];
  curl: string;
  warnings: string[];
}

export interface ChatResponse {
  agent_type: string;
  session_id: string;
  content: string;
  run_id: string;
  trace_id?: string | null;
  /** Só em agente procedural. */
  state?: ProcedureState | null;
}

export interface ChatMessage {
  id: string;
  /** `human_agent`: evento de atendente humano simulado no Playground (vai em `events` junto da fala seguinte). */
  role: "user" | "assistant" | "human_agent";
  content: string;
  usage?: UsageMetrics;
  createdAt?: number;
  /** Resposta ainda em streaming. */
  pending?: boolean;
  /** Streaming interrompido pelo usuário. */
  stopped?: boolean;
  /** Mensagem de erro, quando a execução falhou. */
  error?: string;
  /** `run_id` da execução — chave do trace no Langfuse e do feedback. */
  runId?: string;
  /** Anexos da mensagem do usuário — só nome e tipo, para mostrar o chip. */
  attachments?: AttachmentInfo[];
  /** Documentos da base que as buscas do run devolveram (evento `sources` do stream). */
  sources?: ChatSource[];
}

/** Uma fonte citada na resposta: um documento ou página da base, com os trechos usados. */
export interface ChatSource {
  title?: string | null;
  document?: string | null;
  source_url?: string | null;
  content_id?: string | null;
  collection?: string | null;
  score?: number | null;
  chunk_ids: string[];
}

/** O que se mostra de um anexo: nunca o conteúdo. */
export interface AttachmentInfo {
  filename?: string | null;
  mime_type?: string | null;
  kind?: "image" | "audio" | "video" | "file" | string | null;
  size_bytes?: number | null;
  url?: string | null;
}

/** Um trecho recuperado da base — na busca da collection e em `metadata.references` da span de busca. */
/** O que o `score` de um trecho mede: similaridade do vetor, vetor + full-text (híbrido) ou o reranker. */
export type ScoreKind = "similarity" | "hybrid" | "rerank";

export interface RetrievedChunk {
  content: string;
  rank?: number | null;
  /** 0–1; o que mede depende do `score_kind` da busca. */
  score?: number | null;
  score_kind?: ScoreKind | null;
  document?: string | null;
  content_id?: string | null;
  chunk_id?: string | null;
  chunk?: number | null;
  page?: number | null;
  section?: string | null;
  source_url?: string | null;
  page_title?: string | null;
  /** Revisão do documento que o trecho é. */
  document_revision?: number | null;
}

/** Marcação do operador num trecho consultado (`/observability/chunk-feedback`). */
export type ChunkLabel = "relevant" | "irrelevant" | "wrong";

export interface ChunkFeedback {
  id: string;
  run_id: string;
  span_id: string;
  query: string;
  collection?: string | null;
  content_id?: string | null;
  chunk_id: string;
  document?: string | null;
  label: ChunkLabel;
  comment?: string | null;
  created_by?: string | null;
  created_at: string;
  /** Revisão do documento em que o trecho foi visto. */
  document_revision?: number | null;
  status: ChunkFeedbackStatus;
  resolved_in_revision?: number | null;
  resolved_by?: string | null;
  resolved_at?: string | null;
  resolution_note?: string | null;
  current_revision?: number | null;
  /** Aberta, mas vista numa revisão que já foi substituída. */
  stale: boolean;
}

export type ChunkFeedbackStatus = "open" | "resolved" | "dismissed";

/** Documento com mais marcações (padrão: errado/desatualizado, abertas). */
export interface FlaggedDocument {
  content_id?: string | null;
  document?: string | null;
  collection?: string | null;
  count: number;
  last_at: string;
  run_ids: string[];
  comments: string[];
  feedback_ids: string[];
  current_revision?: number | null;
  stale: boolean;
}

/** Uma revisão de documento (`/collections/{nome}/documents/{id}/revisions`). */
export interface DocumentRevision {
  content_id: string;
  revision: number;
  filename?: string | null;
  note?: string | null;
  created_by?: string | null;
  created_at?: string | null;
  text?: string | null;
  /** `chunks`: o texto foi remontado dos trechos indexados (o extraído de um arquivo, não o arquivo). */
  text_source?: "stored" | "chunks" | null;
}

export interface ReplaceDocumentResult {
  content_id: string;
  revision: number;
  changed: boolean;
  resolved: number;
}

/** Uma pergunta marcada, buscada de novo depois da correção. */
export interface RetestCase {
  query: string;
  feedback_ids: string[];
  status: ChunkFeedbackStatus;
  found: boolean;
  hits: { rank: number; score?: number | null; chunk_id?: string | null; document_revision?: number | null }[];
}

export interface SearchResult extends RetrievedChunk {
  metadata: Record<string, unknown> | null;
}

export type SourceMode = "crawl" | "sitemap" | "page";
export type SourceRefresh = "never" | "daily" | "weekly" | "monthly";
export type SourceStatus = "pending" | "running" | "ready" | "partial" | "failed";

/** Um site que alimenta a coleção (`/collections/{nome}/sources`). */
export interface KnowledgeSource {
  id: string;
  collection: string;
  url: string;
  label?: string | null;
  mode: SourceMode;
  options: {
    max_pages?: number;
    max_depth?: number;
    include?: string[];
    exclude?: string[];
    format?: boolean;
    /** Indexar também os PDF/DOCX/PPTX/XLSX linkados no escopo (sem formatador). */
    include_files?: boolean;
    formatter_provider?: string | null;
    formatter_model_id?: string | null;
  };
  refresh: SourceRefresh;
  status: SourceStatus;
  status_message?: string | null;
  progress?: {
    discovered?: number;
    done?: number;
    indexed?: number;
    unchanged?: number;
    removed?: number;
    failed?: number;
    skipped?: number;
    format_input_tokens?: number;
    format_output_tokens?: number;
    format_fallbacks?: number;
    /** Custo do formatador nesta sincronização (também em `knowledge_sync_costs`, somado aos Logs). */
    format_cost_usd?: number | null;
  } | null;
  pages_indexed: number;
  pages_failed: number;
  last_synced_at?: string | null;
  next_sync_at?: string | null;
  updated_at?: string | null;
}

export interface KnowledgeSourcePage {
  url: string;
  title?: string | null;
  status: "indexed" | "failed" | "skipped" | string;
  error?: string | null;
  formatted?: "agent" | "fallback" | "none" | null;
  /** `file`: arquivo linkado (PDF, DOCX...), lido sem o formatador. */
  kind?: "page" | "file";
  chunks: number;
  content_id?: string | null;
  fetched_at?: string | null;
}

export interface KnowledgeSourceDetail extends KnowledgeSource {
  pages: KnowledgeSourcePage[];
}

/** O que a span `search_knowledge_base` registra da busca que o agente fez. */
export interface RetrievalReferences {
  query: string;
  collection: string;
  /** Versão da configuração de busca que respondeu (ausente em runs antigos). */
  version?: number | null;
  config_hash?: string | null;
  search_mode?: SearchMode | null;
  score_kind?: ScoreKind | null;
  results: RetrievedChunk[];
}

export type ContentStatus = "processing" | "completed" | "partial" | "failed";

export interface ContentStatusResponse {
  status: ContentStatus;
  status_message?: string | null;
}

export interface UploadedContent {
  id: string;
  name: string;
}

/** Item de `GET /knowledge/content` (AgentOS). */
export interface KnowledgeContent {
  id: string;
  name?: string | null;
  description?: string | null;
  type?: string | null;
  size?: string | null;
  metadata?: Record<string, unknown> | null;
  status?: ContentStatus | null;
  status_message?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total_pages: number;
  total_count: number;
}

export interface Paginated<T> {
  data: T[];
  meta: PaginationMeta;
}

/** Item de `GET /sessions` (AgentOS) — uma conversa. */
export interface SessionSummary {
  session_id: string;
  session_name?: string | null;
  agent_id?: string | null;
  user_id?: string | null;
  total_tokens?: number | null;
  created_at: string;
  updated_at?: string | null;
}

/** Item de `GET /sessions/{id}/runs` (AgentOS) — uma troca pergunta/resposta. */
export interface SessionRun {
  run_id: string;
  parent_run_id?: string | null;
  agent_id?: string | null;
  status?: string | null;
  run_input?: unknown;
  content?: unknown;
  metrics?: UsageMetrics | null;
  created_at?: number | string | null;
  /** Mídia enviada com a mensagem (o Agno guarda com o conteúdo em base64). */
  input_media?: {
    images?: { filename?: string | null; mime_type?: string | null }[];
    audios?: { filename?: string | null; mime_type?: string | null }[];
    videos?: { filename?: string | null; mime_type?: string | null }[];
    files?: { filename?: string | null; mime_type?: string | null }[];
  } | null;
}

/** `none` = sem memória de longo prazo; `auto` = extraída em paralelo; `agentic` = o
 * modelo decide quando gravar (`common` é o nome antigo dele); `mem0` = Mem0. */
export type MemoryBackend = "none" | "auto" | "agentic" | "common" | "mem0";

export type DependencyFieldType = "string" | "integer" | "number" | "boolean";

/** Um campo de `dependencies` que o agente espera no `/chat` (ex.: `cpf`, obrigatório). */
export interface DependencyField {
  name: string;
  type: DependencyFieldType;
  label: string;
  description: string;
  required: boolean;
  default: unknown;
  /** Valores permitidos (não vale para boolean). */
  enum?: (string | number)[] | null;
}

export interface DependencyFieldInput {
  name: string;
  type?: DependencyFieldType;
  label?: string | null;
  description?: string | null;
  required?: boolean;
  default?: unknown;
}

export type AgentKind = "conversational" | "analysis" | "procedural";

/** Tipo de etapa de um agente procedural (`agents/procedural.py`). */
export type ProcedureStageType = "collect" | "confirm" | "action";

/** Campo coletado numa etapa `collect`: o de `dependency_fields`, mais `pattern` (regex) em string. */
export interface ProcedureField extends DependencyField {
  pattern?: string | null;
}

/** Etapa de um agente `kind: "procedural"`. */
export interface ProcedureStage {
  id: string;
  type: ProcedureStageType;
  /** O que a etapa quer obter — vai para o modelo e, numa `confirm`, abre a mensagem. */
  goal: string;
  /** Só em `collect`. */
  fields?: ProcedureField[];
  /** Só em `action`: a tool que o servidor chama com os dados coletados. */
  tool?: string;
  /** Só em `action` com tool builtin: a função da toolkit. */
  function?: string;
}

/** O `state` do `/chat` num agente procedural — e o `GET /agents/{t}/procedures/{sessão}`. */
export interface ProcedureState {
  stage: string | null;
  stage_type: ProcedureStageType | null;
  stage_index: number;
  stages_total: number;
  stages: { id: string; type: ProcedureStageType; goal: string; status: "done" | "current" | "pending" }[];
  collected: Record<string, unknown>;
  missing: { name: string; label: string; type: string; description: string; enum?: unknown[] }[];
  invalid: Record<string, string>;
  actions: Record<string, { status: "running" | "done" | "failed"; attempts?: number; result?: unknown; error?: string | null }>;
  done: boolean;
  result: { collected: Record<string, unknown>; actions: Record<string, unknown> } | null;
  dry_run?: boolean;
}

/** `GET /agents/{t}/procedures`: em que etapa as conversas estão paradas. */
export interface ProcedureFunnel {
  agent_type: string;
  stages: { id: string; type: ProcedureStageType; goal: string; sessions: number }[];
  done: number;
  orphaned: number;
  total: number;
}

/** Vocabulário de campo composto — o mesmo do backend (`field_schema.py`). */
export type FieldType = "string" | "integer" | "number" | "boolean" | "object" | "array";
export type ItemType = "string" | "integer" | "number" | "boolean" | "object";

/**
 * Campo de `response_schema` (agente `kind: "analysis"`) ou parâmetro composto
 * de tool. `object` exige `fields`, `array` exige `items` — sem isso o provedor
 * recusa o schema, então o backend responde 422 no cadastro.
 */
export interface SchemaField {
  name: string;
  type: FieldType;
  label?: string | null;
  description?: string | null;
  required?: boolean;
  default?: unknown;
  /** Valores permitidos: o modelo só pode devolver um deles (folhas, menos boolean). */
  enum?: (string | number)[] | null;
  fields?: SchemaField[] | null;
  items?: SchemaItem | null;
}

export interface SchemaItem {
  type: ItemType;
  fields?: SchemaField[] | null;
  enum?: (string | number)[] | null;
}

/** Parâmetros de geração (`models/params.py`); ausente = padrão do provedor. */
export interface ModelParams {
  temperature?: number;
  top_p?: number;
  max_tokens?: number;
  /** Ajuste fino do Gemini (orçamento em tokens); quando existe, vale no lugar de `reasoning`. */
  thinking_budget?: number;
  /** Nível de raciocínio, traduzido para cada modelo; ausente = padrão do modelo. */
  reasoning?: "off" | "low" | "medium" | "high";
  /** Cache do prefixo no Claude (só anthropic); ausente = desligado. */
  prompt_cache?: "5m" | "1h";
}

export interface AgentDefinition {
  agent_type: string;
  name: string;
  kind: AgentKind;
  /** Só em `kind: "analysis"`: a forma do objeto que o `/analyze` devolve. */
  response_schema: SchemaField[];
  /** Só em `kind: "procedural"`: as etapas do fluxo. */
  stages?: ProcedureStage[];
  instructions: string[];
  tools: string[];
  model_provider: string | null;
  model_id: string | null;
  /** Credencial específica (`ModelCredential.id`) que este agente usa; `null` = a padrão do provedor. */
  model_credential_id: string | null;
  /** Collection de documentos que o agente pode consultar; `null` = sem base de conhecimento. */
  knowledge_collection: string | null;
  dependency_fields: DependencyField[];
  memory_backend: MemoryBackend;
  num_history_runs: number;
  /** Chamadas de tool antigas que voltam no histórico (as mais recentes); `null` = todas. */
  history_tool_calls?: number | null;
  model_params?: ModelParams | null;
  /** Tempo limite de uma execução; `null` = padrão do serviço (RUN_TIMEOUT_SECONDS). */
  timeout_seconds?: number | null;
  /** Resume o que sai da janela de histórico, em vez de perdê-lo. */
  session_summary?: boolean;
  /** Resposta sem markdown (WhatsApp). */
  plain_text?: boolean;
  /** Checagens determinísticas avaliadas em toda execução real. */
  checks?: AgentCheck[];
  is_seed: boolean;
  /** Versão das instructions: só muda quando o texto do prompt muda. */
  prompt_version: number;
  /** Revisão da configuração inteira (a dos runs); `null` enquanto a atual não rodou. */
  agent_version?: number | null;
  created_at: string;
  updated_at: string;
}

export interface AgentDefinitionInput {
  agent_type: string;
  name: string;
  /** `num_history_runs` e `memory_backend` dão 422 em `kind: "analysis"`: um
   * agente one-shot não tem histórico nem memória. */
  kind?: AgentKind;
  response_schema?: SchemaField[];
  stages?: ProcedureStage[];
  instructions: string[];
  tools?: string[];
  model_provider?: string | null;
  model_id?: string | null;
  model_credential_id?: string | null;
  knowledge_collection?: string | null;
  dependency_fields?: DependencyFieldInput[];
  memory_backend?: MemoryBackend;
  num_history_runs?: number;
  history_tool_calls?: number | null;
  model_params?: ModelParams | null;
  timeout_seconds?: number | null;
  session_summary?: boolean;
  plain_text?: boolean;
  checks?: AgentCheck[];
}

/** `GET /agents/{tipo}/versions` — as versões do prompt. Gerado do OpenAPI. */
export type PromptVersion = Schemas["PromptVersionOut"];

/** Versão da configuração inteira (`GET /agents/{t}/revisions`) — o `agent_version` de cada run. */
export interface AgentRevision {
  version: number;
  config_hash: string;
  /** Campos em que esta revisão difere da anterior (vazio na primeira). */
  changed?: string[];
  config: {
    instructions?: string[];
    model_provider?: string;
    model_id?: string;
    model_params?: ModelParams;
    timeout_seconds?: number;
    history_tool_calls?: number;
    tools?: { tool_name: string; kind?: string; config_hash?: string; missing?: boolean }[];
    feedback_rules?: string[];
    response_schema?: SchemaField[];
    knowledge_collection?: string | null;
    checks?: AgentCheck[];
    [key: string]: unknown;
  };
  created_at: string;
  current: boolean;
}

export interface PromoteResult {
  agent: AgentDefinition;
  source: string;
  source_version: number;
  previous_version: number | null;
  agent_version: number;
  unchanged: boolean;
}

/** `GET /agents/{t}/promote/preview?to=` — o que a promoção mudaria, sem gravar. */
export interface PromotePreview {
  direction: string;
  source: { agent_type: string; prompt_version: number; updated_at: string };
  target: { agent_type: string; exists: boolean; prompt_version: number | null; updated_at: string | null };
  changed: string[];
  prompt_diff: string | null;
  feedback_rules: { removed: string[]; added: string[] };
  warnings: string[];
  /** Vai em `expect` no promote: grava só se nada mudou desde esta prévia. */
  state_hash: string;
}

// -- Collections (bases de conhecimento) --------------------------------

/** `GET /collections/embedders` — quem pode gerar os vetores de uma collection. */
export interface EmbedderOption {
  provider: string;
  label: string;
  default_model_id: string;
  default_dimensions: number | null;
  requires_api_key: boolean;
  description: string;
  /** A credencial existe agora — sem isso, criar a collection dá 422. */
  configured: boolean;
}

export type SearchMode = "vector" | "hybrid";

/** Configuração de busca de uma collection, com os padrões resolvidos. */
export interface CollectionSearchConfig {
  search_mode: SearchMode;
  /** Dicionário do full-text do Postgres; muda depois, sem reindexar. */
  language: string;
  /** `language` nulo no cadastro: o inglês legado de antes da coluna, nunca escolhido. */
  language_legacy?: boolean;
  /** Trechos por busca (k). */
  max_results: number;
  /** No híbrido, o peso do vetor (o resto é do full-text). */
  vector_weight: number;
  reranker: string | null;
  score_kind: ScoreKind;
}

/** `GET /collections/{nome}/versions` — um snapshot imutável da configuração (embedder + busca). */
export interface CollectionVersion {
  version: number;
  config_hash: string;
  config: Record<string, unknown>;
  created_at: string;
}

export interface Collection {
  name: string;
  /** Ausente em serviços anteriores à busca por collection: leia com `collectionSearch()`. */
  search?: CollectionSearchConfig | null;
  /** Versão atual da configuração — a que os runs gravam em `collection_version`. */
  version?: number | null;
  config_hash?: string | null;
  /** Avisos de configuração, ex.: o idioma legado em inglês. */
  warnings?: string[];
  /** Fixo na criação: a tabela de vetores é de um embedder só. */
  embedder_provider: string;
  embedder_model: string;
  embedder_dimensions?: number | null;
  /** Coleção que o pipeline de upload do AgentOS (arquivo/URL) alimenta. */
  is_default: boolean;
  label: string;
  description: string | null;
  is_seed: boolean;
  /** Agentes com `knowledge_collection` apontando para cá (pode faltar num serviço antigo). */
  agents_using?: string[] | null;
  created_at: string;
  updated_at: string;
}

// -- Tools ------------------------------------------------------------

export type ToolKind = "builtin" | "api" | "python";

/** `GET /tools` — uma tool disponível para os agentes usarem. */
export interface ToolSummary {
  tool_name: string;
  kind: ToolKind;
  label: string;
  description: string | null;
  config: Record<string, unknown>;
  enabled: boolean;
  is_seed: boolean;
  /** A tool muda algo no sistema chamado? `null` = ainda não classificada. */
  side_effect?: boolean | null;
  /** Só `kind: "api"`: o que o método HTTP sugere (GET/HEAD = não muda; POST/PUT/PATCH/DELETE = muda).
   *  É só uma sugestão: nunca é gravada sozinha. */
  side_effect_suggested?: boolean | null;
  created_at: string;
  updated_at: string;
}

/** `GET /tools/{name}` — inclui introspecção best-effort (builtins têm várias funções). */
export interface ToolDetail extends ToolSummary {
  functions?: string[] | null;
  build_error?: string | null;
}

export interface ToolInput {
  tool_name: string;
  kind: ToolKind;
  label: string;
  description?: string | null;
  config: Record<string, unknown>;
  enabled?: boolean;
  side_effect?: boolean | null;
}

export type ToolUpdateInput = Partial<Omit<ToolInput, "tool_name" | "kind">>;

export type BuiltinParamType = "string" | "integer" | "boolean";

export interface BuiltinParam {
  name: string;
  type: BuiltinParamType;
  label: string;
  description: string;
  required: boolean;
  secret: boolean;
  default: unknown;
}

/** `GET /tools/catalog` — toolkits padrão do Agno disponíveis para `kind: "builtin"`. */
export interface BuiltinCatalogEntry {
  builtin_id: string;
  label: string;
  description: string;
  params: BuiltinParam[];
}

/** Location de um parâmetro de tool `kind: "api"`. */
export type ApiParamLocation = "query" | "path" | "header" | "body";
export type ApiParamType = "string" | "integer" | "number" | "boolean" | "object" | "array";

/** De onde vem o valor do parâmetro (o backend assume "model" quando ausente). */
export type ApiParamSource = "model" | "dependency" | "const";

export interface ApiToolParam {
  name: string;
  type: ApiParamType;
  location: ApiParamLocation;
  description?: string;
  required?: boolean;
  source?: ApiParamSource;
  /** Campo de `dependencies` que preenche este parâmetro (`source: "dependency"`). */
  dependency?: string;
  /** Valor fixo (`source: "const"`). */
  value?: unknown;
  /** Obrigatório em `type: "object"` com `source: "model"`. */
  fields?: SchemaField[] | null;
  /** Obrigatório em `type: "array"` com `source: "model"`. */
  items?: SchemaItem | null;
}

export type ApiAuth =
  | { type: "none" }
  | { type: "bearer"; token: string }
  | { type: "api_key"; header: string; value: string }
  | { type: "basic"; username: string; password: string };

export interface ApiToolConfig {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  url: string;
  headers?: Record<string, string>;
  auth?: ApiAuth;
  parameters: ApiToolParam[];
  timeout_seconds?: number;
}

export interface PythonToolConfig {
  code: string;
  entrypoint: string;
  timeout_seconds?: number;
}

export interface ToolInvokeInput {
  arguments?: Record<string, unknown>;
  function_name?: string | null;
  /** Simula o `dependencies` do `/chat` para parâmetros `source: "dependency"`. */
  dependencies?: Record<string, unknown>;
  dry_run?: boolean;
}

/** Tipo de falha de tool (`tools/failures.py`). */
export type ToolFailureKind = "invalid_arguments" | "not_found" | "auth" | "unavailable" | "config" | "exception";

export interface ToolInvokeResult {
  ok: boolean;
  result?: unknown;
  error?: string | null;
  failure?: ToolFailureKind | null;
  http_status?: number | null;
}

// -- Provedores e credenciais de modelo ----------------------------------

/** `GET /model-providers` — catálogo de provedores suportados + quantas credenciais cada um já tem. */
export interface ModelProviderSummary {
  provider: string;
  label: string;
  requires_api_key: boolean;
  supports_custom_base_url: boolean;
  default_model_id: string;
  docs_url: string;
  credential_count: number;
  configured_count: number;
  /**
   * Fallback lido do ambiente do serviço (hoje só `google`: `GOOGLE_API_KEY`
   * ou o Vertex). Só o nome da variável — o valor nunca vem. `in_use`: nenhuma
   * credencial cadastrada resolve a padrão, então é ela que responde agora.
   */
  env_credential?: { variable: string; in_use: boolean } | null;
}

/**
 * `GET /model-credentials` — uma chave cadastrada. Vários agentes podem
 * apontar pra mesma credencial; a mesma provider pode ter várias credenciais
 * (times/clientes diferentes). A chave nunca volta, só `key_hint`.
 */
export interface ModelCredential {
  id: string;
  provider: string;
  provider_label: string;
  label: string;
  configured: boolean;
  key_hint?: string | null;
  base_url?: string | null;
  enabled: boolean;
  last_tested_at?: string | null;
  last_test_ok?: boolean | null;
  last_test_message?: string | null;
  /** Nomes dos agentes que usam esta credencial hoje — pra avisar antes de excluir/desabilitar. */
  agents_using: string[];
  created_at: string;
  updated_at: string;
}

export interface ModelCredentialCreateInput {
  provider: string;
  label: string;
  api_key?: string;
  base_url?: string;
  enabled?: boolean;
}

export interface ModelCredentialUpdateInput {
  label?: string;
  api_key?: string;
  clear_api_key?: boolean;
  base_url?: string;
  enabled?: boolean;
}

export interface ModelCredentialTestInput {
  api_key?: string;
  base_url?: string;
}

export interface ModelCredentialTestResult {
  ok: boolean;
  message?: string | null;
  tested_at: string;
}

export interface UsageMetrics {
  input_tokens?: number;
  output_tokens?: number;
  total_tokens?: number;
  reasoning_tokens?: number;
  cost?: number;
  duration?: number;
  [key: string]: unknown;
}

export type RunStatus = "success" | "error" | "interrupted";

export type CheckSeverity = "warn" | "fail";

/** Um campo do run lido por uma checagem, e os operadores aceitos (`observability/checks.py`). */
export type CheckOperator =
  | "eq"
  | "ne"
  | "in"
  | "not_in"
  | "lt"
  | "lte"
  | "gt"
  | "gte"
  | "exists"
  | "not_exists"
  | "contains"
  | "matches";

export interface CheckCondition {
  field: string;
  op: CheckOperator;
  value?: unknown;
}

/** Uma checagem determinística do agente, avaliada em toda execução real (sem modelo). */
export interface AgentCheck extends CheckCondition {
  name: string;
  when?: CheckCondition | null;
  severity: CheckSeverity;
}

/** O resultado de uma checagem em um run: `error` = a avaliação levantou (defeito da checagem, não do run). */
export interface RunCheck {
  name: string;
  status: "passed" | "failed" | "error";
  severity: CheckSeverity;
  field?: string | null;
  op?: string | null;
  expected?: unknown;
  actual?: unknown;
  error?: string | null;
}

/** Uma execução de agente, lida do Langfuse pelo backend (`GET /observability/agents/{type}/runs`). */
export interface RunSummary {
  run_id: string;
  trace_id: string;
  agent_type: string;
  agent_name?: string | null;
  prompt_version?: number | null;
  /** Versão da configuração inteira que rodou; `null` em runs antigos. */
  agent_version?: number | null;
  config_hash?: string | null;
  /** Collection consultada e a versão da configuração de busca dela. */
  knowledge_collection?: string | null;
  collection_version?: number | null;
  collection_config_hash?: string | null;
  endpoint?: string | null;
  user_id?: string | null;
  session_id?: string | null;
  environment?: string | null;
  started_at: string;
  ended_at?: string | null;
  latency_ms?: number | null;
  status: RunStatus;
  status_message?: string | null;
  message?: string | null;
  output?: string | null;
  model?: string | null;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cost_usd?: number | null;
  /** Tokens do prompt lidos do cache (já dentro de `input_tokens`, exceto no Claude). 0 em run antigo. */
  cache_read_tokens?: number;
  cache_write_tokens?: number;
  /** Tamanho do prompt da primeira chamada, em caracteres; a composição está no trace. */
  prompt_chars?: number | null;
  /** `null` quando havia avaliações demais para contar na listagem — o trace tem a contagem exata. */
  feedback_up: number | null;
  feedback_down: number | null;
  /** Correlação mandada por quem chamou (ex.: `conversation_id`). */
  metadata?: Record<string, string>;
  /** Chamadas de tool no run; `null` = não informado. */
  tool_calls?: number | null;
  /** Chamadas que falharam (HTTP 4xx/5xx, rede, exceção). O `status` do run não muda por isso. */
  tool_failures?: number | null;
  /** 1 = nenhuma tool de negócio; 2 = uma ou duas distintas; 3 = três ou mais. */
  complexity?: number | null;
  attachments?: AttachmentInfo[];
  /** Entrada estruturada: a fala pura do contato (`message` é o texto montado que o modelo leu).
   *  `null` em run só com `message` (legado). */
  input_message?: string | null;
  /** As checagens automáticas do agente avaliadas neste run; vazio = o agente não tem. */
  checks?: RunCheck[];
}

/** As partes do prompt, em caracteres exatos (`tokens_estimate` é só chars/4). */
export interface PromptComposition {
  chars: number;
  parts: Partial<Record<PromptPart, number>>;
  tokens_estimate: number;
  tokens_estimate_method: string;
  messages: number;
  attachments: number;
}

export type PromptPart =
  | "instructions"
  | "session_context"
  | "memories"
  | "session_summary"
  | "history"
  | "history_tools"
  | "turn"
  | "dependencies"
  | "other";

export interface RunPage {
  items: RunSummary[];
  next_cursor?: string | null;
}

/** Um span do trace (agente, chamada ao modelo, tool...). A árvore sai de `parent_id`. */
export interface TraceSpan {
  id: string;
  parent_id?: string | null;
  type: string;
  name: string;
  started_at: string;
  ended_at?: string | null;
  latency_ms?: number | null;
  level: string;
  status_message?: string | null;
  input?: unknown;
  output?: unknown;
  model?: string | null;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cost_usd?: number | null;
  metadata: Record<string, unknown>;
}

export interface TraceScore {
  id: string;
  name: string;
  value: number | boolean | string | null;
  data_type: string;
  source: string;
  comment?: string | null;
  user_id?: string | null;
  timestamp: string;
}

/** `GET /observability/runs/{run_id}/trace`. */
export interface RunTrace {
  run: RunSummary;
  spans: TraceSpan[];
  scores: TraceScore[];
  /** Decisão de referência (ex.: a do agente legado no modo shadow, ou a correção de um 👎). */
  reference?: Record<string, unknown> | null;
  /** Só em turno de agente procedural: o `state` como o turno terminou. */
  procedure_state?: ProcedureState | null;
  /** Entrada estruturada: os `events` da requisição; `null` em run não estruturado. */
  input_events?: TimelineEvent[] | null;
  /** Entrada estruturada: os blocos de `context` (`{key, title, content, volatile, hash}`). */
  input_context?: InputContextBlock[] | null;
  /** Quanto do prompt da primeira chamada veio de cada parte; `null` quando não foi medido. */
  prompt_composition?: PromptComposition | null;
}

export type TimelineRole = "contact" | "human_agent" | "agent_sent" | "system";

/** Um evento da entrada estruturada (`events` do `/chat`), como o run guardou. */
export interface TimelineEvent {
  role: TimelineRole | string;
  content?: string | null;
  at?: string | null;
  kind?: "text" | "document" | string | null;
  attachments?: AttachmentInfo[];
  /** O evento que é a fala nova do turno. */
  speech?: boolean;
  /** `agent_sent` igual à última resposta do agente: o servidor o tirou do texto do modelo. */
  echo?: boolean;
}

export interface InputContextBlock {
  key: string;
  title?: string | null;
  content: string;
  volatile?: boolean;
  hash?: string;
}

/** Um bloco de contexto na linha do tempo, comparado com o turno estruturado anterior. */
export interface TimelineContextBlock extends InputContextBlock {
  hash: string;
  changed: boolean;
  /** O texto anterior, quando mudou; `null` quando o bloco é novo (ou não mudou). */
  previous_content?: string | null;
}

/** Uma chamada de tool no turno. */
export interface TimelineStep {
  tool: string;
  args?: unknown;
  ok: boolean;
  failure?: string | null;
  http_status?: number | null;
  error?: string | null;
  result_preview?: string | null;
  side_effect: boolean;
  latency_ms?: number | null;
}

/** Um turno (um run) da linha do tempo. */
export interface TimelineTurn {
  run_id: string;
  at: string;
  agent_type: string;
  agent_version?: number | null;
  status: RunStatus;
  status_message?: string | null;
  dry_run: boolean;
  /** `false`: run só com `message` (legado) — o texto inteiro vem em `raw_input`. */
  structured: boolean;
  events: TimelineEvent[];
  message?: string | null;
  raw_input?: string | null;
  context: TimelineContextBlock[];
  steps: TimelineStep[];
  sources: ChatSource[];
  /** As checagens automáticas do agente avaliadas neste turno. */
  checks?: RunCheck[];
  output?: string | null;
  usage: {
    input_tokens: number;
    output_tokens: number;
    total_tokens: number;
    cost_usd?: number | null;
    latency_ms?: number | null;
  };
}

/** `GET /observability/sessions/{id}/timeline` — totais da sessão inteira, turnos paginados do mais antigo ao mais novo. */
export interface SessionTimeline {
  session_id: string;
  user_id?: string | null;
  agent_types: string[];
  started_at: string;
  ended_at: string;
  duration_ms: number;
  turns: number;
  error_count: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cost_usd?: number | null;
  /** Nome do contato (dependency ou bloco com chave conhecida); `null` sem nome. */
  contact_name?: string | null;
  channel?: string | null;
  items: TimelineTurn[];
  next_cursor?: string | null;
}

/** `GET /observability/runs/{id}/related` — os runs ligados por uma chave de correlação. */
export interface RelatedRuns {
  key: string | null;
  value: string | null;
  /** Do mais antigo ao mais novo, o próprio run incluído. */
  items: RunSummary[];
}

/** `GET /observability/agreement` — concordância com a referência (modo shadow). */
export interface Agreement {
  agent_type: string;
  runs: number;
  skipped: number;
  full_match: number;
  rate: number;
  fields: { field: string; compared: number; matched: number; rate: number }[];
  by_version: { agent_version: number | null; runs: number; full_match: number; rate: number }[];
  disagreements: {
    run_id: string;
    agent_version: number | null;
    mismatches: { field: string; expected: unknown; actual: unknown }[];
  }[];
}

/** `GET /observability/config` — se as execuções são registradas, se o Langfuse está ligado e onde fica o projeto. */
export interface ObservabilityConfig {
  /** As execuções são registradas e podem ser lidas (sempre, com o trace store local). */
  enabled: boolean;
  /** O exportador do Langfuse está ligado. */
  langfuse?: boolean;
  /** Projeto na UI do Langfuse (ex.: http://localhost:3100/project/agent-service). */
  project_url: string | null;
  /** Chaves de metadata que ligam runs de um fluxo (`CORRELATION_METADATA_KEYS`). */
  correlation_keys?: string[];
}

/** Item de `GET /observability/sessions` — execuções de uma sessão agregadas (tokens, custo, feedback). */
export interface LogSessionSummary {
  session_id: string;
  user_id?: string | null;
  agent_types: string[];
  run_count: number;
  started_at: string;
  last_activity: string;
  total_tokens: number;
  cost_usd?: number | null;
  error_count: number;
  feedback_up: number | null;
  feedback_down: number | null;
  /** Prévia da última fala (`input_message`, ou o texto inteiro em run legado). */
  last_message?: string | null;
  contact_name?: string | null;
  channel?: string | null;
}

export interface LogSessionPage {
  items: LogSessionSummary[];
  /** Quantas execuções-raiz entraram na varredura — ver docstring do backend. */
  scanned: number;
}

export interface RunStatsBucket {
  date: string;
  runs: number;
  errors: number;
  total_tokens: number;
  cost_usd?: number | null;
}

/** `GET /observability/stats` — série diária + contagem por status para os gráficos dos Logs. */
export interface RunStats {
  buckets: RunStatsBucket[];
  status_counts: Partial<Record<RunStatus, number>>;
  total_runs: number;
  total_tokens: number;
  total_cost_usd?: number | null;
  avg_latency_ms?: number | null;
  scanned: number;
}

// -- Panorama dos Logs (`GET /observability/overview`) -----------------------

export interface OverviewTotals {
  runs: number;
  success: number;
  errors: number;
  interrupted: number;
  /** Runs `success` com pelo menos uma tool falhando. */
  tool_failure_runs: number;
  tool_calls: number;
  tool_failures: number;
  sessions: number;
  total_tokens: number;
  input_tokens?: number;
  cache_read_tokens?: number;
  /** Fração 0–1 do prompt lida do cache; `null` sem tokens de entrada. */
  cache_fraction?: number | null;
  /** Média do prompt da primeira chamada (caracteres), nos runs medidos. */
  avg_prompt_chars?: number | null;
  /** Fração 0–1 desse prompt que é histórico. */
  avg_history_fraction?: number | null;
  /** Runs + (no panorama geral) a coleta de sites. */
  cost_usd: number | null;
  /** Parte de `cost_usd` gasta pelo formatador das fontes de site. */
  ingestion_cost_usd?: number | null;
  /** Tokens do formatador — fora de `total_tokens`. */
  ingestion_tokens?: number;
  p50_latency_ms: number | null;
  p95_latency_ms: number | null;
  feedback_up: number;
  feedback_down: number;
}

export interface OverviewBucket {
  /** Início do balde no fuso pedido (ISO com offset). */
  start: string;
  runs: number;
  success: number;
  tool_failure_runs: number;
  /** `error` + `interrupted`. */
  errors: number;
  /** Inclui `ingestion_cost_usd`. */
  cost_usd: number;
  ingestion_cost_usd?: number;
  total_tokens: number;
  p95_latency_ms: number | null;
}

export interface OverviewVersion {
  agent_version: number | null;
  runs: number;
  error_rate: number;
  tool_failure_rate: number;
  cost_per_run_usd: number | null;
  p95_latency_ms: number | null;
  feedback_up: number;
  feedback_down: number;
  first_seen: string;
  last_seen: string;
}

export interface OverviewAgent {
  agent_type: string;
  agent_name: string | null;
  totals: OverviewTotals;
  cost_per_session_usd: number | null;
  last_run_at: string;
  /** Execuções por balde, alinhado com `Overview.buckets`. */
  trend: number[];
  /** Da versão mais nova para a mais antiga. */
  versions: OverviewVersion[];
  /** Taxa de reprovação de cada checagem do agente no período, a pior primeiro. */
  checks?: OverviewCheck[];
}

export interface OverviewCheck {
  name: string;
  evaluated: number;
  failed: number;
  failure_rate: number;
  errors: number;
}

export interface OverviewToolFailure {
  tool_name: string;
  failure: ToolFailureKind;
  count: number;
  last_at: string;
  agent_types: string[];
  http_status: number[];
}

export interface Overview {
  since: string;
  until: string;
  timezone: string;
  granularity: "hour" | "day" | "week";
  include_dry_run: boolean;
  buckets: OverviewBucket[];
  totals: OverviewTotals;
  previous: OverviewTotals | null;
  agents: OverviewAgent[];
  tool_failures: OverviewToolFailure[];
}
