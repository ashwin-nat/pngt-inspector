import { useEffect, useMemo, useState } from "react";
import type { NpyArrayInfo } from "../lib/parseNpy";
import { computeStats, type ArrayStats } from "../lib/arrayStats";
import type { Decoder } from "../lib/decode";

interface RawValuesModalProps {
  name: string;
  array: NpyArrayInfo;
  /** Adds a decoded column beside the stored values. */
  decode?: Decoder;
  onClose: () => void;
}

/** Rows rendered per batch. Not virtual scrolling — just a cap so a very long
 *  array can't lock the tab up on open. */
const PAGE = 2000;

const STATS: (keyof ArrayStats)[] = [
  "min",
  "max",
  "mean",
  "median",
  "stddev",
  "entropy",
];

/**
 * Full contents of one array, opened on demand. Deliberately plain: this is the
 * rarely-used view, so it stays a table rather than pulling in a grid library.
 */
export function RawValuesModal({ name, array, decode, onClose }: RawValuesModalProps) {
  const [limit, setLimit] = useState(PAGE);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const values = array.values;
  const total = values?.length ?? 0;
  const shown = Math.min(limit, total);
  const decoded = useMemo(() => decode?.(name) ?? null, [decode, name]);
  const decodedValues = decoded?.values ?? null;

  const columns = useMemo(() => {
    const result: { label: string; stats: ArrayStats | null }[] = [];
    if (values) {
      result.push({ label: decoded ? "raw" : "value", stats: computeStats(values) });
    }
    if (decodedValues) {
      // Missing samples would turn mean and stddev into NaN.
      const present = decodedValues.filter((value) => !Number.isNaN(value));
      result.push({ label: "decoded", stats: computeStats(present) });
    }
    return result;
  }, [values, decoded, decodedValues]);

  return (
    <div className="modal__backdrop" onClick={onClose}>
      <div
        className={`modal${decoded ? " modal--wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={`Raw values for ${name}`}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="modal__header">
          <div>
            <h2 className="modal__title">{name}</h2>
            <p className="modal__subtitle">
              {array.dtype} · [{array.shape.join(", ")}] · {array.count}{" "}
              {array.count === 1 ? "element" : "elements"}
              {array.fortranOrder && " · fortran order"}
              {decoded?.encoding && ` · ${decoded.encoding}`}
            </p>
          </div>
          <button className="modal__close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <div className="modal__body">
          {!values ? (
            <p className="notice">{array.valuesError}</p>
          ) : (
            <>
              {decoded?.error && (
                <div className="banner banner--warn">
                  Decoded values unavailable: {decoded.error}
                </div>
              )}
              <table className="stats">
                <thead>
                  <tr>
                    <th />
                    {columns.map((column) => (
                      <th key={column.label}>{column.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {STATS.map((key) => (
                    <tr key={key}>
                      <th>{key}</th>
                      {columns.map(({ label, stats }) => (
                        <td key={label}>
                          {stats ? formatStat(stats[key]) : "—"}
                          {stats && key === "entropy" && " bits"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="values-wrap">
                <table className="values">
                  <colgroup>
                    <col className="values__col-index" />
                    {columns.map((column) => (
                      <col key={column.label} />
                    ))}
                  </colgroup>
                  <thead>
                    <tr>
                      <th>index</th>
                      {columns.map((column) => (
                        <th key={column.label}>{column.label}</th>
                      ))}
                    </tr>
                  </thead>
                </table>
                <div className="values-scroll">
                  <table className="values">
                    <colgroup>
                      <col className="values__col-index" />
                      {columns.map((column) => (
                        <col key={column.label} />
                      ))}
                    </colgroup>
                    <tbody>
                      {Array.from({ length: shown }, (_, index) => (
                        <tr key={index}>
                          <td className="values__index">{index}</td>
                          <td className="values__value">
                            {formatValue(values[index], array.descr)}
                          </td>
                          {decodedValues && (
                            <td className="values__value">
                              {index < decodedValues.length
                                ? formatFloat32(decodedValues[index])
                                : "—"}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {shown < total && (
                    <button
                      className="values__more"
                      onClick={() => setLimit((current) => current + PAGE)}
                    >
                      Show more — {shown.toLocaleString()} of {total.toLocaleString()}
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function formatStat(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  return Number.isInteger(value) ? String(value) : value.toFixed(4);
}

function formatValue(value: number | bigint, descr: string): string {
  // bool arrives as uint8; show it the way numpy would.
  if (descr.endsWith("b1")) return value ? "True" : "False";
  return String(value);
}

/** Shortest text that reads back as the same float32: 0.1, not 0.100000001490. */
function formatFloat32(value: number): string {
  for (let digits = 1; digits < 9; digits++) {
    const short = Number(value.toPrecision(digits));
    if (Math.fround(short) === value) return String(short);
  }
  return String(value);
}
