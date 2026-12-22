"use client";

import { BadgeCheck, ExternalLink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import {
  ACADEMIC_LEVELS,
  ACADEMIC_LEVEL_LABELS,
  ACCREDITATION_REJECTION_REASONS,
  gradeProblem,
  looksLikeValuationProgram,
  type AcademicLevel,
  type AccreditationStatus,
} from "@/features/accreditation/accreditation-rules";
import type { OperatorAccreditationView } from "@/features/accreditation/accreditation.service";
import { api } from "@/lib/api-client";

const dateFormatter = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Mexico_City" });
const when = (iso: string) => dateFormatter.format(new Date(iso));

const STATUS: Record<AccreditationStatus, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  NO_ACREDITADO: { label: "No ha subido constancia", variant: "outline" },
  EN_REVISION: { label: "En revisión", variant: "secondary" },
  ACREDITADO: { label: "Acreditado", variant: "default" },
  RECHAZADO: { label: "Rechazado", variant: "destructive" },
};

/** The reason that matches a grade that does not take the notice away. */
const NOT_IN_VALUATION = ACCREDITATION_REJECTION_REASONS[2];

/**
 * «Acreditación profesional» of one person, for the operator
 * (docs/ACREDITACION.md): the state of the request and, while it is in
 * review, the SEP link to check it and the decision. Approving records the
 * level and the program; only a specialty, master's or doctorate in
 * valuation approves (the same rule as the script and the server). An
 * accreditation can be revoked, with confirmation.
 */
