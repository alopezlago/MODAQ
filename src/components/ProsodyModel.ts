import type { IReadingInput } from "./Prosody";
import { prosodyModel } from "./ProsodyWeights";

/**
 * The trained prosody model: for each word read aloud, how likely a skilled reader is to stress it, break after it,
 * and slow down on it. Six small logistic regressions over named features of the word and its neighbours.
 *
 * Trained in ~/claude/prosody_experiments (scripts/train.py, REPORT.md) on the Helsinki Prosody Corpus (570k words of
 * read speech, prominence and breaks measured from the audio) and on 240 quizbowl tossups labelled by Claude Sonnet;
 * tested on held-out speech and on 60 tossups from other tournaments labelled by Claude Opus. ProsodyWeights.ts is
 * generated from that run. The features here must stay exactly as they were in training (pcommon.features);
 * tests/unit/ProsodyModelTests.ts checks them against the Python probabilities.
 */

export interface IModelProsody {
    /** P(prominence >= 1), P(prominence >= 2) */
    prom1: number;
    prom2: number;
    /** P(break after >= 1), P(break after >= 2) */
    brk1: number;
    brk2: number;
    /** P(slow down >= 1), P(slow down and enunciate) */
    care1: number;
    care2: number;
}

type HeadName = keyof IModelProsody;
const heads: HeadName[] = ["prom1", "prom2", "brk1", "brk2", "care1", "care2"];

const functionWords: Set<string> = new Set(
    (
        "a an the of to in on at by for with from into onto upon as and or but nor so that which who whom whose " +
        "its his her their our your my it he she they we you i is was were be been being are am has have had do does " +
        "did than then there"
    ).split(" ")
);
const answerPointers: Set<string> = new Set(["this", "these"]);

const vocab: Set<string> = new Set(prosodyModel.vocab);
const contextVocab: Set<string> = new Set(prosodyModel.context);

/** Python's re.sub(r"^[^\w]+", ""), re.sub(r"[\W_]+$", ""), then a possessive dropped */
export function modelCore(text: string): string {
    return text
        .replace(/^[^\p{L}\p{N}\p{M}_]+/u, "")
        .replace(/[^\p{L}\p{N}\p{M}]+$/u, "")
        .replace(/['’]s$/, "");
}

const chars = (text: string): string[] => [...text];

function startsUpper(core: string): boolean {
    return /^\p{Lu}/u.test(core);
}

function lengthBucket(n: number): string {
    return n <= 3 ? "1-3" : n <= 6 ? "4-6" : n <= 9 ? "7-9" : "10+";
}

/** Named features for word i: pcommon.features, exactly */
export function modelFeatures(words: IReadingInput[], i: number, qb = true): string[] {
    const w: IReadingInput = words[i];
    const core: string = modelCore(w.text);
    const lower: string = core.toLowerCase();
    const f: string[] = ["bias"];
    if (qb) {
        f.push("qb");
    }

    f.push("w=" + (vocab.has(lower) ? lower : "<oov>"));
    const letters: string[] = chars(lower);
    if (!functionWords.has(lower) && letters.length >= 4) {
        f.push("suf3=" + letters.slice(-3).join(""));
        f.push("suf2=" + letters.slice(-2).join(""));
    }

    f.push("len=" + lengthBucket(chars(core).length));
    const prev: IReadingInput | undefined = words[i - 1];
    const next: IReadingInput | undefined = words[i + 1];
    const sentenceStart: boolean = prev == undefined || prev.boundary === "sentence" || prev.boundary === "question";
    if (sentenceStart) {
        f.push("sent_start");
    }

    if (startsUpper(core)) {
        f.push(sentenceStart ? "cap_start" : "cap");
    }

    if (chars(core).length >= 2 && /^\p{L}+$/u.test(core) && /\p{Lu}/u.test(core) && !/\p{Ll}/u.test(core)) {
        f.push("allcaps");
    }

    if (/\p{Nd}/u.test(core)) {
        f.push("digit");
    }

    if (functionWords.has(lower)) {
        f.push("func");
    }

    if (w.italic) {
        f.push("italic");
    }

    if (w.guided) {
        f.push("guided");
    }

    if (core.includes("-")) {
        f.push("hyphen");
    }

    f.push("bnd=" + w.boundary);
    if (/["”’]$/.test(w.text)) {
        f.push("quote_after");
    }

    if (/^["“‘]/.test(w.text)) {
        f.push("quote_before");
    }

    if (prev != undefined) {
        const prevCore: string = modelCore(prev.text);
        const pc: string = prevCore.toLowerCase();
        f.push("prev=" + (contextVocab.has(pc) ? pc : "<oov>"));
        if (functionWords.has(pc)) {
            f.push("prev_func");
        }

        if (answerPointers.has(pc) && prev.boundary === "none") {
            f.push("after_pointer");
        }

        if (startsUpper(prevCore) && !sentenceStart) {
            f.push("prev_cap");
        }
    }

    const before: IReadingInput | undefined = words[i - 2];
    if (
        before != undefined &&
        answerPointers.has(modelCore(before.text).toLowerCase()) &&
        before.boundary === "none" &&
        prev != undefined &&
        prev.boundary === "none"
    ) {
        f.push("after_pointer2");
    }

    if (next != undefined) {
        const nextCore: string = modelCore(next.text);
        const nc: string = nextCore.toLowerCase();
        f.push("next=" + (contextVocab.has(nc) ? nc : "<oov>"));
        if (functionWords.has(nc)) {
            f.push("next_func");
        }

        if (startsUpper(nextCore)) {
            f.push("next_cap");
        }
    } else {
        f.push("last_word");
    }

    let left = 0;
    for (let j = i + 1; j < words.length; j++) {
        left++;
        if (words[j].boundary === "sentence" || words[j].boundary === "question") {
            break;
        }
    }

    if (w.boundary === "sentence" || w.boundary === "question") {
        left = 0;
    }

    f.push("left=" + (left === 0 ? "0" : left === 1 ? "1" : left <= 3 ? "2-3" : "4+"));
    return f;
}

const sigmoid = (z: number): number => 1 / (1 + Math.exp(-z));

/** The model's probabilities for every word, in order */
export function modelProsody(words: IReadingInput[]): IModelProsody[] {
    return words.map((_, i) => {
        const names: string[] = modelFeatures(words, i);
        const out = {} as IModelProsody;
        for (const head of heads) {
            const model = prosodyModel.heads[head];
            let z: number = model.bias;
            for (const name of names) {
                z += model.weights[name] ?? 0;
            }

            out[head] = sigmoid(z);
        }

        return out;
    });
}
