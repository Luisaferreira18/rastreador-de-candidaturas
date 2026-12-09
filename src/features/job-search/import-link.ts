/**
 * Importar uma vaga pelo link que a pessoa colou.
 *
 * - Gupy: a página pública da vaga, que traz os dados em JSON.
 * - Lever e Greenhouse: a API pública da vaga.
 * - LinkedIn: nada é baixado (os termos proíbem). Só o que está escrito no
 *   próprio link: ".../jobs/view/estagio-em-dados-at-stone-4012345678".
 *
 * O endereço acessado é sempre montado aqui, a partir de partes conferidas do
 * link: o servidor não abre um endereço qualquer.
 */

import type { ImportedValues } from "@/features/applications/schema";
import { centsToInput, formatDate } from "@/lib/format";
import type { JobType } from "@/lib/options";
import { normalizeUrl } from "@/lib/url";
import { COMPANY_BOARDS } from "./boards";
import { detectJobType } from "./classify";
import { findRequirements, findWorkModel, htmlToLines, isRequirementsHeading, joinRequirements } from "./requirements";
import { greenhouseJobUrl, normalizeGreenhouseJob, normalizeLeverPosting, withGreenhouseDetail } from "./sources/boards";
import { normalizeGupyJob } from "./sources/gupy";
import { SourceError, type FetchPage } from "./sources/http";
import { fold } from "./text";
import type { ScrapedJob } from "./types";

export type JobLink =
  | { source: "gupy"; host: string; id: string; url: string }
  | { source: "lever"; slug: string; id: string; eu: boolean; url: string }
  | { source: "greenhouse"; slug: string; id: string; url: string }
  | { source: "linkedin"; id: string; url: string; title: string | null; company: string | null };

export type ImportedJob = { source: JobLink["source"]; values: ImportedValues };

/** Mensagem pronta para a pessoa. */
export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportError";
  }
}

const SLUG = "[a-z0-9][a-z0-9-]{0,79}";
const CLOSED = "Essa vaga não está mais no ar. Confira o link ou preencha os campos à mão.";

/** "/job/eyJqb2JJZCI6MTMw..." → o código da vaga (a Gupy põe um JSON em base64 no link). */
function gupyIdFromHash(hash: string): string | null {
  try {
    const { jobId } = JSON.parse(Buffer.from(decodeURIComponent(hash), "base64").toString("utf8")) as { jobId?: unknown };
    return /^\d+$/.test(String(jobId)) ? String(jobId) : null;
  } catch {
    return null;
  }
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const titleCase = (text: string) => text.replace(/(?<![\p{L}\p{N}])\p{L}/gu, (letter) => letter.toUpperCase());

function parseLinkedIn(url: URL): JobLink | null {
  let path: string;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }
  const view = /^\/jobs\/view\/(?:(.+)-)?(\d{6,})\/?$/.exec(path);
  // Na busca, a vaga aberta ao lado fica em ?currentJobId=.
  const id = view?.[2] ?? (path.startsWith("/jobs") ? /^\d{6,}$/.exec(url.searchParams.get("currentJobId") ?? "")?.[0] : undefined);
  if (!id) return null;
  // O último "-at-" separa o cargo da empresa.
  const words = /^(.+)-at-(.+)$/.exec(view?.[1] ?? "");
  const clean = (text: string) => text.replace(/-+/g, " ").trim();
  return {
    source: "linkedin",
    id,
    url: `https://www.linkedin.com/jobs/view/${id}/`,
    title: words ? capitalize(clean(words[1])) : null,
    company: words ? titleCase(clean(words[2])) : null,
  };
}

