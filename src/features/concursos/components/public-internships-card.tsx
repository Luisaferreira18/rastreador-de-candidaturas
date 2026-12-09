import { ExternalLink, FileSearch, GraduationCap, Search } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { isUF, type UF } from "@/features/job-search/brazil";
import { publicInternshipSources } from "../public-internships";

/** Estados do perfil: os escolhidos e os das cidades ("Belo Horizonte/MG"). */
export function profileStates(profile: { states: readonly string[]; cities: readonly string[] }): UF[] {
  const fromCities = profile.cities.map((city) => city.split("/")[1]?.trim().toUpperCase());
  return [...profile.states, ...fromCities].filter((uf): uf is UF => isUF(uf));
}

/**
 * Seleções de estagiários de órgãos públicos dos estados do perfil. O app só
 * aponta a página oficial: a leitura do edital é pelo "Ler edital".
 */
export function PublicInternshipsCard({ states }: { states: readonly UF[] }) {
  const groups = publicInternshipSources(states);
  if (groups.length === 0) return null;
  return (
    <section aria-labelledby="estagio-publico" className="space-y-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <h2 id="estagio-publico" className="flex items-center gap-2 text-sm font-semibold">
            <GraduationCap className="size-4 text-muted-foreground" aria-hidden /> Estágio público
          </h2>
          <p className="max-w-2xl text-xs text-muted-foreground">
            Tribunais, ministérios públicos e prefeituras selecionam estagiários por edital próprio. Abra a página oficial,
            copie o link do edital e cole em Ler edital: o app mostra o período pedido, o tempo até a formatura e a bolsa.
          </p>
        </div>
        <Button size="sm" variant="outline" asChild>
          <Link href="/concursos/ler-edital">
            <FileSearch /> Ler edital
          </Link>
        </Button>
      </div>
      {groups.map((group) => (
        <div key={group.uf} className="space-y-2">
          {groups.length > 1 && <p className="text-xs font-medium text-muted-foreground">{group.state}</p>}
          <ul className="grid gap-2 sm:grid-cols-2">
            {group.official.map((source) => (
              <li key={source.url} className="rounded-lg border bg-muted/20 p-3 text-xs">
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium hover:underline"
                >
                  {source.name} <ExternalLink className="size-3 shrink-0" aria-hidden />
                  <span className="sr-only">(abre em outra aba)</span>
                </a>
                <p className="mt-1 text-muted-foreground">{source.how}</p>
              </li>
            ))}
            {group.searches.map((search) => (
              <li key={search.url} className="rounded-lg border border-dashed p-3 text-xs">
                <a
                  href={search.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium hover:underline"
                >
                  <Search className="size-3 shrink-0" aria-hidden /> {search.name}
                  <span className="sr-only">(pesquisa em outra aba)</span>
                </a>
                <p className="mt-1 text-muted-foreground">Sem página conferida: a pesquisa mostra os editais recentes.</p>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
