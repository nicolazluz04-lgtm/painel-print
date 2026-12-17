// Modelo de dados do Sistema de Gestão SOS.
// Os mesmos nomes de campo são usados no banco (supabase/migrations/1xx_sos_*.sql) e no modo demonstração.

export type Perfil = "supervisor" | "adm" | "equipe" | "filial" | "financeiro";

export interface Usuario {
  id: string;
  nome: string;
  /** Usuário de acesso (login), único: letras minúsculas, números, ponto, hífen ou sublinhado. */
  login: string;
  /** E-mail de contato (opcional). */
  email: string;
  perfil: Perfil;
  /** Cor exclusiva do atendente (contorno dos cards e marcador no mapa). */
  cor: string;
  /** Aparece na lista de atendentes responsáveis pelos chamados. */
  atendente: boolean;
  filial_id: string | null;
  telefone: string;
  ativo: boolean;
}

export interface Filial { id: string; nome: string; cidade: string; uf: string; telefone: string; lat: number | null; lng: number | null; ativo: boolean; }
export interface Motorista { id: string; nome: string; telefone: string; filial_id: string | null; ativo: boolean; }
export interface Marca { id: string; nome: string; }
export interface Modelo { id: string; marca_id: string; nome: string; tipo_veiculo_id: string | null; }

/** Desenhos disponíveis para os tipos de veículo (componente VehicleIcon). */
export type Desenho = "van" | "caminhao" | "cavalo" | "carreta" | "guincho" | "prancha" | "leve" | "onibus";
export interface TipoVeiculo { id: string; nome: string; desenho: Desenho; }

export type SituacaoVeiculo = "ativo" | "manutencao" | "inativo";
export interface Veiculo {
  id: string; placa: string; marca_id: string | null; modelo_id: string | null; ano: number | null;
  tipo_veiculo_id: string | null; filial_id: string | null; km: number | null; motorista_id: string | null;
  situacao: SituacaoVeiculo; demo?: boolean;
}

export interface TipoOcorrencia { id: string; nome: string; ativo: boolean; }
export interface CategoriaDespesa { id: string; nome: string; }
export interface Responsavel { id: string; nome: string; cargo: string; telefone: string; email: string; filial_id: string | null; }

/** Etapas da linha do tempo, na ordem do atendimento. */
export const ETAPAS = [
  { id: "aberto", nome: "Chamado aberto" },
  { id: "equipe_acionada", nome: "Equipe acionada" },
  { id: "responsavel_atribuido", nome: "Responsável atribuído" },
  { id: "deslocamento", nome: "Deslocamento iniciado" },
  { id: "chegada", nome: "Chegada ao local" },
  { id: "diagnostico", nome: "Diagnóstico registrado" },
  { id: "execucao", nome: "Execução do serviço" },
  { id: "aguardando", nome: "Aguardando peça ou autorização" },
  { id: "liberado", nome: "Veículo liberado" },
  { id: "encerrado", nome: "Chamado encerrado" },
] as const;
export type Etapa = (typeof ETAPAS)[number]["id"] | "cancelado";

export type Prioridade = "baixa" | "media" | "alta" | "urgente";

export type Carga = "carregado" | "vazio";
export const NOME_CARGA: Record<Carga, string> = { carregado: "Carregado", vazio: "Vazio" };

export interface Chamado {
  id: string;
  numero: number;
  veiculo_id: string | null;
  placa: string;
  filial_id: string | null;
  motorista_nome: string;
  motorista_telefone: string;
  tipo_veiculo_id: string | null;
  /** Modelo do veículo (vem da Sascar ao digitar a placa, ou digitado). */
  modelo: string;
  /** Marca do veículo (Sascar ou digitada). */
  marca?: string;
  km: number | null;
  /** Situação da carga na abertura: carregado ou vazio. */
  carga: Carga | null;
  local_descricao: string;
  lat: number | null;
  lng: number | null;
  tipo_ocorrencia_id: string | null;
  /** Matriz de Defeitos (igual ao painel antigo): origem da O.S., grupo, sistema, item, falha, complemento e código. */
  origem_os?: string;
  grupo_defeito?: string;
  sistema_defeito?: string;
  item_defeito?: string;
  falha_defeito?: string;
  complemento_defeito?: string;
  cod_defeito?: string;
  descricao: string;
  aberto_em: string;
  aberto_por: string | null;
  atendente_id: string | null;
  prioridade: Prioridade;
  etapa: Etapa;
  /** Última atualização operacional válida (zera o relógio de inatividade). */
  ultima_valida_em: string;
  /** Espera justificada: o relógio de inatividade fica suspenso até este horário. */
  espera_ate: string | null;
  espera_motivo: string | null;
  liberado_em: string | null;
  encerrado_em: string | null;
  demo?: boolean;
}

/**
 * Tipos de registro na linha do tempo:
 * - etapa: mudança de etapa/status (operacional, válida)
 * - operacional: andamento do serviço sem mudar a etapa (válida)
 * - justificativa: justificativa de espera (válida conforme configuração)
 * - observacao: observação administrativa (NUNCA zera o relógio)
 * - atribuicao: troca de responsável (administrativa)
 * - correcao: correção de um registro anterior (o original é mantido)
 */
export type TipoAtualizacao = "etapa" | "operacional" | "justificativa" | "observacao" | "atribuicao" | "correcao";

