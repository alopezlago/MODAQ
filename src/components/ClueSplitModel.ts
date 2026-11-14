import { clueSplitModel } from "./ClueSplitWeights";

/**
 * Where a sentence of a tossup starts a new clue: a small local model (logistic regression over named features)
 * that answers "does a new clue or self-contained clause start here?" with a probability. It reads only the sentence
 * around the gap, plus whether the rule-based splitter (ClueLines) would break there, so it works as a second pass
 * over those rules: on 200 hand-labelled hard cases it scored F1 0.86 against the rules' 0.72, mostly by dropping
 * the rules' breaks before a preposition or restrictive clause that completes the clause.
 *
 * Trained in ~/claude/pg_split_experiments (scripts/export_split_model.py, REPORT.md) on 1,499 gaps from real packets
 * labelled by Claude Sonnet; ClueSplitWeights.ts is generated from that run. The features here must stay exactly as
 * they were in training (tests/unit/ClueSplitModelTests.ts checks them against the Python probabilities).
 */

export type GapKind =
    | "semi"
    | "colon"
    | "comma_and"
    | "rel_comma"
    | "rel"
    | "sub"
    | "comma_other"
    | "and_nocomma"
    | "prep";

export interface ISplitCandidate {
    /** The sentence's words before the gap */
    left: string[];
    /** The sentence's words from the gap on */
    right: string[];
    kind: GapKind;
    /** The rules start a phrase here */
    rulesPhrase: boolean;
    /** The rules have a fallback (sub-phrase) break here */
    rulesSub: boolean;
}

/** A clue split also needs this many words on each side, so a split never leaves a short clue */
export const minimumClueWords = 6;

/**
 * How sure the model must be to split. Training picked 0.36 for the best F1 on held-out labels; a reading view would
 * rather miss a split than make a wrong one, so it uses 0.5 (on the hand-labelled gaps: precision 0.90, recall 0.85).
 */
export const splitThreshold = 0.5;

const relatives: Set<string> = new Set(["which", "who", "whom", "whose", "where", "when", "that"]);
const subordinators: Set<string> = new Set(
    "while after before because since although though until unless whereas as despite".split(" ")
);
const prepositions: Set<string> = new Set(
    "in on at with from by during into through under over without within upon against between among to".split(" ")
);
const auxiliaries: Set<string> = new Set(
    "is was were are be been has had have did does do can could will would may might must shall should".split(" ")
);
const abbreviation = /^(St|Mr|Mrs|Ms|Dr|Jr|Sr|vs|v|Mt|Ft|Gen|Lt|Col|Capt|Sgt|Rev|ca|c|no|op|vol|etc)\.$/i;

/** Python's `re.sub(r"^[^\w*]+", "")`, `re.sub(r"[\W_]+$", "")`, lower() */
export function low(text: string): string {
    return text
        .replace(/^[^\p{L}\p{N}\p{M}_*]+/u, "")
        .replace(/[^\p{L}\p{N}\p{M}]+$/u, "")
        .toLowerCase();
}

