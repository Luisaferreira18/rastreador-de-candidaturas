import type { EducationStatus, ResumeLanguage } from "@/features/resume/extract";
import type { JobType, WorkModel } from "@/lib/options";
import type { AffirmativeGroup } from "./affirmative";

/** De onde a vaga veio. */
export type JobSource = "gupy" | "greenhouse" | "lever" | "linkedin";
export type LeadStatus = "nova" | "adicionada" | "descartada";
/** Por que uma vaga "nova" foi vista encerrada. */
export type LeadClosedReason = "prazo" | "fonte";

export const SOURCE_LABELS: Record<JobSource, string> = {
  gupy: "Gupy",
  greenhouse: "Greenhouse",
  lever: "Lever",
  linkedin: "Alerta do LinkedIn",
};

/** Página de vagas de uma empresa no Greenhouse ou no Lever. */
export type BoardRef = { source: "greenhouse" | "lever"; slug: string; company?: string };

/** Uma vaga já convertida para o mesmo formato, venha de onde vier. */
export type ScrapedJob = {
  source: JobSource;
  externalId: string;
  company: string;
  title: string;
  url: string;
  /** Texto do local como aparece na fonte ("São Paulo, SP", "Remoto"). */
  location: string | null;
  /** Sigla do estado, quando a fonte informa de forma estruturada. */
  state: string | null;
  city: string | null;
  workModel: WorkModel | null;
  /** Tipo informado pela fonte (a Gupy informa; nas outras é deduzido do título). */
  jobType: JobType | null;
  /** Vaga que não está no nosso conjunto de tipos (jovem aprendiz, banco de talentos...). */
  otherType: string | null;
  /** País, quando a fonte informa ("BR"). */
  country: string | null;
  salaryCents: number | null;
  publishedAt: string | null;
  /** Data limite (AAAA-MM-DD), quando informada. */
  deadline: string | null;
  /** Benefícios citados na descrição ("Vale-transporte", "Plano de saúde"). */
  benefits: string[];
  /** Jornada citada na descrição ("6h por dia"). */
  workload: string | null;
  /** Onde baixar a descrição, quando a listagem não traz (Greenhouse). */
  detailUrl: string | null;
  /** Descrição e categorias, para procurar as palavras-chave do currículo. */
  text: string;
  /** Logo da empresa, quando a fonte informa (a Gupy manda). */
  logoUrl?: string | null;
};

/** Formação lida do currículo (ou corrigida pela pessoa). */
export type ResumeEducation = {
  course: string | null;
  status: EducationStatus | null;
  graduationYear: number | null;
  /** Mês da formatura (1 a 12), quando se sabe. */
  graduationMonth: number | null;
  /** Período ou semestre que a pessoa está cursando. */
  currentPeriod: number | null;
};

/** O perfil já no formato usado pela busca (vem da tabela job_profiles). */
export type SearchProfile = {
  roles: string[];
  keywords: string[];
  excludedWords: string[];
  city: string | null;
  state: string | null;
  workModels: WorkModel[];
  jobTypes: JobType[];
  minSalaryCents: number | null;
  useGupy: boolean;
  useCompanyBoards: boolean;
  extraBoards: BoardRef[];
  /** Habilidades do currículo (somam com as palavras-chave). */
  resumeSkills: string[];
  /** Idiomas do currículo, ou null sem currículo (aí não há aviso de idioma). */
  resumeLanguages: ResumeLanguage[] | null;
  /** Formação do currículo, ou null sem currículo (aí a formação não filtra nada). */
  resumeEducation: ResumeEducation | null;
  /** Experiência do currículo, ou null sem currículo (`months` vazio: não deu para somar). */
  resumeExperience: { months: number | null } | null;
  /** Grupos de vagas afirmativas de que a pessoa faz parte; null (ou ausente): não informou. */
  affirmativeGroups?: AffirmativeGroup[] | null;
};

/** Resultado da nota de compatibilidade de uma vaga. */
export type JobMatch =
  | { excluded: true; reason: string }
  | { excluded: false; score: number; reasons: string[]; warnings: string[] };

export type ScoredJob = ScrapedJob & { score: number; reasons: string[]; warnings: string[] };

/** Resumo de uma busca, guardado no perfil e mostrado na tela. */
export type SearchStats = {
  /** Vagas baixadas das fontes. */
  analyzed: number;
  /** Compatíveis com o perfil (inclusive as já sugeridas antes). */
  matched: number;
  /** Novas sugestões gravadas nesta busca. */
  added: number;
  sources: number;
  /** Fontes que falharam ("Gupy: não respondeu a tempo"). */
  errors: string[];
  finishedAt: string;
};

/** Resposta de POST /api/vagas/buscar. */
export type SearchResponse =
  | { status: "ok"; stats: SearchStats }
  | { status: "sem-perfil" }
  | { status: "desligada" }
  | { status: "recente" }
  | { status: "em-andamento" }
  | { status: "erro"; message: string };
