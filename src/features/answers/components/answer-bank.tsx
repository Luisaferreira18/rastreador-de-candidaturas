"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { fieldA11y, FormField } from "@/components/form-field";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { deleteAnswer, saveAnswer } from "../actions";
import { answerFormSchema, unansweredQuestions, type AnswerFormValues, type FormAnswer } from "../answers";
import { CopyAnswerButton } from "./copy-answer-button";

/** O que está aberto para escrever: uma resposta guardada ou uma nova (com a pergunta já preenchida ou não). */
type Editing = { id: string } | { id: null; question: string; hint?: string };

export function AnswerBank({ answers }: { answers: FormAnswer[] }) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<FormAnswer | null>(null);
  const [busy, startBusy] = useTransition();
  const suggestions = unansweredQuestions(answers);
  const close = () => setEditing(null);

  function handleDelete(answer: FormAnswer) {
    startBusy(async () => {
      const result = await deleteAnswer(answer.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setDeleting(null);
      toast.success("Resposta excluída.");
    });
  }

  return (
    <div className="space-y-6">
      {answers.length > 0 && (
        <ul className="space-y-3" aria-label="Suas respostas">
          {answers.map((item) => (
            <li key={item.id}>
              <Card>
                <CardContent>
                  {editing?.id === item.id ? (
                    <AnswerForm id={item.id} question={item.question} answer={item.answer} onClose={close} />
                  ) : (
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <h2 className="text-sm font-medium break-words">{item.question}</h2>
                        <p className="text-sm break-words whitespace-pre-wrap text-muted-foreground">{item.answer}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <CopyAnswerButton question={item.question} text={item.answer} />
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Editar: ${item.question}`}
                          onClick={() => setEditing({ id: item.id })}
                        >
                          <Pencil />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Excluir: ${item.question}`}
                          onClick={() => setDeleting(item)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {editing?.id === null ? (
        <Card>
          <CardContent>
            <AnswerForm key={editing.question} id={null} question={editing.question} answer="" hint={editing.hint} onClose={close} />
          </CardContent>
        </Card>
      ) : (
        <section className="space-y-3" aria-labelledby="perguntas-comuns">
          <h2 id="perguntas-comuns" className="text-sm font-medium">
            {suggestions.length > 0 ? "Perguntas comuns que você ainda não respondeu" : "Outra pergunta"}
          </h2>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((item) => (
              <Button key={item.question} variant="outline" size="sm" onClick={() => setEditing({ id: null, ...item })}>
                <Plus /> {item.question}
              </Button>
            ))}
            <Button variant="outline" size="sm" onClick={() => setEditing({ id: null, question: "" })}>
              <Plus /> Escrever outra pergunta
            </Button>
          </div>
        </section>
      )}

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir esta resposta?</AlertDialogTitle>
            <AlertDialogDescription>{deleting?.question}. Não dá para desfazer.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={busy}
              onClick={(event) => {
                event.preventDefault();
                if (deleting) handleDelete(deleting);
              }}
            >
              {busy && <Loader2 className="animate-spin" />}
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function AnswerForm({
  id,
  question,
  answer,
  hint,
  onClose,
}: {
  id: string | null;
  question: string;
  answer: string;
  hint?: string;
  onClose: () => void;
}) {
  const [saving, startSaving] = useTransition();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<AnswerFormValues>({ resolver: zodResolver(answerFormSchema), defaultValues: { question, answer } });

  const onSubmit = handleSubmit((values) => {
    startSaving(async () => {
      const result = await saveAnswer(id, values);
      if (!result.ok) {
        for (const field of ["question", "answer"] as const) {
          const message = result.fieldErrors?.[field];
          if (message) setError(field, { message });
        }
        toast.error(result.error);
        return;
      }
      toast.success("Resposta salva.");
      onClose();
    });
  });

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <FormField id="resposta-pergunta" label="Pergunta" error={errors.question?.message}>
        <Input
          {...register("question")}
          {...fieldA11y("resposta-pergunta", errors.question?.message)}
          autoFocus={question === ""}
          disabled={saving}
        />
      </FormField>
      <FormField
        id="resposta-texto"
        label="Resposta"
        error={errors.answer?.message}
        hint="Escreva {empresa} e {cargo} onde quiser: ao copiar pela candidatura, o app troca pelos dados da vaga."
      >
        <Textarea
          {...register("answer")}
          {...fieldA11y("resposta-texto", errors.answer?.message)}
          placeholder={hint}
          rows={4}
          autoFocus={question !== ""}
          disabled={saving}
        />
      </FormField>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saving}>
          {saving && <Loader2 className="animate-spin" />} Salvar resposta
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={saving}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
