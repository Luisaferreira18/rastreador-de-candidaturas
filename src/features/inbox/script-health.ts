/**
 * Como está o script do Google, pelo que ele contou ao app. Ele roda a cada
 * 10 minutos: mais de uma hora sem notícia quer dizer que parou (agendamento
 * apagado, autorização revogada ou cota do Google esgotada).
 */

import { SCRIPT_VERSION } from "./apps-script";

export const STOPPED_AFTER_MS = 60 * 60 * 1000;

export type ScriptSettings = {
  hasToken: boolean;
  lastContactAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
  scriptVersion: number | null;
};

export type ScriptHealth =
  | { state: "sem-script" }
  /** Gerado, mas ainda não rodou nenhuma vez. */
  | { state: "nunca-rodou" }
  | { state: "parado"; lastContactAt: string }
  | { state: "erro"; lastContactAt: string; error: string }
  | { state: "ok"; lastContactAt: string; outdated: boolean };

export function scriptHealth(settings: ScriptSettings, now: Date = new Date()): ScriptHealth {
  if (!settings.hasToken) return { state: "sem-script" };
  if (!settings.lastContactAt) return { state: "nunca-rodou" };
  if (now.getTime() - new Date(settings.lastContactAt).getTime() > STOPPED_AFTER_MS) {
    return { state: "parado", lastContactAt: settings.lastContactAt };
  }
  if (settings.lastError) return { state: "erro", lastContactAt: settings.lastContactAt, error: settings.lastError };
  // Scripts colados antes do registro de rodadas não mandam a versão.
  const outdated = (settings.scriptVersion ?? 0) < SCRIPT_VERSION;
  return { state: "ok", lastContactAt: settings.lastContactAt, outdated };
}
