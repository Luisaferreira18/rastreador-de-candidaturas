/**
 * Parece nome de pessoa? Serve para não tratar "Renê Guimarães" (remetente de
 * uma mensagem do LinkedIn) como empresa, nem "(NOME SOBRENOME)" no título de
 * uma vaga como detalhe da vaga.
 */

function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/**
 * Primeiros nomes frequentes no Brasil (sem acento). Ficam de fora os que são
 * também palavras ou cidades comuns em vagas e e-mails: Rosa, Vitória, Luz...
 */
const FIRST_NAMES = new Set(
  (
    "ana maria julia juliana mariana gabriela beatriz larissa leticia amanda bruna camila carolina fernanda " +
    "isabela isabella laura luiza luisa lavinia livia manuela sophia sofia alice helena valentina heloisa " +
    "giovanna giovana yasmin rafaela bianca jessica patricia aline vanessa tatiana renata adriana claudia " +
    "daniela debora eduarda emanuelly isadora lara luana marcela natalia nicole paula priscila raquel sabrina " +
    "sarah sara stephanie thais thaynara joana kamila karina kelly lorena milena monique " +
    "joao jose pedro lucas gabriel matheus mateus rafael guilherme gustavo felipe bruno leonardo rodrigo " +
    "thiago tiago diego eduardo fernando marcelo carlos paulo andre ricardo daniel vinicius henrique arthur " +
    "enzo davi bernardo heitor lorenzo miguel samuel caio igor renan luiz luis antonio francisco marcos " +
    "fabio sergio alexandre leandro julio cesar otavio murilo nicolas joaquim benicio emanuel vitor victor " +
    "wesley william kaique kaio yuri ruan italo hugo raul elias rene renato roberto rogerio silvia simone " +
    "cristina cristiane fabiana fabiola flavia gisele glaucia helen ingrid jaqueline jordana karen kenia " +
    "michele michelle mirela nathalia nayara pamela poliana rebeca roberta rosana sandra tamires viviane " +
    "carla luciana lucia marta sonia vera rita regina angela denise eliane elaine andrea andreia barbara " +
    "beatriz bernadete cecilia clara elisa fatima francisca isabel ivone joyce karla leila lilian marcia " +
    "marina mirian nadia rosangela solange tereza teresa vania vivian " +
    "adriano alan alberto alessandro anderson augusto artur caue cristiano douglas edson emerson everton " +
    "fabricio flavio gilberto gilson heitor jefferson jonas jorge julio kleber leonardo luciano mauricio " +
    "mauro milton nelson osvaldo patrick reinaldo ronaldo sandro saulo thomas valter vagner wagner wellington"
  ).split(/\s+/),
);

/** Palavras que aparecem junto de nome em empresa ("Paulo Cunha Advogados") ou em título de vaga. */
const NOT_A_PERSON =
  /\b(?:ltda|s\.?a|me|eireli|grupo|group|consultoria|advogados|associados|tecnologia|sistemas|solucoes|servicos|digital|labs?|bank|banco|vaga|vagas|remoto|remote|hibrido|presencial|pcd|pessoa|pessoas|talentos|estagio|clt|pj|home|office|zona|regiao|interno|externo|afirmativa|exclusiva|recrutamento|rh|talent|careers|via)\b/;

/**
 * "Renê Guimarães", "MARIANA COSTA LIMA": 2 a 5 palavras só com letras, a
 * primeira um primeiro nome comum, sem palavra de empresa.
 */
export function looksLikePersonName(text: string | null | undefined): boolean {
  const value = text?.trim() ?? "";
  if (!/^[\p{L}]+(?:[ '-][\p{L}]+){1,4}$/u.test(value)) return false;
  const folded = fold(value);
  const first = folded.split(/[ '-]/)[0];
  return FIRST_NAMES.has(first) && !NOT_A_PERSON.test(folded);
}