/** The kind of gap before `token`, or undefined when it isn't a place a clue could start */
export function gapKind(previous: string, token: string): GapKind | undefined {
    const word: string = low(token);
    if (/;["”’)]*$/.test(previous)) {
        return "semi";
    }

    if (/:["”’)]*$/.test(previous)) {
        return "colon";
    }

    const comma: boolean = /,["”’)]*$/.test(previous);
    if (comma && (word === "and" || word === "but" || word === "or" || word === "yet")) {
        return "comma_and";
    }

    if (relatives.has(word)) {
        return comma ? "rel_comma" : "rel";
    }

    if (subordinators.has(word)) {
        return "sub";
    }

    if (comma) {
        return "comma_other";
    }

    if (word === "and" || word === "but") {
        return "and_nocomma";
    }

    return prepositions.has(word) ? "prep" : undefined;
}

function bucket(n: number): number {
    return Math.min(Math.floor(Math.log2(n + 1)), 6);
}

function endsComma(text: string): boolean {
    return /[,;:]["”’)]*$/.test(text);
}

function startsUpper(text: string): boolean {
    const match: RegExpExecArray | null = /^[^\p{L}\p{N}_]*([\p{L}\p{N}_])/u.exec(text);
    return match != null && (/\p{Lu}/u.test(match[1]) || /\p{N}/u.test(match[1]));
}

// The sentence rule the model was trained with (before ClueLines learned that "Z." can end one)
function endsSentence(tokens: string[], k: number): boolean {
    const text: string = tokens[k];
    if (!/[.?!]["”’)\]]*$/.test(text)) {
        return false;
    }

    const core: string = text.replace(/["”’)\]]+$/, "");
    if (abbreviation.test(core) || /^[A-Z]\.$/.test(core) || /^(\p{L}\.){2,}$/u.test(core)) {
        return false;
    }

    const next: string | undefined = tokens[k + 1];
    return next == undefined || startsUpper(next) || next.startsWith("(*)");
}

function isList(tokens: string[], k: number, current: string[]): boolean {
    const next1: string | undefined = tokens[k + 1];
    const next2: string | undefined = tokens[k + 2];
    if (next1 != undefined && /^(and|or)$/i.test(low(next1))) {
        let n = 0;
        for (let j = current.length - 1; j >= 0; j--) {
            if (j < current.length - 1 && endsComma(current[j])) {
                break;
            }
            n++;
        }
        return n <= 3;
    }

    if (next1 != undefined && endsComma(next1)) {
        return true;
    }

    return next2 != undefined && endsComma(next2) && !endsSentence(tokens, k + 1);
}

/** The model's features for one gap, by name */
export function splitFeatures(candidate: ISplitCandidate): Map<string, number> {
    const { left, right, kind } = candidate;
    const features: Map<string, number> = new Map();
    const set = (name: string, value = 1): void => {
        features.set(name, (features.get(name) ?? 0) + value);
    };

    const previous: string = left.length > 0 ? left[left.length - 1] : "";
    const leftText: string = left.join(" ");
    set("bias");
    set(`kind:${kind}`);
    const punctuation: RegExpExecArray | null = /([,;:])["”’)]*$/.exec(previous);
    set(`punct:${punctuation != null ? punctuation[1] : "none"}`);
    set(`next:${low(right[0])}`);
    if (right.length > 1) {
        set(`next2:${low(right[0])}_${low(right[1])}`);
    }
    set(`prev:${low(previous)}`);
    set(`ln:${bucket(left.length)}`);
    set(`rn:${bucket(right.length)}`);
    set(`kind_rn:${kind}_${bucket(right.length)}`);
    set(`kind_ln:${kind}_${bucket(left.length)}`);

    // Words to the next pause on the right, and since the last comma on the left
    let toPause = 0;
    for (const token of right) {
        toPause++;
        if (/[,.;:?!]["”’)]*$/.test(token)) {
            break;
        }
    }
    set(`rpause:${bucket(toPause)}`);
    let segment = 0;
    for (let j = left.length - 2; j >= 0; j--) {
        if (/[,;:]["”’)]*$/.test(left[j])) {
            break;
        }
        segment++;
    }
    set(`lseg:${bucket(segment + 1)}`);

    set("r_aux8", right.slice(0, 8).some((token) => auxiliaries.has(low(token))) ? 1 : 0);
    set("r_ed8", right.slice(1, 6).some((token) => /(ed|es)$/.test(low(token))) ? 1 : 0);
    set("r_cap", /\p{Lu}/u.test(right[0].charAt(0)) ? 1 : 0);
    set("r_digit", /^\d/.test(right[0]) ? 1 : 0);
    const opens: number = (leftText.match(/“/g) ?? []).length;
    const closes: number = (leftText.match(/”/g) ?? []).length;
    const straight: number = (leftText.match(/"/g) ?? []).length;
    set("in_quote", opens > closes || straight % 2 === 1 ? 1 : 0);
    set("ftp", /^(for )?(10|ten|15|20) points/.test(right.slice(0, 3).join(" ").toLowerCase()) ? 1 : 0);
    set("note", /note to/.test(leftText.toLowerCase()) ? 1 : 0);
    set(`left_commas:${Math.min((leftText.match(/,/g) ?? []).length, 4)}`);
    const tokens: string[] = left.concat(right);
    const k: number = left.length - 1;
    set("is_list", k >= 0 && endsComma(previous) && isList(tokens, k, left) ? 1 : 0);
    set("rules_phrase", candidate.rulesPhrase ? 1 : 0);
    set("rules_sub", candidate.rulesSub ? 1 : 0);
    return features;
}

/** The probability that a new clue starts at this gap */
export function splitProbability(candidate: ISplitCandidate): number {
    let z: number = clueSplitModel.bias;
    for (const [name, value] of splitFeatures(candidate)) {
        if (value !== 0) {
            z += (clueSplitModel.weights[name] ?? 0) * value;
        }
    }

    return 1 / (1 + Math.exp(-z));
}

/** Whether to start a new clue at this gap: the model says so, and both sides are long enough to be clues */
export function shouldSplit(candidate: ISplitCandidate): boolean {
    return (
        candidate.left.length >= minimumClueWords &&
        candidate.right.length >= minimumClueWords &&
        splitProbability(candidate) >= splitThreshold
    );
}
