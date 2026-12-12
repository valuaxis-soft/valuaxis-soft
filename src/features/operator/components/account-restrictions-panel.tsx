"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { SUSPENSION_CAUSE_LABELS, isIdentityCheck, type SuspensionCause } from "@/features/account/standing/account-standing-rules";
import type { AccountLogEntry, AccountRestrictionEntry } from "@/features/account/standing/account-standing.service";
import { api } from "@/lib/api-client";

const dateFormatter = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Mexico_City" });
const when = (iso: string | null) => (iso ? dateFormatter.format(new Date(iso)) : "—");

const END_LABELS: Record<string, string> = {
  REACTIVACION: "reactivada",
  ACLARADA: "aclarada",
  ACTIVIDAD: "volvió a crear avalúos",
  TERMINACION: "pasó a terminada",
};

const LOG_LABELS: Record<AccountLogEntry["tipo"], string> = {
  SOLICITUD_REACTIVACION: "Pidió la reactivación",
  ENTREGA: "Entrega",
  VERIFICACION_IDENTIDAD: "Identidad verificada",
  REACTIVACION_USUARIO: "La reactivó la persona",
  DEVOLUCION: "Devolución",
  TERMINACION: "Terminación",
};

function kindLabel(entry: AccountRestrictionEntry) {
  if (entry.kind === "BAJA") return entry.origin === "CORREO" ? "Baja (por correo)" : "Baja";
  if (entry.kind === "INACTIVIDAD") return "Inactividad";
  const cause = entry.cause ? SUSPENSION_CAUSE_LABELS[entry.cause] : "Otra causa";
  return entry.kind === "TERMINACION" ? `Terminación: ${cause}` : cause;
}

/** The state of Terms 14.1 the row puts the account in, or where its notice stands. */
function statusOf(entry: AccountRestrictionEntry): { label: string; tone: "default" | "secondary" | "destructive" | "outline" } {
  if (entry.endedAt) return { label: `Cerrada: ${END_LABELS[entry.endReason ?? ""] ?? "cerrada"}`, tone: "outline" };
  if (entry.startedAt) return { label: entry.stateLabel, tone: "destructive" };
  if (entry.kind === "INACTIVIDAD") return { label: "Aviso de inactividad enviado", tone: "secondary" };
  const open = !entry.deadlinePassed;
  return { label: open ? "Aviso enviado; corre el plazo" : "Plazo vencido; por aplicar", tone: "secondary" };
}

type Pending = { id: string; action: "entrega" | "terminar" | "reactivar" | "levantar"; text: string; requestedOn: string };

const PENDING_COPY: Record<Pending["action"], { label: string; placeholder: string; confirm: string; done: string; required: boolean }> = {
  entrega: {
    label: "Qué se entregó y por qué medio",
    placeholder: "Reportes y memorias de los folios…, enviados por correo",
    confirm: "Registrar entrega",
    done: "Entrega registrada.",
    required: true,
  },
  terminar: {
    label: "Detalle que se le comunica (opcional)",
    placeholder: "Se mantiene la causa de la suspensión",
    confirm: "Terminar la cuenta",
    done: "Cuenta terminada; se envió el aviso con los diez días para descargar.",
    required: false,
  },
  reactivar: {
    label: "Nota (opcional)",
    placeholder: "Lo pidió respondiendo al aviso",
    confirm: "Reactivar",
    done: "Cuenta reactivada con su saldo intacto; se avisó por correo.",
    required: false,
  },
  levantar: {
    label: "Cómo se verificó o aclaró (opcional)",
    placeholder: "Identificación oficial cotejada por videollamada",
    confirm: "Levantar",
    done: "Levantada; se avisó por correo.",
    required: false,
  },
};

const today = () => new Date().toISOString().slice(0, 10);

/**
 * The operator's view of the account states (docs/CUENTAS.md): record a
 * closure asked for by email, notice a suspension with its cause, apply it
 * after the five business days, write down the answer and the deliveries,
 * reactivate or lift, and terminate after a suspension. Each row shows its
 * records (Terms 14.1–14.4).
 */