/** Reconhece o link. Nulo: não é uma vaga de um site que o app sabe ler. */
export function parseJobLink(raw: string): JobLink | null {
  let url: URL;
  try {
    url = new URL(normalizeUrl(raw));
  } catch {
    return null;
  }
  if (url.port || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  const { pathname } = url;

  if (/^(?:[a-z]{2,3}\.)?linkedin\.com$/.test(host)) return parseLinkedIn(url);

  if (new RegExp(`^${SLUG}\\.gupy\\.io$`).test(host) && host !== "portal.gupy.io") {
    const match = /^\/(?:[a-z]{2}\/)?jobs?\/([^/]+)\/?/.exec(pathname);
    if (!match) return null;
    const id = /^\d+$/.test(match[1]) ? match[1] : gupyIdFromHash(match[1]);
    return id ? { source: "gupy", host, id, url: `https://${host}/jobs/${id}` } : null;
  }

  if (host === "jobs.lever.co" || host === "jobs.eu.lever.co") {
    const match = new RegExp(`^/(${SLUG})/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:/|$)`, "i").exec(pathname);
    if (!match) return null;
    return { source: "lever", slug: match[1], id: match[2], eu: host === "jobs.eu.lever.co", url: `https://${host}/${match[1]}/${match[2]}` };
  }

  if (host === "boards.greenhouse.io" || host === "job-boards.greenhouse.io") {
    const match = new RegExp(`^/(${SLUG})/jobs/(\\d+)`, "i").exec(pathname);
    if (match) return { source: "greenhouse", slug: match[1], id: match[2], url: `https://${host}/${match[1]}/jobs/${match[2]}` };
    const slug = url.searchParams.get("for") ?? "";
    const id = url.searchParams.get("token") ?? "";
    if (pathname.startsWith("/embed/job_app") && new RegExp(`^${SLUG}$`, "i").test(slug) && /^\d+$/.test(id)) {
      return { source: "greenhouse", slug, id, url: `https://${host}/${slug}/jobs/${id}` };
    }
    return null;
  }

  // Greenhouse dentro do site da empresa ("carreiras.btgpactual.com/vagas?gh_jid=..."): só as da lista pronta.
  const embedded = /^\d+$/.exec(url.searchParams.get("gh_jid") ?? "")?.[0];
  const board = embedded
    ? COMPANY_BOARDS.find((item) => item.source === "greenhouse" && host.split(".").some((label) => label.startsWith(item.slug)))
    : undefined;
  if (embedded && board) return { source: "greenhouse", slug: board.slug, id: embedded, url: url.href };
  return null;
}

function boardCompany(source: "greenhouse" | "lever", slug: string): string | undefined {
  return COMPANY_BOARDS.find((board) => board.source === source && board.slug === slug.toLowerCase())?.company;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ImportError("A página da vaga veio num formato que o app não conhece. Preencha os campos à mão.");
  }
}

const asText = (value: unknown) => (typeof value === "string" ? value : "");

type GupyPageJob = Record<string, unknown> & { careerPage?: { name?: string; urlLogo?: string } | null };

/** A vaga fechada redireciona para a página de carreiras, que não traz `job`. */
function readGupyPage(html: string, link: Extract<JobLink, { source: "gupy" }>) {
  const data = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (!data) throw new ImportError("A página da vaga veio num formato que o app não conhece. Preencha os campos à mão.");
  const page = parseJson(data) as { props?: { pageProps?: { job?: GupyPageJob } } };
  const job = page.props?.pageProps?.job;
  if (!job || String(job.id) !== link.id || (job.status && job.status !== "published")) throw new ImportError(CLOSED);

  const parts = ["description", "responsibilities", "prerequisites", "relevantExperiences"].map((key) => asText(job[key]));
  const scraped = normalizeGupyJob({
    id: link.id,
    name: asText(job.name),
    description: parts.join(" "),
    careerPageName: job.careerPage?.name,
    type: asText(job.jobType) || undefined,
    workplaceType: asText(job.workplaceType) || undefined,
    city: asText(job.addressCity) || undefined,
    state: asText(job.addressState) || undefined,
    country: asText(job.addressCountry) || undefined,
    applicationDeadline: asText(job.registerEndDate) || null,
    jobUrl: link.url,
  });
  const lines = htmlToLines(parts.join("<br>"));
  return { scraped, lines, requirements: joinRequirements(htmlToLines(asText(job.prerequisites))) };
}

function readLever(json: unknown, link: Extract<JobLink, { source: "lever" }>) {
  const posting = json as Parameters<typeof normalizeLeverPosting>[0] & { description?: string; additional?: string };
  const scraped = normalizeLeverPosting(posting, { source: "lever", slug: link.slug, company: boardCompany("lever", link.slug) });
  const list = posting.lists?.find((item) => isRequirementsHeading(htmlToLines(item.text ?? "").join(" ")));
  const lines = htmlToLines(`${posting.description ?? ""}<br>${posting.additional ?? ""}`);
  return { scraped, lines, requirements: list ? joinRequirements(htmlToLines(list.content ?? "")) : findRequirements(lines) };
}

function readGreenhouse(json: unknown, link: Extract<JobLink, { source: "greenhouse" }>) {
  const job = json as Parameters<typeof normalizeGreenhouseJob>[0] & { content?: string; company_name?: string };
  const company = boardCompany("greenhouse", link.slug) ?? (job.company_name?.trim() || undefined);
  const base = normalizeGreenhouseJob(job, { source: "greenhouse", slug: link.slug, company });
  const scraped = base && typeof job.content === "string" ? withGreenhouseDetail(base, job) : base;
  // O HTML vem com as próprias tags escapadas.
  const html = asText(job.content).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  const lines = htmlToLines(html);
  return { scraped, lines, requirements: findRequirements(lines) };
}

