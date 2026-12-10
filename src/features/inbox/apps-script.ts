/**
 * Script do Google Apps Script que roda na conta Google da própria pessoa,
 * de graça:
 * - a cada 10 minutos, procura e-mails de processos seletivos no Gmail e envia para o app;
 * - todo dia de manhã, busca o resumo no app e manda para o próprio Gmail.
 * Nada além desses e-mails sai da caixa de entrada.
 */

/**
 * Remetentes de plataformas e sistemas de recrutamento comuns no Brasil. O
 * script pergunta a busca ao app a cada rodada (/api/inbox/busca): mudar esta
 * lista não exige colar o script de novo.
 */
const SENDERS = [
  // Plataformas brasileiras
  "gupy.io", "gupy.com.br", "digai.ai", "kenoby.com", "solides.com.br", "solides.com", "inhire.com.br", "inhire.app", "pandape", "vagas.com.br",
  "infojobs", "catho", "99jobs", "ciee", "nube", "recrutei", "abler", "taqe", "empregare", "ciadetalentos",
  "quickin", "selecty", "trampos",
  // Sistemas internacionais usados por empresas no Brasil
  "linkedin.com", "indeed.com", "greenhouse.io", "greenhouse-mail.io", "lever.co", "myworkday", "smartrecruiters", "teamtailor",
  "oraclecloud.com", "taleo.net", "successfactors", "eightfold.ai", "icims.com", "jobvite.com", "bamboohr.com",
  "recruitee.com", "breezy.hr", "hirevue.com", "fcinterview",
];

/** Busca do Gmail: plataformas de recrutamento ou assuntos típicos de processos. */
export const GMAIL_QUERY =
  `(from:(${SENDERS.join(" OR ")}) OR subject:(candidatura OR "processo seletivo" OR entrevista ` +
  `OR "teste online" OR inscrição OR vaga OR proposta OR recrutamento OR seleção OR application)) -from:me`;

/** Sobe quando o script muda de um jeito que pede para colar de novo. */
export const SCRIPT_VERSION = 3;
/** Conversas lidas por rodada (de 50 em 50): o Apps Script tem 6 minutos por execução. */
export const MAX_THREADS = 500;
/**
 * Ids já enviados que o script guarda. Cada propriedade do Apps Script aceita
 * até 9 KB, e um id ocupa cerca de 19 caracteres: 400 cabem com folga e
 * cobrem a janela de 2 dias. Reenviar um id esquecido não duplica nada.
 */
export const MAX_SENT_IDS = 400;

export const DEFAULT_REPORT_HOUR = 7;

