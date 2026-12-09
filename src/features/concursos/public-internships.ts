/**
 * Estágio público: onde os órgãos publicam as seleções de estagiários. O app
 * não lê essas páginas sozinho (veja o README): a pessoa abre a página oficial,
 * acha o edital e cola o link em "Ler edital", que mostra os requisitos
 * (período, tempo até a formatura, bolsa). Conferido em dez/2026.
 */

import { stateName, type UF } from "@/features/job-search/brazil";

export type PublicInternshipSource = {
  name: string;
  url: string;
  /** Como a seleção é publicada e o que fazer. */
  how: string;
};

/** Páginas oficiais conferidas. Os outros estados ficam com a pesquisa pronta. */
const OFFICIAL: Partial<Record<UF, PublicInternshipSource[]>> = {
  MG: [
    {
      name: "Ministério Público (MPMG)",
      url: "https://www.mpmg.mp.br/portal/menu/servicos/estagios/estagios-e-residencias/selecoes/estagios.shtml",
      how: "Um edital em PDF por promotoria ou setor. Copie o link do PDF e cole em Ler edital.",
    },
    {
      name: "Tribunal Regional do Trabalho (TRT-3)",
      url: "https://portal.trt3.jus.br/internet/transparencia/pessoal-1/estagiarios/estagios",
      how: "A seleção é feita pelo CIEE/MG, que pede cadastro. O edital sai nas notícias do TRT.",
    },
    {
      name: "Ministério Público Federal (PR-MG)",
      url: "https://www.mpf.mp.br/o-mpf/unidades/pr-mg/estagio",
      how: "Editais por semestre, com o link do PDF.",
    },
    {
      name: "Tribunal Regional Eleitoral (TRE-MG)",
      url: "https://www.tre-mg.jus.br/institucional/concursos-e-estagios/programa-de-estagio-editais-2026",
      how: "Editais da capital e do interior, por ano.",
    },
    {
      name: "Prefeitura de Belo Horizonte",
      url: "https://prefeitura.pbh.gov.br/planejamento/gestao-de-pessoas/estagio/administracao-direta",
      how: "Inscrição pela plataforma GO BH, com login gov.br: não há lista pública de vagas.",
    },
  ],
};

/** Órgãos que costumam ter seleção de estagiários em todo estado. */
const USUAL_ORGANS = ["Tribunal de Justiça", "Ministério Público", "Tribunal de Contas", "Tribunal Regional do Trabalho"];

export type StateInternshipSources = {
  uf: UF;
  state: string;
  official: PublicInternshipSource[];
  /** Pesquisa pronta para os órgãos sem página conferida. */
  searches: { name: string; url: string }[];
};

function searchUrl(query: string): string {
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

/** As fontes de estágio público dos estados do perfil (sem repetir). */
export function publicInternshipSources(states: readonly UF[]): StateInternshipSources[] {
  return [...new Set(states)].map((uf) => {
    const state = stateName(uf) ?? uf;
    const official = OFFICIAL[uf] ?? [];
    const covered = new Set(official.map((source) => source.name.split(" (")[0]));
    return {
      uf,
      state,
      official,
      searches: USUAL_ORGANS.filter((organ) => !covered.has(organ)).map((organ) => ({
        name: `${organ} (${uf})`,
        url: searchUrl(`seleção de estagiários ${organ} ${state} edital`),
      })),
    };
  });
}
