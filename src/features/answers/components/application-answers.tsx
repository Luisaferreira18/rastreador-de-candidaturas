import { MessageSquareText } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fillAnswer } from "../answers";
import { listAnswers } from "../queries";
import { CopyAnswerButton } from "./copy-answer-button";

/** As respostas da pessoa, já com a empresa e o cargo desta candidatura. */
export async function ApplicationAnswers({ company, role }: { company: string; role: string }) {
  const answers = await listAnswers();
  return (
    <Card id="respostas">
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2 text-sm">
          <MessageSquareText className="size-4 text-muted-foreground" /> Respostas para o formulário
        </CardTitle>
        <Button variant="ghost" size="xs" asChild>
          <Link href="/respostas">{answers.length > 0 ? "Editar respostas" : "Criar respostas"}</Link>
        </Button>
      </CardHeader>
      <CardContent>
        {answers.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Guarde uma vez as respostas que todo formulário pede (pretensão, disponibilidade, inglês) e copie daqui.
          </p>
        ) : (
          <ul className="divide-y">
            {answers.map((item) => {
              const text = fillAnswer(item.answer, { company, role });
              return (
                <li key={item.id} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="text-sm break-words">{item.question}</p>
                    <p className="line-clamp-2 text-xs break-words text-muted-foreground">{text}</p>
                  </div>
                  <CopyAnswerButton question={item.question} text={text} />
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
