// What a tossup is worth: "20/15/10/-5" is a superpower, a power, a get and a neg (0: no negs). The same rules as
// Klaxon's public/js/scoring.js, which the server and Klaxon's own pages use: keep the two alike.
export const DEFAULT_SCHEME = "15/10/-5";

export const SCHEMES: { value: string; label: string }[] = [
    { value: "15/10/-5", label: "15 / 10 / −5 (powers)" },
    { value: "15/10/0", label: "15 / 10 / 0 (powers, no negs)" },
    { value: "20/15/10/-5", label: "20 / 15 / 10 / −5 (superpowers)" },
    { value: "20/15/10/0", label: "20 / 15 / 10 / 0 (superpowers, no negs)" },
    { value: "20/10/0", label: "20 / 10 / 0 (20-point powers, no negs)" },
    { value: "10/-5", label: "10 / −5 (no powers)" },
    { value: "10/0", label: "10 / 0 (no powers, no negs)" },
];

export interface IScheme {
    correct: number[]; // the most first, a plain correct answer last
    neg: number;
}

export function parseScheme(text: string | undefined): IScheme | undefined {
    const parts: string[] = (text ?? "")
        .trim()
        .replace(/[−–]/g, "-")
        .split(/\s*\/\s*/);
    if (!parts.every((part) => /^-?\d{1,4}$/.test(part))) {
        return undefined;
    }

    const values: number[] = parts.map(Number);
    if (values.some((value) => Math.abs(value) > 1000)) {
        return undefined;
    }

    const neg: number = values[values.length - 1] <= 0 ? values.pop() ?? 0 : 0;
    if (values.length < 1 || values.length > 3) {
        return undefined;
    }

    if (values.some((value, i) => value <= 0 || (i > 0 && value >= values[i - 1]))) {
        return undefined;
    }

    return { correct: values, neg: neg || 0 };
}

export function readScheme(text: string | undefined): IScheme {
    return parseScheme(text) ?? { correct: [15, 10], neg: -5 };
}

export function normalizeScheme(text: string | undefined): string | undefined {
    const scheme: IScheme | undefined = parseScheme(text);
    return scheme && [...scheme.correct, scheme.neg].join("/");
}

export function schemeLabel(text: string): string {
    const scheme: IScheme = readScheme(text);
    return (
        SCHEMES.find((s) => s.value === text)?.label ??
        [...scheme.correct, scheme.neg].join(" / ").replace("-", "−")
    );
}

// The marks a packet puts after the words a power covers: "(+)" ends a superpower, "(*)" a power.
export function powersOf(scheme: IScheme): { marker: string; points: number }[] {
    const powers: number[] = scheme.correct.slice(0, -1);
    const markers: string[] = powers.length > 1 ? ["(+)", "(*)"] : ["(*)"];
    return powers.map((points, i) => ({ marker: markers[i], points }));
}