export function AccountRestrictionsPanel({ entries }: { entries: AccountRestrictionEntry[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [closureEmail, setClosureEmail] = useState("");
  const [notice, setNotice] = useState({ email: "", cause: "PRESTAMO" as SuspensionCause, detail: "", urgent: false });
  const [pending, setPending] = useState<Pending | null>(null);
  const [answering, setAnswering] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");

  const act = async (key: string, input: Record<string, unknown>, done: string) => {
    setBusy(key);
    try {
      await api.operatorAccounts.act(input);
      toast.success(done);
      router.refresh();
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo completar la acción.");
      return false;
    } finally {
      setBusy(null);
    }
  };

  const submitClosure = async (event: FormEvent) => {
    event.preventDefault();
    if (await act("closure", { action: "baja-por-correo", email: closureEmail }, "Baja registrada; se envió el correo con sus efectos.")) setClosureEmail("");
  };

  const submitNotice = async (event: FormEvent) => {
    event.preventDefault();
    const now = notice.urgent || isIdentityCheck(notice.cause);
    const sent = await act(
      "notice",
      { action: "aviso", ...notice },
      now ? "Cuenta sin acceso desde ahora; se envió el aviso con la causa." : "Aviso enviado con la causa y el plazo de cinco días hábiles.",
    );
    if (sent) setNotice({ email: "", cause: "PRESTAMO", detail: "", urgent: false });
  };

  const confirmPending = async () => {
    if (!pending) return;
    const copy = PENDING_COPY[pending.action];
    const text = pending.text.trim();
    const input =
      pending.action === "entrega"
        ? { action: "entrega", id: pending.id, detail: text }
        : pending.action === "terminar"
          ? { action: "terminar", id: pending.id, ...(text ? { detail: text } : {}) }
          : pending.action === "reactivar"
            ? {
                action: "reactivar",
                id: pending.id,
                ...(text ? { note: text } : {}),
                ...(pending.requestedOn ? { requestedAt: new Date(`${pending.requestedOn}T12:00:00-06:00`).toISOString() } : {}),
              }
            : { action: "levantar", id: pending.id, ...(text ? { note: text } : {}) };
    if (await act(pending.id, input, copy.done)) setPending(null);
  };

  const ask = (id: string, action: Pending["action"]) => setPending({ id, action, text: "", requestedOn: today() });

  return (
    <div className="grid gap-6">
      <div className="grid gap-4 lg:grid-cols-2">
        <form onSubmit={submitClosure} className="grid content-start gap-3 rounded-2xl border border-border bg-card p-4" data-closure-by-email="">
          <h2 className="font-medium">Baja pedida por correo</h2>
          <p className="text-sm text-muted-foreground">
            La persona escribió para darse de baja (Términos, sección 14.3). Se registra igual que con el botón: fecha y hora, acceso bloqueado y
            correo con los efectos. El saldo no cambia, y la persona puede reactivarla sola al iniciar sesión.
          </p>
          <label className="grid gap-1.5 text-sm font-medium">
            Correo de la cuenta
            <Input type="email" required autoComplete="off" value={closureEmail} onChange={(event) => setClosureEmail(event.target.value)} />
          </label>
          <Button type="submit" variant="destructive" disabled={busy !== null} className="justify-self-start">
            Registrar la baja
          </Button>
        </form>

        <form onSubmit={submitNotice} className="grid content-start gap-3 rounded-2xl border border-border bg-card p-4" data-suspension-notice="">
          <h2 className="font-medium">Aviso de suspensión</h2>
          <p className="text-sm text-muted-foreground">
            Se manda el aviso con la causa y cinco días hábiles para aclarar (Términos, sección 14.2). En casos urgentes de seguridad o uso ilícito,
            la suspensión empieza al avisar. Suspendida, la cuenta no tiene acceso; la persona puede pedir por correo sus reportes y memorias
            concluidos, que se le entregan en cinco días hábiles. La suplantación bloquea el acceso desde el aviso. Nunca extingue el saldo.
          </p>
          <label className="grid gap-1.5 text-sm font-medium">
            Correo de la cuenta
            <Input type="email" required autoComplete="off" value={notice.email} onChange={(event) => setNotice({ ...notice, email: event.target.value })} />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Causa
            <NativeSelect
              value={notice.cause}
              onChange={(event) => setNotice({ ...notice, cause: event.target.value as SuspensionCause })}
              className="w-full"
            >
              {(Object.keys(SUSPENSION_CAUSE_LABELS) as SuspensionCause[]).map((cause) => (
                <NativeSelectOption key={cause} value={cause}>
                  {SUSPENSION_CAUSE_LABELS[cause]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Detalle que se le comunica
            <Textarea maxLength={2000} rows={3} value={notice.detail} onChange={(event) => setNotice({ ...notice, detail: event.target.value })} />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={notice.urgent} onChange={(event) => setNotice({ ...notice, urgent: event.target.checked })} />
            Urgente: suspender desde ahora
          </label>
          <Button type="submit" disabled={busy !== null} className="justify-self-start">
            {isIdentityCheck(notice.cause) ? "Bloquear y avisar" : notice.urgent ? "Suspender y avisar" : "Enviar el aviso"}
          </Button>
        </form>
      </div>

      <section aria-label="Bajas y suspensiones" className="grid gap-3 rounded-2xl border border-border bg-card p-3 sm:p-5">
        {entries.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
            Todavía no hay bajas, avisos ni suspensiones.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Persona</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Solicitud o aviso</TableHead>
                <TableHead>Plazo</TableHead>
                <TableHead>Inicio</TableHead>
                <TableHead>Fin</TableHead>
                <TableHead>Respuesta</TableHead>
                <TableHead className="text-right">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((entry) => {
                const status = statusOf(entry);
                const { deadlinePassed } = entry;
                return (
                  <TableRow key={entry.id} data-restriction={entry.kind}>
                    <TableCell>
                      <div className="font-medium">{entry.person.name}</div>
                      <div className="text-xs text-muted-foreground">{entry.person.email}</div>
                    </TableCell>
                    <TableCell>
                      <div>{kindLabel(entry)}</div>
                      {entry.detail ? <div className="max-w-56 text-xs text-muted-foreground">{entry.detail}</div> : null}
                      {entry.urgent ? <div className="text-xs text-muted-foreground">Urgente</div> : null}
                      {entry.log.length ? (
                        <ul className="mt-1 grid max-w-64 gap-0.5 text-xs text-muted-foreground" data-restriction-log="">
                          {entry.log.map((step, index) => (
                            <li key={index}>
                              <span className="font-medium text-foreground">{LOG_LABELS[step.tipo] ?? step.tipo}</span> · <span className="tabular-nums">{when(step.fecha)}</span>
                              {step.monto ? <span className="tabular-nums"> · ${step.monto}</span> : null}
                              {step.referencia ? <span> · {step.referencia}</span> : null}
                              {step.detalle ? <span> · {step.detalle}</span> : null}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <Badge variant={status.tone}>{status.label}</Badge>
                    </TableCell>
                    <TableCell className="tabular-nums whitespace-nowrap">{when(entry.noticedAt ?? entry.requestedAt)}</TableCell>
                    <TableCell className="tabular-nums whitespace-nowrap text-xs">
                      {entry.kind === "BAJA" ? (
                        <span title="Respuesta a la solicitud de cancelación de datos (Aviso de privacidad integral, sección 7.3)">Respuesta ARCO: {when(entry.arcoAnswerDue)}</span>
                      ) : entry.kind === "TERMINACION" ? (
                        <span>Descarga hasta: {when(entry.downloadUntil)}</span>
                      ) : (
                        when(entry.deadline)
                      )}
                    </TableCell>
                    <TableCell className="tabular-nums whitespace-nowrap">{when(entry.startedAt)}</TableCell>
                    <TableCell className="tabular-nums whitespace-nowrap">{when(entry.endedAt)}</TableCell>
                    <TableCell className="max-w-64 text-xs">
                      {entry.response ? (
                        <>
                          <div>{entry.response}</div>
                          <div className="text-muted-foreground">{when(entry.respondedAt)}</div>
                        </>
                      ) : answering === entry.id ? (
                        <div className="grid gap-2">
                          <Textarea rows={3} maxLength={2000} value={answer} onChange={(event) => setAnswer(event.target.value)} aria-label="Respuesta de la persona" />
                          <div className="flex gap-2">
                            <Button
                              type="button"
                              size="sm"
                              disabled={busy !== null || !answer.trim()}
                              onClick={async () => {
                                if (await act(entry.id, { action: "respuesta", id: entry.id, response: answer }, "Respuesta registrada.")) {
                                  setAnswering(null);
                                  setAnswer("");
                                }
                              }}
                            >
                              Guardar
                            </Button>
                            <Button type="button" size="sm" variant="ghost" onClick={() => setAnswering(null)}>
                              Cancelar
                            </Button>
                          </div>
                        </div>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {entry.endedAt || entry.kind === "TERMINACION" ? null : pending?.id === entry.id ? (
                        <div className="ml-auto grid w-64 gap-2 text-left whitespace-normal" data-pending-action={pending.action}>
                          <label className="grid gap-1 text-xs font-medium">
                            {PENDING_COPY[pending.action].label}
                            <Textarea
                              rows={2}
                              maxLength={2000}
                              autoComplete="off"
                              placeholder={PENDING_COPY[pending.action].placeholder}
                              value={pending.text}
                              onChange={(event) => setPending({ ...pending, text: event.target.value })}
                            />
                          </label>
                          {pending.action === "reactivar" && entry.kind === "INACTIVIDAD" ? (
                            <label className="grid gap-1 text-xs font-medium">
                              Día en que la pidió por correo
                              <Input type="date" autoComplete="off" value={pending.requestedOn} onChange={(event) => setPending({ ...pending, requestedOn: event.target.value })} />
                            </label>
                          ) : null}
                          {pending.action === "terminar" ? (
                            <p className="text-xs text-muted-foreground">
                              No se recupera. Tendrá diez días naturales para descargar, y lo pagado no usado se devuelve en Stripe y se registra con
                              «pnpm accounts:termination-refund».
                            </p>
                          ) : null}
                          <div className="flex justify-end gap-2">
                            <Button type="button" size="sm" variant="ghost" onClick={() => setPending(null)}>
                              Cancelar
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant={pending.action === "terminar" ? "destructive" : "default"}
                              disabled={busy !== null || (PENDING_COPY[pending.action].required && !pending.text.trim())}
                              onClick={() => void confirmPending()}
                            >
                              {PENDING_COPY[pending.action].confirm}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap justify-end gap-2">
                          {entry.kind === "OTRA" && !entry.startedAt ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              disabled={busy !== null || !deadlinePassed}
                              title={deadlinePassed ? undefined : "Todavía corre el plazo para aclarar"}
                              onClick={() => void act(entry.id, { action: "aplicar", id: entry.id }, "Suspensión aplicada; se avisó por correo.")}
                            >
                              Aplicar suspensión
                            </Button>
                          ) : null}
                          {entry.kind === "OTRA" && !entry.response && answering !== entry.id ? (
                            <Button type="button" size="sm" variant="outline" disabled={busy !== null} onClick={() => { setAnswering(entry.id); setAnswer(""); }}>
                              Registrar respuesta
                            </Button>
                          ) : null}
                          {entry.kind === "OTRA" && entry.startedAt && entry.state === "SUSPENDIDA" ? (
                            <Button type="button" size="sm" variant="outline" disabled={busy !== null} onClick={() => ask(entry.id, "entrega")}>
                              Registrar entrega
                            </Button>
                          ) : null}
                          {entry.kind === "OTRA" && entry.startedAt ? (
                            <Button type="button" size="sm" variant="destructive" disabled={busy !== null} data-terminate="" onClick={() => ask(entry.id, "terminar")}>
                              Terminar
                            </Button>
                          ) : null}
                          {entry.kind === "OTRA" ? (
                            entry.startedAt ? (
                              <Button type="button" size="sm" variant="outline" disabled={busy !== null} onClick={() => ask(entry.id, "levantar")}>
                                {entry.state === "BLOQUEADA" ? "Identidad verificada" : "Levantar"}
                              </Button>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busy !== null}
                                onClick={() => void act(entry.id, { action: "levantar", id: entry.id }, "Aviso retirado.")}
                              >
                                Retirar aviso
                              </Button>
                            )
                          ) : (
                            <Button type="button" size="sm" disabled={busy !== null} data-reactivate="" onClick={() => ask(entry.id, "reactivar")}>
                              Reactivar
                            </Button>
                          )}
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
