"use client";

import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SURFACE_POWERS } from "@/features/valuations/engine/config";

/** Power n of the surface factor: 3, 6, 9 or 12. A stored value outside them stays visible until it is changed. */
export function SurfacePowerSelect(props: { id: string; size?: "sm"; value: number; onChange: (power: number) => void }) {
  const known = (SURFACE_POWERS as readonly number[]).includes(props.value);
  return (
    <NativeSelect id={props.id} size={props.size} className="w-full" value={String(props.value)} onChange={(event) => props.onChange(Number(event.target.value))}>
      {known ? null : <NativeSelectOption value={String(props.value)}>{props.value} (elige 3, 6, 9 o 12)</NativeSelectOption>}
      {SURFACE_POWERS.map((power) => <NativeSelectOption key={power} value={String(power)}>{power}</NativeSelectOption>)}
    </NativeSelect>
  );
}
