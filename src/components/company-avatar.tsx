"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

const PALETTE = [
  "bg-blue-500/12 text-blue-700 dark:text-blue-300",
  "bg-violet-500/12 text-violet-700 dark:text-violet-300",
  "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  "bg-amber-500/12 text-amber-700 dark:text-amber-300",
  "bg-rose-500/12 text-rose-700 dark:text-rose-300",
  "bg-cyan-500/12 text-cyan-700 dark:text-cyan-300",
  "bg-orange-500/12 text-orange-700 dark:text-orange-300",
  "bg-fuchsia-500/12 text-fuchsia-700 dark:text-fuchsia-300",
];

function hash(text: string): number {
  let value = 0;
  for (const char of text) value = (value * 31 + char.charCodeAt(0)) >>> 0;
  return value;
}

/**
 * Logo da empresa quando a fonte informa; se não houver (ou não carregar),
 * um quadradinho com as iniciais, sempre na mesma cor para o mesmo nome.
 */
export function CompanyAvatar({ name, logoUrl, className }: { name: string; logoUrl?: string | null; className?: string }) {
  const [broken, setBroken] = useState(false);
  const base = "inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md text-xs font-semibold";

  if (logoUrl && !broken) {
    return (
      <span aria-hidden className={cn(base, "border bg-white p-0.5", className)}>
        {/* Imagem de outro site, pequena e já pronta: não passa pela otimização do Next. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={logoUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className="size-full object-contain"
          onError={() => setBroken(true)}
        />
      </span>
    );
  }

  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials = ((words[0]?.[0] ?? "?") + (words[1]?.[0] ?? "")).toUpperCase();
  return (
    <span aria-hidden className={cn(base, PALETTE[hash(name.toLowerCase()) % PALETTE.length], className)}>
      {initials}
    </span>
  );
}
