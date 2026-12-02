"use client";

import { useState } from "react";
import { Sigma } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { Block } from "@/features/valuations/model";
import { METHOD_TEMPLATES } from "@/features/valuations/services/method-templates";
import { newId } from "../workspace/model/content-factories";

/** «Método»: an alternative method with its formula and its tables, ready to fill in (video 9.2, 6:46). */
export function AddMethodMenu({ readOnly, onAdd }: { readOnly: boolean; onAdd: (block: Block) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button type="button" size="sm" variant="outline" disabled={readOnly} title="Agregar un método con su fórmula y sus tablas, para llenarlo" data-add-method="">
            <Sigma data-icon="inline-start" />
            Método
          </Button>
        }
      />
      <PopoverContent align="end" className="w-80 p-2">
        <div className="flex flex-col gap-1">
          <p className="px-2 py-1 text-xs text-muted-foreground">Se agrega como un bloque tuyo, con su fórmula, sus tablas y su valor: todo se edita, se oculta o se borra.</p>
          {METHOD_TEMPLATES.map((method) => (
            <Button
              key={method.key}
              type="button"
              size="sm"
              variant="ghost"
              className="h-auto justify-start py-2 text-left text-sm whitespace-normal"
              onClick={() => {
                setOpen(false);
                onAdd(method.build(newId));
              }}
            >
              {method.name}
            </Button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