export function buildAppsScript({
  site,
  token,
  reportHour = DEFAULT_REPORT_HOUR,
}: {
  site: string;
  token: string;
  reportHour?: number | null;
}): string {
  return `/**
 * Rastreador de candidaturas (versão ${SCRIPT_VERSION})
 * - Envia e-mails de processos seletivos para o app (a cada 10 minutos).
 * - Manda um resumo diário para o seu Gmail.
 *
 * Como usar:
 * 1. Clique em "Executar" com a função "configurar" selecionada (só uma vez).
 * 2. Autorize o acesso ao Gmail quando o Google pedir.
 */

const CONFIG = {
  site: ${JSON.stringify(site)},
  token: ${JSON.stringify(token)},
  // Hora do resumo diário (0 a 23). Use null para não receber o resumo.
  horaDoResumo: ${reportHour === null ? "null" : String(reportHour)},
  versao: ${SCRIPT_VERSION},
};

const BUSCA = ${JSON.stringify(GMAIL_QUERY)};
const MAX_CONVERSAS = ${MAX_THREADS};
const MAX_ENVIADOS = ${MAX_SENT_IDS};

/** Rode uma vez: agenda as tarefas e importa os e-mails dos últimos 14 dias. */
function configurar() {
  desligar();
  ScriptApp.newTrigger("verificarEmails").timeBased().everyMinutes(10).create();
  if (CONFIG.horaDoResumo !== null) {
    ScriptApp.newTrigger("enviarResumo").timeBased().everyDays(1).atHour(CONFIG.horaDoResumo).create();
  }
  verificarEmails(14);
}

/** Pergunta ao app o que procurar: melhorias na busca chegam sem colar o script de novo. */
function buscaAtual() {
  const resposta = UrlFetchApp.fetch(CONFIG.site + "/api/inbox/busca?v=" + CONFIG.versao, {
    headers: { Authorization: "Bearer " + CONFIG.token },
    muteHttpExceptions: true,
  });
  if (resposta.getResponseCode() === 401) {
    console.log("Token inválido: gere um novo script no app e cole aqui.");
    return null;
  }
  try {
    return JSON.parse(resposta.getContentText()).busca || BUSCA;
  } catch (erro) {
    return BUSCA;
  }
}

/** Conta ao app como foi a rodada: a página Conexões mostra se o script parou ou deu erro. */
function registrar(erro) {
  try {
    UrlFetchApp.fetch(CONFIG.site + "/api/inbox/heartbeat", {
      method: "post",
      contentType: "application/json",
      headers: { Authorization: "Bearer " + CONFIG.token },
      payload: JSON.stringify({ erro: erro ? String(erro).slice(0, 500) : null, versao: CONFIG.versao }),
      muteHttpExceptions: true,
    });
  } catch (falha) {
    console.log("Não deu para avisar o app: " + falha);
  }
}

/** Todas as conversas da busca, de 50 em 50 (o Gmail devolve no máximo 50 por vez). */
function buscarConversas(consulta) {
  const conversas = [];
  for (let inicio = 0; inicio < MAX_CONVERSAS; inicio += 50) {
    const pagina = GmailApp.search(consulta, inicio, 50);
    for (let i = 0; i < pagina.length; i++) conversas.push(pagina[i]);
    if (pagina.length < 50) break;
  }
  return conversas;
}

/** Procura e-mails recentes que combinam com a busca e envia os que ainda não foram enviados. */
function verificarEmails(dias) {
  const busca = buscaAtual();
  if (busca === null) return;
  try {
    enviarNovos(busca, typeof dias === "number" ? dias : 2);
    registrar(null);
  } catch (erro) {
    console.log("Erro: " + erro);
    registrar(erro);
    throw erro;
  }
}

function enviarNovos(busca, janela) {
  const propriedades = PropertiesService.getScriptProperties();
  const enviados = JSON.parse(propriedades.getProperty("enviados") || "[]");
  const conversas = buscarConversas(busca + " newer_than:" + janela + "d");
  const limite = new Date(Date.now() - janela * 24 * 60 * 60 * 1000);

  const mensagens = [];
  conversas.forEach(function (conversa) {
    conversa.getMessages().forEach(function (mensagem) {
      const id = mensagem.getId();
      if (enviados.indexOf(id) !== -1 || mensagem.getDate() < limite) return;
      mensagens.push({
        id: id,
        from: mensagem.getFrom(),
        subject: mensagem.getSubject(),
        date: mensagem.getDate().toISOString(),
        body: mensagem.getPlainBody().slice(0, 8000),
      });
    });
  });

  for (let i = 0; i < mensagens.length; i += 50) {
    const lote = mensagens.slice(i, i + 50);
    const resposta = UrlFetchApp.fetch(CONFIG.site + "/api/inbox/email", {
      method: "post",
      contentType: "application/json",
      headers: { Authorization: "Bearer " + CONFIG.token },
      payload: JSON.stringify({ emails: lote }),
      muteHttpExceptions: true,
    });
    if (resposta.getResponseCode() !== 200) {
      // Guarda o que já foi antes de parar: o resto vai na próxima rodada.
      propriedades.setProperty("enviados", JSON.stringify(enviados.slice(-MAX_ENVIADOS)));
      throw new Error("Erro ao enviar (" + resposta.getResponseCode() + "): " + resposta.getContentText().slice(0, 200));
    }
    lote.forEach(function (mensagem) {
      enviados.push(mensagem.id);
    });
    console.log(resposta.getContentText());
  }
  propriedades.setProperty("enviados", JSON.stringify(enviados.slice(-MAX_ENVIADOS)));
}

/** Busca o resumo do dia no app e manda para o seu próprio Gmail. Pode rodar à mão para testar. */
function enviarResumo() {
  const resposta = UrlFetchApp.fetch(CONFIG.site + "/api/report", {
    method: "post",
    headers: { Authorization: "Bearer " + CONFIG.token },
    muteHttpExceptions: true,
  });
  if (resposta.getResponseCode() !== 200) {
    console.log("Erro ao buscar o resumo (" + resposta.getResponseCode() + "): " + resposta.getContentText());
    return;
  }
  const resumo = JSON.parse(resposta.getContentText());
  MailApp.sendEmail({
    to: Session.getEffectiveUser().getEmail(),
    subject: resumo.assunto,
    htmlBody: resumo.html,
    body: resumo.texto,
    name: "Rastreador de candidaturas",
  });
  console.log("Resumo enviado: " + resumo.assunto);
}

/** Para desligar tudo: remove os agendamentos. */
function desligar() {
  ScriptApp.getProjectTriggers().forEach(function (gatilho) {
    ScriptApp.deleteTrigger(gatilho);
  });
}
`;
}
