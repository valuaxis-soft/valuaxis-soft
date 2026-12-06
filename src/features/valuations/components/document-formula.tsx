"use client";

/**
 * A formula of the document, set as in a book: MathML, which the browser and
 * the PDF draw without any library, with a letter of our own that has the
 * brackets, roots and fractions of any size (src/app/document-fonts.ts).
 */
import { createElement, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { cn } from "@/lib/utils";
import { formulaLegendLines, formulaScale, readFormula, type FormulaDisplay, type FormulaNode } from "../services/formula-notation";
import { useLayoutInvalidation } from "./document-preview-page";

/** MathML is not among the elements JSX knows. */
const math = (tag: string, attributes: Record<string, unknown> | null, ...children: ReactNode[]) => createElement(tag, attributes, ...children);

const FORMULA_FONT: CSSProperties = { fontFamily: "'Formulas STIX Two', 'STIX Two Math', 'Cambria Math', 'Latin Modern Math', math" };

const NBSP = " ";

function draw(node: FormulaNode, key?: number): ReactNode {
  switch (node.kind) {
    case "row":
      return math("mrow", { key }, ...node.items.map((item, index) => draw(item, index)));
    case "name":
      // One letter is a variable (italic); a word is a name (upright), with its spaces.
      return math([...node.text].length === 1 ? "mi" : "mtext", { key }, node.text.replace(/ /g, NBSP));
    case "number":
      return math("mn", { key }, node.text);
    case "text":
      return math("mtext", { key }, node.text.replace(/ /g, NBSP));
    case "operator":
      return math("mo", { key, ...(node.text === "→" || node.text === "⇒" ? { stretchy: "false", lspace: "0.8em", rspace: "0.8em" } : "([{)]}".includes(node.text) ? { stretchy: "false" } : {}) }, node.text === "→" ? "⟶" : node.text);
    case "space":
      return math("mspace", { key, width: "0.25em" });
    case "place":
      return math("mtext", { key, "data-formula-place": "" }, "□");
    case "fraction":
      return math("mfrac", { key }, draw(node.over), draw(node.under));
    case "script":
      return node.sub && node.sup
        ? math("msubsup", { key }, draw(node.base), draw(node.sub), draw(node.sup))
        : node.sup ? math("msup", { key }, draw(node.base), draw(node.sup)) : math("msub", { key }, draw(node.base), draw(node.sub!));
    case "limits": {
      const operator = math("mo", { largeop: "true", movablelimits: "false" }, node.operator);
      if (node.sub && node.sup) return math("munderover", { key }, operator, draw(node.sub), draw(node.sup));
      if (node.sub) return math("munder", { key }, operator, draw(node.sub));
      if (node.sup) return math("mover", { key }, operator, draw(node.sup));
      return math("mo", { key, largeop: "true" }, node.operator);
    }
    case "root":
      return node.index ? math("mroot", { key }, draw(node.of), draw(node.index)) : math("msqrt", { key }, draw(node.of));
    case "overline":
      return math("mover", { key, accent: "true" }, draw(node.of), math("mo", { stretchy: "true" }, "¯"));
    case "fence":
      return math("mrow", { key },
        math("mo", { fence: "true", stretchy: "true", form: "prefix" }, node.open),
        draw(node.of),
        math("mo", { fence: "true", stretchy: "true", form: "postfix" }, node.close));
  }
}

/** The formula alone, each line on its own; `displaystyle` gives its fractions their full size. */
export function FormulaMath({ source }: { source: string }) {
  const lines = useMemo(() => readFormula(source), [source]);
  return (
    <>
      {lines.map((line, index) => (
        <span className="block py-[0.12em] whitespace-nowrap" key={index}>
          {math("math", { displaystyle: "true", style: FORMULA_FONT }, math("mrow", null, draw(line)))}
        </span>
      ))}
    </>
  );
}

const ALIGN = { left: "text-left", center: "text-center", right: "text-right" } as const;
/** The smallest a formula too wide for its place is reduced to; more than that, it is the appraiser's to break in lines. */
const MIN_FIT = 0.35;

/** A formula at its size, reduced when it is wider than its place, with «Donde:» under it. */
export function DocumentFormula({ source, display, className }: { source: string; display: FormulaDisplay; className?: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLSpanElement>(null);
  const [fit, setFit] = useState(1);
  const layoutInvalidation = useLayoutInvalidation();
  const legend = formulaLegendLines(display.legend);

  useLayoutEffect(() => {
    const box = boxRef.current;
    const inner = innerRef.current;
    if (!box || !inner) return;
    const measure = () => {
      const room = box.clientWidth;
      const natural = inner.offsetWidth / (Number(inner.dataset.formulaFit) || 1);
      if (!room || !natural) return;
      const next = natural > room ? Math.max(MIN_FIT, Math.floor((room / natural) * 100) / 100) : 1;
      setFit((current) => (Math.abs(current - next) > 0.005 ? next : current));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(inner);
    return () => observer.disconnect();
  }, [source, display.size]);

  useLayoutEffect(() => {
    if (fit !== 1) layoutInvalidation?.requestPagination();
  }, [fit, layoutInvalidation]);

  return (
    <div className={cn("min-w-0 break-inside-avoid text-[11px] text-[#1a1a1a]", className)} data-document-formula="">
      {/* A formula left empty to write only its legend prints nothing in its place (video 9.16, 07:41: «le puse un punto»). */}
      {source.trim() ? (
        <div ref={boxRef} className={cn("overflow-hidden py-1", ALIGN[display.align])}>
          <span ref={innerRef} className="inline-block" style={{ fontSize: `${Math.round(formulaScale(display.size) * fit * 1000) / 1000}em` }} data-formula-fit={fit}>
            <FormulaMath source={source} />
          </span>
        </div>
      ) : null}
      {legend.length ? (
        <div className="mt-0.5 leading-snug" data-formula-legend="">
          {legend.map((line, index) => (
            <p key={index} className={cn(line.heading && "font-bold italic")} style={line.indent ? { paddingLeft: `${line.indent * 1.2}em` } : undefined}>
              {line.term ? <strong>{line.term}</strong> : null}
              {line.term ? " = " : null}
              {line.text}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