export interface Atualizacao {
  id: string;
  chamado_id: string;
  tipo: TipoAtualizacao;
  etapa: Etapa | null;
  descricao: string;
  usuario_id: string | null;
  usuario_nome: string;
  criado_em: string;
  lat: number | null;
  lng: number | null;
  /** Se este registro zerou o relógio de inatividade. */
  valida: boolean;
  corrige_id: string | null;
  espera_ate: string | null;
  /** Atribuição: novo responsável. */
  atendente_id: string | null;
}

/** Solicitação de pagamento ao prestador (aba Financeiro). Nasce quando o veículo é liberado. */
export type StatusPagamento = "pendente" | "aprovado" | "pago" | "recusado";
export type TipoPix = "cpf" | "cnpj" | "email" | "telefone" | "aleatoria";
export interface Pagamento {
  id: string;
  numero: number;
  chamado_id: string;
  placa: string;
  solicitante_id: string | null;
  solicitante_nome: string;
  criado_em: string;
  prestador_nome: string;
  prestador_documento: string;
  prestador_telefone: string;
  servico: string;
  valor: number;
  categoria_id: string | null;
  /** Faturado: paga por boleto/nota no vencimento. Não faturado: paga por PIX. */
  faturado: boolean;
  pix_tipo: TipoPix | null;
  pix_chave: string;
  vencimento: string | null;
  /** Faturado: prazo em dias (o vencimento é a data da solicitação + dias). */
  dias_faturado?: number | null;
  nota_fiscal: string;
  pedido_compra: string;
  observacao: string;
  status: StatusPagamento;
  decidido_por: string | null;
  decidido_em: string | null;
  motivo: string;
  pago_em: string | null;
  custo_id: string | null;
  demo?: boolean;
}

export interface Anexo {
  id: string;
  chamado_id: string | null;
  atualizacao_id: string | null;
  reporte_id: string | null;
  /** Nota fiscal, boleto ou comprovante de uma solicitação de pagamento. */
  pagamento_id?: string | null;
  /** Documento da confirmação do pagamento: comprovante ou nota fiscal (exigidos para dar o pagamento como feito). */
  documento?: "comprovante" | "nota_fiscal" | "";
  nome: string;
  mime: string;
  tamanho: number;
  caminho: string;
  enviado_por: string;
  criado_em: string;
}

export interface Reporte {
  id: string;
  veiculo_id: string | null;
  placa: string;
  usuario_id: string | null;
  usuario_nome: string;
  criado_em: string;
  tipo_ocorrencia_id: string | null;
  descricao: string;
  campos: { nome: string; valor: string }[];
  chamado_id: string | null;
}

export interface Custo {
  id: string; chamado_id: string; categoria_id: string | null; descricao: string; fornecedor: string;
  valor: number; data: string; lancado_por: string; criado_em: string;
}

export type FontePosicao = "gps" | "celular" | "manual" | "demo";
export interface Posicao {
  id: string; chamado_id: string | null; placa: string; lat: number; lng: number;
  fonte: FontePosicao; registrado_em: string; usuario_nome: string;
}

export type EventoNotificacao = "novo_chamado" | "responsavel_atribuido" | "mudanca_status" | "chamado_critico" | "sem_atualizacao" | "veiculo_liberado";
export interface Notificacao {
  id: string; evento: EventoNotificacao; chamado_id: string | null; destino: string; mensagem: string;
  /** nao_configurado = a integração não está ativa: a mensagem NÃO foi enviada. */
  status: "nao_configurado" | "pendente" | "enviado" | "erro";
  criado_em: string; detalhe: string;
}

export interface Auditoria {
  id: string; usuario_nome: string; acao: string; entidade: string; entidade_id: string;
  antes: unknown; depois: unknown; criado_em: string;
}

export interface Config {
  /** Minutos sem atualização válida para cada nível. */
  limite_atencao: number;
  limite_alerta: number;
  limite_critico: number;
  /** Se a justificativa de espera suspende o relógio. */
  justificativa_suspende: boolean;
  /** Prazo máximo (minutos) que uma justificativa pode suspender o relógio. */
  justificativa_max_min: number;
  whatsapp_ativo: boolean;
  whatsapp_destinos: string;
  whatsapp_eventos: EventoNotificacao[];
  gps_ativo: boolean;
}

export const CONFIG_PADRAO: Config = {
  limite_atencao: 30,
  limite_alerta: 60,
  limite_critico: 120,
  justificativa_suspende: true,
  justificativa_max_min: 240,
  whatsapp_ativo: false,
  whatsapp_destinos: "",
  whatsapp_eventos: ["novo_chamado", "responsavel_atribuido", "mudanca_status", "chamado_critico", "sem_atualizacao", "veiculo_liberado"],
  gps_ativo: false,
};

export interface Dados {
  usuarios: Usuario[];
  filiais: Filial[];
  motoristas: Motorista[];
  marcas: Marca[];
  modelos: Modelo[];
  tipos_veiculo: TipoVeiculo[];
  veiculos: Veiculo[];
  tipos_ocorrencia: TipoOcorrencia[];
  categorias_despesa: CategoriaDespesa[];
  responsaveis: Responsavel[];
  chamados: Chamado[];
  atualizacoes: Atualizacao[];
  anexos: Anexo[];
  reportes: Reporte[];
  custos: Custo[];
  pagamentos: Pagamento[];
  posicoes: Posicao[];
  notificacoes: Notificacao[];
  auditoria: Auditoria[];
  config: Config;
}

export type Colecao = Exclude<keyof Dados, "config">;
