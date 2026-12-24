import { open, type PngtFile } from "@pits_n_giggles/pngt";
import type { ZipEntry } from "./unzip";

/**
 * Decoded values come from the official pngt reader rather than a local copy of
 * the encoding scheme. The reader is strict where this tool is not, so every
 * failure here only costs the decoded column: the structure and raw values are
 * parsed independently (parseNpy.ts).
 */
export type Reader = { file: PngtFile } | { error: string };

export interface Decoded {
  values: Float32Array | null;
  /** The manifest's encoding for this array, e.g. "scale 0.1 · order 1". */
  encoding: string | null;
  /** Why `values` is null, when it is. */
  error: string | null;
}

/** null when there is nothing to decode the array with or into. */
export type Decoder = (name: string) => Decoded | null;

const LAP_PATH = /^drivers\/(\d+)\/lap_(\d+)\.npz$/;
const ENVIRONMENT_PATH = "environment_telemetry.npz";

export async function openReader(file: File): Promise<Reader> {
  try {
    return { file: await open(file) };
  } catch (err) {
    return { error: errorText(err) };
  }
}

/** Decoder for one .npz in the archive, or undefined if it isn't telemetry. */
export function decoderFor(
  path: string,
  reader: Reader,
  entries: Map<string, ZipEntry>,
): Decoder | undefined {
  const lap = LAP_PATH.exec(path);
  const environment = path === ENVIRONMENT_PATH;
  if (!lap && !environment) return undefined;

  const manifest = readManifest(entries);
  const sections = environment
    ? ["environment_sensors", "environment_channels"]
    : ["sensors", "mandatory_channels"];

  return (name) => {
    // NaN index arrays are part of the encoding, not values in their own right.
    if (name.endsWith(".nan")) return null;

    const encoding = describeEncoding(manifest, sections, name);
    if ("error" in reader) {
      return { values: null, encoding, error: reader.error };
    }

    try {
      const source = lap
        ? reader.file.lap(Number(lap[1]), Number(lap[2]))
        : reader.file.environmentTelemetry;
      const values = source.getSensor(name);
      return {
        values,
        encoding,
        error: values ? null : "the manifest does not list this array",
      };
    } catch (err) {
      return { values: null, encoding, error: errorText(err) };
    }
  };
}

function readManifest(entries: Map<string, ZipEntry>): unknown {
  const entry = entries.get("manifest.json");
  if (!entry) return null;
  try {
    return JSON.parse(new TextDecoder().decode(entry.bytes));
  } catch {
    return null;
  }
}

/** The reader keeps scale and order to itself, so read them for display. */
function describeEncoding(
  manifest: unknown,
  sections: string[],
  name: string,
): string | null {
  type Section = Record<string, { encoding?: { scale?: unknown; order?: unknown } }>;
  const root = manifest as Record<string, Section | undefined> | null;

  for (const section of sections) {
    const encoding = root?.[section]?.[name]?.encoding;
    if (encoding) return `scale ${encoding.scale} · order ${encoding.order}`;
  }
  return null;
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