/**
 * O título manda quando começa por estágio ou trainee: há empresa que cadastra
 * o estágio na Gupy como vaga efetiva. Sem tipo na fonte, vale o "CLT" do texto.
 */
function importedJobType(job: ScrapedJob, lines: string[]): JobType | null {
  const fromTitle = /^\W*(?:vaga (?:de |para )?)?(?:programa (?:de )?|pessoa )?(estagi|trainee)/.exec(fold(job.title))?.[1];
  if (fromTitle) return fromTitle === "trainee" ? "trainee" : "estagio";
  // "Analista | Empresas PJ": sem outro sinal, PJ no título costuma ser o cliente, não o contrato.
  const ambiguousPj = job.source !== "gupy" && job.jobType === "pj" && /\bpj\b/.test(fold(job.title));
  if (job.jobType && !ambiguousPj) return job.jobType;
  if (job.otherType) return job.source === "gupy" ? detectJobType(job.title) : null;
  const text = lines.join("\n");
  return /\bCLT\b/.test(text) && !/\bPJ\b/.test(text) ? "clt" : null;
}

function toFormValues(job: ScrapedJob, requirements: string | null, lines: string[], link: JobLink): ImportedValues {
  const jobType = importedJobType(job, lines);
  const workModel = job.workModel ?? findWorkModel(lines);
  const notes = [
    job.deadline ? `Inscrições até ${formatDate(job.deadline)}.` : null,
    job.workload ? `Horário: ${job.workload}.` : null,
    job.benefits.length > 0 ? `Benefícios citados na vaga: ${job.benefits.join(", ")}.` : null,
    requirements ? `Requisitos:\n${requirements}` : null,
  ]
    .filter(Boolean)
    .join("\n");
  return {
    company: job.company.slice(0, 120),
    roleTitle: job.title.slice(0, 160),
    jobUrl: link.url,
    platform: link.source === "gupy" ? "gupy" : "site_empresa",
    ...(jobType ? { jobType } : {}),
    ...(workModel ? { workModel } : {}),
    ...(job.location ? { location: job.location.slice(0, 120) } : {}),
    ...(job.salaryCents !== null ? { salary: centsToInput(job.salaryCents) } : {}),
    ...(notes ? { notes } : {}),
  };
}

function apiUrl(link: Exclude<JobLink, { source: "linkedin" }>): string {
  if (link.source === "gupy") return link.url;
  if (link.source === "lever") return `https://api.${link.eu ? "eu." : ""}lever.co/v0/postings/${link.slug}/${link.id}`;
  return greenhouseJobUrl(link.slug, link.id);
}

export async function importJob(raw: string, fetchPage: FetchPage): Promise<ImportedJob> {
  const link = parseJobLink(raw);
  if (!link) {
    throw new ImportError("O app lê links de vagas da Gupy, do Lever, do Greenhouse e do LinkedIn. Para outros sites, preencha à mão.");
  }
  if (link.source === "linkedin") {
    return {
      source: "linkedin",
      values: {
        jobUrl: link.url,
        platform: "linkedin",
        ...(link.company ? { company: link.company.slice(0, 120) } : {}),
        ...(link.title ? { roleTitle: link.title.slice(0, 160) } : {}),
      },
    };
  }

  let page: Awaited<ReturnType<FetchPage>>;
  try {
    page = await fetchPage(apiUrl(link));
  } catch (error) {
    if (error instanceof SourceError) throw new ImportError(`O site da vaga ${error.message}. Tente de novo ou preencha à mão.`);
    throw error;
  }
  if (page.status === 404) throw new ImportError(CLOSED);
  // A Gupy manda a vaga fechada para a página de carreiras ou para o login.
  if (link.source === "gupy" && !page.url.includes("/job")) throw new ImportError(CLOSED);
  if (page.status !== 200) throw new ImportError(`O site da vaga respondeu com erro ${page.status}. Tente de novo ou preencha à mão.`);

  const { scraped, lines, requirements } =
    link.source === "gupy"
      ? readGupyPage(page.text, link)
      : link.source === "lever"
        ? readLever(parseJson(page.text), link)
        : readGreenhouse(parseJson(page.text), link);
  if (!scraped) throw new ImportError("A página da vaga veio num formato que o app não conhece. Preencha os campos à mão.");
  return { source: link.source, values: toFormValues(scraped, requirements, lines, link) };
}