export function UserAccreditationPanel({ userPublicId, userName, accreditation }: { userPublicId: string; userName: string; accreditation: OperatorAccreditationView }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [level, setLevel] = useState<AcademicLevel | "">("");
  const [program, setProgram] = useState("");
  const [valuationOverride, setValuationOverride] = useState<boolean | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [revokeReason, setRevokeReason] = useState("");
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  const status = accreditation.status;
  const valuationProgram = valuationOverride ?? looksLikeValuationProgram(program);
  const problem = level ? gradeProblem({ level, valuationProgram }) : null;
  const approveValid = Boolean(level) && Boolean(program.trim()) && !problem;

  const act = async (key: string, input: Record<string, unknown>, done: string) => {
    setBusy(key);
    try {
      await api.operatorAccreditation.act(userPublicId, input);
      toast.success(done);
      router.refresh();
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo registrar la decisión.");
      return false;
    } finally {
      setBusy(null);
    }
  };

  const approve = async (event: FormEvent) => {
    event.preventDefault();
    if (!approveValid) return;
    await act(
      "approve",
      { action: "aprobar", level, program: program.trim(), valuationProgram },
      `Acreditación aprobada. ${userName} ya no lleva el aviso en sus documentos y le llegó la notificación.`,
    );
  };

  const reject = async (event: FormEvent) => {
    event.preventDefault();
    if (!rejectReason.trim()) return;
    await act("reject", { action: "rechazar", reason: rejectReason.trim() }, `Solicitud rechazada. ${userName} recibió la notificación con el motivo y puede volver a subirla.`);
  };

  const revoke = async () => {
    if (await act("revoke", { action: "revocar", reason: revokeReason.trim() }, "Acreditación revocada: sus documentos vuelven a llevar el aviso.")) {
      setRevokeReason("");
      setConfirmRevoke(false);
    }
  };

  return (
    <section id="acreditacion" aria-label="Acreditación profesional" className="grid scroll-mt-24 gap-4 rounded-2xl border border-border bg-card p-4" data-accreditation-panel={status}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 font-medium">
          <BadgeCheck className="size-4 text-primary" aria-hidden="true" />
          Acreditación profesional
        </h2>
        <Badge variant={STATUS[status].variant}>{STATUS[status].label}</Badge>
      </div>

      <dl className="grid gap-x-6 gap-y-1 text-sm text-muted-foreground sm:grid-cols-2 lg:grid-cols-3">
        {accreditation.folio ? <Item label="Folio de la constancia" value={accreditation.folio} /> : null}
        {accreditation.requestedAt ? <Item label="Enviada el" value={when(accreditation.requestedAt)} /> : null}
        {accreditation.grade ? (
          <Item
            label="Grado"
            value={`${ACADEMIC_LEVEL_LABELS[accreditation.grade.level]}${accreditation.grade.program ? ` · ${accreditation.grade.program}` : ""}`}
          />
        ) : null}
        {status !== "EN_REVISION" && accreditation.verifiedAt ? (
          <Item label={status === "ACREDITADO" ? "Acreditada el" : "Resuelta el"} value={when(accreditation.verifiedAt)} />
        ) : null}
        {status !== "EN_REVISION" && accreditation.resolvedBy ? <Item label="Resolvió" value={accreditation.resolvedBy} /> : null}
        {status === "RECHAZADO" && accreditation.reason ? <Item label="Motivo" value={accreditation.reason} /> : null}
      </dl>

      {status === "NO_ACREDITADO" ? (
        <p className="text-sm text-muted-foreground">No ha subido su constancia: no hay nada que revisar.</p>
      ) : null}
      {status === "RECHAZADO" ? (
        <p className="text-sm text-muted-foreground">Si vuelve a subir su constancia, la solicitud aparecerá aquí en revisión.</p>
      ) : null}
      {status === "ACREDITADO" && accreditation.levelPending ? (
        <p className="rounded-lg bg-muted px-3 py-2 text-sm">
          Se acreditó antes de que se registrara el grado: su nivel está pendiente de confirmar (<code>pnpm accreditation:review confirmar-nivel</code>).
        </p>
      ) : null}

      {status === "EN_REVISION" ? (
        <>
          <div className="grid gap-2 rounded-xl bg-primary/5 px-4 py-3 text-sm" data-sep-instructions="">
            <p className="font-medium">Cómo revisarla</p>
            <ol className="grid list-decimal gap-1 pl-5">
              <li>Abre «Verificar en la SEP» (resuelve su captcha si te lo pide) y revisa que la constancia diga «Vigente».</li>
              <li>Compara el nombre que muestra la SEP con el de la cuenta: {userName || "sin nombre"}.</li>
              <li>
                La constancia no dice el grado: búscalo por nombre y apellidos en{" "}
                <a href="https://cedulaprofesional.sep.gob.mx/" target="_blank" rel="noreferrer" className="font-medium text-primary underline-offset-4 hover:underline">
                  la consulta de cédulas de la SEP
                </a>{" "}
                y anota el nivel y el programa más alto en valuación.
              </li>
              <li>Solo una especialidad, maestría o doctorado en valuación se aprueba; lo demás se rechaza con su motivo.</li>
            </ol>
            {accreditation.verificationUrl ? (
              <a
                href={accreditation.verificationUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 justify-self-start font-medium text-primary underline-offset-4 hover:underline"
                data-sep-link=""
              >
                Verificar en la SEP
                <ExternalLink className="size-4" aria-hidden="true" />
                <span className="sr-only">(se abre en otra pestaña)</span>
              </a>
            ) : (
              <p className="text-muted-foreground">La solicitud no tiene enlace de la SEP.</p>
            )}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <form onSubmit={approve} className="grid content-start gap-3 rounded-xl border border-border p-4" data-approve-form="">
              <h3 className="font-medium">Aprobar</h3>
              <label className="grid gap-1.5 text-sm font-medium">
                Nivel de la cédula
                <NativeSelect value={level} onChange={(event) => setLevel(event.target.value as AcademicLevel | "")} className="w-full">
                  <NativeSelectOption value="">Elige el nivel…</NativeSelectOption>
                  {ACADEMIC_LEVELS.map((item) => (
                    <NativeSelectOption key={item} value={item}>
                      {ACADEMIC_LEVEL_LABELS[item]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </label>
              <label className="grid gap-1.5 text-sm font-medium">
                Programa, como lo dice la SEP
                <Input
                  autoComplete="off"
                  maxLength={300}
                  placeholder="Maestría en Valuación Inmobiliaria"
                  value={program}
                  onChange={(event) => setProgram(event.target.value)}
                />
              </label>
              <label className="flex items-start gap-2 text-sm">
                <Checkbox checked={valuationProgram} onCheckedChange={(checked) => setValuationOverride(checked === true)} className="mt-0.5" />
                <span>
                  El programa es de valuación
                  <span className="block text-xs text-muted-foreground">
                    Se marca solo si el nombre dice «valuación»; corrígelo si el programa es de valuación con otro nombre, o si no lo es.
                  </span>
                </span>
              </label>
              {problem ? (
                <div className="grid gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm" role="alert" data-grade-problem="">
                  <p>{problem} No se puede aprobar: recházala con ese motivo.</p>
                  <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setRejectReason(NOT_IN_VALUATION)}>
                    Usar como motivo de rechazo
                  </Button>
                </div>
              ) : null}
              <Button type="submit" disabled={busy !== null || !approveValid} className="justify-self-start">
                Aprobar acreditación
              </Button>
            </form>

            <form onSubmit={reject} className="grid content-start gap-3 rounded-xl border border-border p-4" data-reject-form="">
              <h3 className="font-medium">Rechazar</h3>
              <div className="grid gap-1.5">
                <span className="text-sm font-medium">Motivos frecuentes</span>
                <div className="flex flex-wrap gap-2">
                  {ACCREDITATION_REJECTION_REASONS.map((item) => (
                    <Button
                      key={item}
                      type="button"
                      variant={rejectReason === item ? "secondary" : "outline"}
                      size="sm"
                      className="h-auto min-h-8 whitespace-normal text-left"
                      aria-pressed={rejectReason === item}
                      onClick={() => setRejectReason(item)}
                    >
                      {item}
                    </Button>
                  ))}
                </div>
              </div>
              <label className="grid gap-1.5 text-sm font-medium">
                Motivo (lo verá la persona)
                <Textarea maxLength={500} rows={3} autoComplete="off" value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} />
              </label>
              <Button type="submit" variant="destructive" disabled={busy !== null || !rejectReason.trim()} className="justify-self-start">
                Rechazar solicitud
              </Button>
            </form>
          </div>
        </>
      ) : null}

      {status === "ACREDITADO" ? (
        <div className="grid gap-3 rounded-xl border border-border p-4" data-revoke-form="">
          <h3 className="font-medium">Revocar la acreditación</h3>
          <p className="text-sm text-muted-foreground">
            Sus documentos vuelven a llevar el aviso «Documento sin validez oficial» y, si vuelve a subir su constancia, la solicitud siempre pasa a revisión.
          </p>
          <label className="grid gap-1.5 text-sm font-medium">
            Motivo (lo verá la persona)
            <Textarea maxLength={500} rows={2} autoComplete="off" value={revokeReason} onChange={(event) => setRevokeReason(event.target.value)} />
          </label>
          <Button type="button" variant="outline" disabled={busy !== null || !revokeReason.trim()} className="justify-self-start" onClick={() => setConfirmRevoke(true)}>
            Revocar acreditación
          </Button>
          <AlertDialog open={confirmRevoke} onOpenChange={setConfirmRevoke}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>¿Revocar la acreditación de {userName || "esta persona"}?</AlertDialogTitle>
                <AlertDialogDescription>
                  Sus dictámenes y memorias vuelven a imprimir el aviso «Documento sin validez oficial». Recibirá una notificación con el motivo: «{revokeReason.trim()}».
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={busy !== null}>Cancelar</AlertDialogCancel>
                <AlertDialogAction type="button" variant="destructive" disabled={busy !== null} onClick={() => void revoke()}>
                  Revocar
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      ) : null}
    </section>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="inline">{label}: </dt>
      <dd className="inline font-medium text-foreground">{value}</dd>
    </div>
  );
}
