"use client";

import {
  EXTRA_STATISTIC_KINDS,
  MAX_EXTRA_STATISTICS,
  type PrintedStatistics,
  type StatisticKey,
} from "@/features/valuations/calculation/market-types";
import {
  EXTRA_STATISTIC_LABELS,
  statisticLabel,
  withExtraStatistic,
  withExtraStatisticFormula,
  withoutExtraStatistic,
} from "@/features/valuations/calculation/market-statistics";
import { CaptureSlot, type BoxRowOption, type CaptureHeaderRename } from "../editor/capture-host";
import { CommitCell } from "./commit-cell";

/**
 * The statistics of a market as rows of its boxes, not a table of their own
 * (video 9.2, 33:05–38:30: «que no necesariamente creen un cuadro de
 * estadística»): «+ Renglón» offers the ones not shown and the ones the
 * appraiser adds (moda, desviación… or a formula); each is named, ordered,
 * hidden and formatted as any row. The real estate markets and the machinery
 * market add them the same way.
 */
export function statisticBoxRows(props: {
  choice: PrintedStatistics;
  /** The key of the row a statistic is written in. */
  rowKey: (key: StatisticKey) => string;
  onChange: (choice: PrintedStatistics) => void;
  /** The choice as it is when the removal is undone. */
  current: () => PrintedStatistics;
}): Required<Pick<CaptureHeaderRename, "boxRowOptions" | "boxRowRemove">> {
  const { choice, onChange, rowKey } = props;
  return {
    boxRowOptions: () => [
      ...choice.order.filter((key) => choice.hidden.includes(key)).map((key): BoxRowOption => ({
        key,
        label: statisticLabel(choice, key),
        group: "Estadísticos",
        run: () => {
          onChange({ ...choice, hidden: choice.hidden.filter((item) => item !== key) });
          return rowKey(key);
        },
      })),
      ...((choice.extra?.length ?? 0) >= MAX_EXTRA_STATISTICS ? [] : EXTRA_STATISTIC_KINDS.map((kind): BoxRowOption => ({
        key: `nuevo:${kind}`,
        label: kind === "formula" ? "Fórmula con los estadísticos" : EXTRA_STATISTIC_LABELS[kind],
        group: "Estadísticos",
        run: () => {
          const id: StatisticKey = `custom:${Date.now().toString(36)}`;
          onChange(withExtraStatistic(choice, kind, id));
          return rowKey(id);
        },
      }))),
    ],
    // One the appraiser added is gone with its row; the homologation's only leave the box.
    boxRowRemove: (key) => {
      const extra = choice.extra?.find((item) => rowKey(item.id as StatisticKey) === key);
      if (!extra) return null;
      onChange(withoutExtraStatistic(choice, extra.id));
      return {
        message: `«${statisticLabel(choice, extra.id as StatisticKey)}» quitado del recuadro.`,
        undo: () => {
          const now = props.current();
          if (now.extra?.some((item) => item.id === extra.id)) return;
          onChange({
            ...now,
            order: [...now.order, extra.id as StatisticKey],
            extra: [...(now.extra ?? []), extra],
            ...(choice.labels?.[extra.id] ? { labels: { ...now.labels, [extra.id]: choice.labels[extra.id] } } : {}),
          });
        },
      };
    },
  };
}

/** The formula of each statistic of the appraiser's that has one, in the figure of its row: the result, and the formula when it is entered. */
export function StatisticFormulas(props: {
  choice: PrintedStatistics;
  table: string;
  rowKey: (key: StatisticKey) => string;
  text: (key: StatisticKey) => string;
  readOnly: boolean;
  onChange: (choice: PrintedStatistics) => void;
}) {
  return (props.choice.extra ?? []).filter((item) => item.kind === "formula").map((item) => (
    <CaptureSlot key={item.id} at={{ table: props.table, box: props.rowKey(item.id as StatisticKey) }}>
      <CommitCell
        ariaLabel={`Fórmula de ${statisticLabel(props.choice, item.id as StatisticKey)}`}
        disabled={props.readOnly}
        value={item.formula ?? ""}
        display={props.text(item.id as StatisticKey)}
        placeholder="=PROMEDIO*0.95"
        title="Usa PROMEDIO, MEDIANA, MINIMO, MAXIMO, DESVEST y N: =(MAXIMO-MINIMO)/PROMEDIO"
        className="w-32 border-input bg-background text-right"
        onCommit={(text) => props.onChange(withExtraStatisticFormula(props.choice, item.id, text))}
      />
    </CaptureSlot>
  ));
}
