import { likelyNouns, likelyVerbs } from "./IdentifierWords";
import { getQuestionAfterNotes, hasModeratorNote } from "./PlayerNote";

// Finds what a tossup asks for ("this poet", "these particles"), for a host that shows it to the players while the
// tossup is read. Only the first one in the question counts: a tossup that starts "This person" and ends "name this
// woman" must show "this person", or it gives away more than the question has said.
//
// Showing players something that spoils the question is far worse than showing nothing, so whenever it's unclear
// nothing is returned: the identifier isn't in the first two sentences, it comes after something that may be a note,
// it's in brackets or quotes, it runs on for more than three words ("this son of a draper" is "this son"), or a word
// in it may be the start of a clue rather than part of the name.

// More words than this after "this" and it has most likely run into the clue
const maximumWords = 3;
// ...except "this type of chemical reaction"
const maximumWordsWithOf = 4;

// Words that end the identifier (they start the clue)
const endWords = new Set(
    (
        "of in on at by for from with without within to into onto upon about after before during under over " +
        "up down out off east west north south northeast northwest southeast southwest amongst amid amidst outside inside beneath despite except per via unto till whilst " +
        "between among against through throughout across around along beside behind beyond toward towards near " +
        "like unlike as than and or nor but yet so who whom whose which that where when while whereas because " +
        "although though if whether is was were are be been being has had have having does did do done can could " +
        "will would shall should may might must also once later first then never often still even only again " +
        "already always soon now too not no its his her their it he she they him them a an the this these that " +
        "those one ones here there what how why all both each every some any most more less many much such own " +
        "himself herself itself themselves"
    ).split(" ")
);

// "This is", "in this way", "this one": not what the question asks for
const notIdentifiers = new Set(
    (
        "way ways sense regard respect manner moment extent same very last latter former point time times instance " +
        "end reason purpose effect matter case's question questions tossup tossups bonus answer answers " +
        "answerline clue clues note notes packet round description descriptions moderator moderators reader " +
        "player players word's"
    ).split(" ")
);

// Past tenses that don't end in -ed: "this man wrote", "this king fought"
const irregularPasts = new Set(
    (
        "wrote led won made took saw gave became began fought built ran held left met sent told thought brought " +
        "taught sought bought caught fell grew knew threw drew flew rose spoke broke chose stole froze wore swore " +
        "tore bore drove rode struck sang rang drank swam got forgot lost paid said sold sat stood understood kept " +
        "slept swept felt dealt meant lent spent bent hid bit fed fled bled shot lit read set put cut hit let quit " +
        "spread cast cost burst came went did had was were overthrew withdrew undertook oversaw foresaw forbade " +
        "arose awoke beat became befell beheld bound bred clung crept dug fled flung forgave forsook ground hung " +
        "laid lay mistook outran overcame overtook partook rebuilt retook shook shone slew slid sprang stung strove " +
        "swung thrust upheld wept withstood wound wrung"
    ).split(" ")
);

// Nouns that end like verbs, so they can be the last word: "this oil painting", "this royal family"
const ingNouns = new Set(
    (
        "painting paintings building buildings uprising uprisings wedding meeting ceiling offering ring king thing " +
        "string wing spring morning evening opening ending setting writing writings teaching teachings feeling " +
        "crossing landing landings bombing shooting killing killings recording drawing drawings engraving etching " +
        "carving warning ruling hearing rising gathering clothing dwelling sibling darling duckling herring " +
        "lightning pudding stocking blessing booming beijing ceiling fasting fencing filling hanging lining massing " +
        "massacring meaning morning paving pairing reading rendering sewing siding sling swing tiling timing " +
        "training viewing wiring yearling earring hireling seedling sapling starling cling fling sing sting " +
        "swing wring bring spring lightning"
    ).split(" ")
);
const lyNouns = new Set(
    (
        "family assembly anomaly monopoly butterfly dragonfly firefly fly ally rally lily jelly homily folly holly " +
        "melancholy italy sicily belly bully gully tally reply supply oligopoly duopoly polly wallaby"
    ).split(" ")
);
// Nouns ending in s that a singular "this" can have
const singularS =
    /(?:ss|us|is|ics|series|species|news|lens|corps|chaos|thesis|basis|crisis|axis|atlas|bias|canvas|census|chorus|circus|genus|virus|bus|gas|ethos|pathos|cosmos|asbestos|mumps|measles|rabies|diabetes|herpes|tennis|billiards|darts|mathematics|physics|ethics|politics|economics|linguistics|athletics|gymnastics)$/;
// Plurals for "these" that don't end in s
const irregularPlurals = new Set(
    (
        "people men women children feet teeth geese mice lice oxen data phenomena criteria media bacteria fungi " +
        "cacti nuclei radii stimuli alumni larvae algae antennae vertebrae formulae indices matrices vertices " +
        "appendices fish sheep deer moose bison salmon trout aircraft spacecraft offspring cattle police clergy " +
        "folk kin dice"
    ).split(" ")
);
// "type", "kind" and the like name the thing after "of"
const ofHeads = new Set(
    "body bodies type types kind kinds sort sorts form forms class classes variety varieties style styles genre genres branch branches family families group groups set sets pair pairs order orders piece pieces work works".split(
        " "
    )
);

// Before the identifier, any of these may mean a note is still going: better nothing than a word from it
const noteWords =
    /\bnotes?\b|moderat|\bread\b|\breaders?\b|\bplayers?\b|\bteams?\b|pronounc|\bdescriptions?\b|\bacceptable\b|\baccept(?:ed)?\b|\brequired\b|\bwarning\b|\bprompt\b|\banswers?\b|\bquestion\b|\btossup\b|:/i;

// The text with everything in brackets taken out (notes, pronunciation guides, the power mark), up to the first
// bracket that doesn't close, if any
function withoutBrackets(text: string): string {
    let out = "";
    let inside = "";
    let depth = 0;
    for (const c of text) {
        if (c === "(" || c === "[" || c === "{") {
            depth++;
        } else if (c === ")" || c === "]" || c === "}") {
            if (depth === 0) {
                break;
            }
            depth--;
            if (depth === 0) {
                // "titled [this artist]": an identifier in brackets is still the first one
                out += /\b(?:this|these)\b/i.test(inside) ? " " + hidden + " " : " ";
                inside = "";
            }
        } else if (depth === 0) {
            out += c;
        } else {
            inside += c;
        }
    }
    // A bracket left open: whatever follows was cut off, so the text ends where it opened
    return out.replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").trim();
}

const determiners = /^(?:a|an|the|its|his|her|their|this|these|that|those|some|many|several|two|three)$/i;

// Stands in for brackets that had "this" or "these" in them
const hidden = "\x07";

function quotesOpen(text: string): boolean {
    const straight: number = (text.match(/"/g) ?? []).length;
    const open: number = (text.match(/“/g) ?? []).length;
    const close: number = (text.match(/”/g) ?? []).length;
    const lastSingleOpen: number = text.lastIndexOf("‘");
    const singleOpen: boolean = lastSingleOpen >= 0 && text.indexOf("’", lastSingleOpen) < 0;
    return straight % 2 === 1 || open !== close || singleOpen;
}

function isVerbLike(word: string, isThis: boolean): boolean {
    if (irregularPasts.has(word) || likelyVerbs.has(word)) {
        return true;
    }
    if (word.length >= 4 && /ed$/.test(word) && !/eed$/.test(word) && word !== "shed" && word !== "sled") {
        return true;
    }
    // "this element forms", "this thinker argues"; a plural can't follow "this"
    if (isThis && /s$/.test(word) && !singularS.test(word)) {
        return true;
    }
    return false;
}

const sentenceBreak = /[.!?]["”’)]*\s+(?=["“‘(]?[\p{Lu}\p{N}])/gu;
const initialism = /^(?:\p{Lu}\.)+$/u;

/**
 * The first "this ..." or "these ..." in a tossup, as the players should see it ("This Russian composer"), or undefined
 * if there isn't one that's certain. Never from a note, from brackets or quotes, or from past the second sentence.
 */
export function getTossupIdentifier(question: string): string | undefined {
    const afterNotes: string | undefined = getQuestionAfterNotes(question);
    if (afterNotes == undefined) {
        return undefined;
    }

    const text: string = withoutBrackets(afterNotes);
    const found: RegExpExecArray | null = /\b(this|these)\b/i.exec(text);
    if (found == undefined) {
        return undefined;
    }

    const before: string = text.substring(0, found.index);
    // In the first two sentences, after nothing that looks like a note, and not in a quotation
    sentenceBreak.lastIndex = 0;
    if ((before.match(sentenceBreak) ?? []).length >= 2) {
        return undefined;
    }
    // "It controls calcium... These products": a question that starts with a pronoun or HERE may mean something
    // else by its first "this"
    if (/\b(?:he|him|his|she|her|hers|it|its|they|them|their|theirs|here)\b/i.test(before)) {
        return undefined;
    }
    if (noteWords.test(before) || hasModeratorNote(before) || quotesOpen(before) || before.includes(hidden)) {
        return undefined;
    }
    if (/["“‘]\s*$/.test(before)) {
        return undefined;
    }

    const determiner: string = found[1].toLowerCase();
    const isThis: boolean = determiner === "this";
    const after: string = text.substring(found.index + found[0].length);
    if (!/^\s/.test(after)) {
        return undefined; // "this," "this." or this’s
    }

    const words: string[] = [];
    let hasOf = false;
    let lastNoun = false;
    // Stopped at a word that may or may not have been part of it
    let cutShort = false;
    let ended = false;
    const tokens: string[] = after.trim().split(/\s+/);
    for (let i = 0; i < tokens.length && !ended; i++) {
        const token: string = tokens[i];
        if (/^["“‘'(\[]/.test(token)) {
            break; // a quotation starts: the identifier, if any, ended before it
        }

        let core: string;
        let stopsAfter: boolean;
        if (initialism.test(token)) {
            core = token;
            stopsAfter = false;
        } else {
            const m: RegExpExecArray | null = /^([\p{L}\p{N}][\p{L}\p{N}\-'’]*)(.*)$/u.exec(token);
            if (m == undefined) {
                break;
            }
            core = m[1];
            stopsAfter = m[2] !== "";
            if (stopsAfter && !/^[,.;:!?—–)\]"”’]+$/.test(m[2])) {
                return undefined; // "this man/woman", "this 4.5-billion": too odd to be sure of
            }
        }

        // A possessive ends it: "this composer's opera" asks for the composer
        let possessive = false;
        const owner: RegExpExecArray | null = /^(.+?)(?:['’]s|s['’])$/.exec(core);
        if (owner != undefined) {
            core = /s['’]$/.test(core) ? core.slice(0, -1) : owner[1];
            possessive = true;
        } else if (/['’]/.test(core)) {
            return undefined;
        }

        const lower: string = core.toLowerCase();
        const isCapital: boolean = /^\p{Lu}/u.test(core);
        const count: number = words.length;

        if (endWords.has(lower)) {
            if (lower === "of" && count > 0 && !hasOf && ofHeads.has(words[count - 1].toLowerCase())) {
                words.push(core);
                hasOf = true;
                continue;
            }
            break;
        }
        if (count === 0 && (notIdentifiers.has(lower) || (likelyVerbs.has(lower) && !likelyNouns.has(lower)))) {
            return undefined; // "This is", "This includes", "This led"
        }
        if (count > 0) {
            // A name after the common noun: "this novel Jane" is "this novel"
            if (isCapital && lastNoun) {
                break;
            }
            if (isVerbLike(lower, isThis && !hasOf)) {
                break;
            }
            if (/ing$/.test(lower) && !ingNouns.has(lower)) {
                return undefined; // "this man living in" or "this oil painting"? Not sure.
            }
            if (/ly$/.test(lower) && !lyNouns.has(lower)) {
                break; // "this man famously"
            }
            // After a word that can't end it ("this naval", "this 1966") the next one is part of it. After a noun, a
            // second noun is only if nothing else could follow it: "this mountain range in", "this functional group
            // is", but not "this country [music star]" or "this general [upheaval]". A word that has "a" or "the"
            // after it is the clue starting: "members of this genus produce a".
            if (!isCapital && lastNoun) {
                const next: string | undefined = tokens[i + 1];
                // "Copper and this element name a cycle", "this province home to"
                if ((next != undefined && determiners.test(next)) || lower === "home") {
                    cutShort = true;
                    break;
                }
                const isEnd: boolean =
                    stopsAfter ||
                    possessive ||
                    closesBefore(next, isThis) ||
                    (next != undefined && endWords.has(next.toLowerCase().replace(/[,.;:!?]+$/, "")));
                if (likelyNouns.has(lower) && isEnd) {
                    // a compound
                } else if (!likelyNouns.has(lower) && next != undefined && determiners.test(next)) {
                    cutShort = true;
                    break;
                } else {
                    return undefined;
                }
            }
        }

        words.push(core);
        lastNoun = !isCapital && likelyNouns.has(lower);
        if (words.length > (hasOf ? maximumWordsWithOf : maximumWords)) {
            return undefined;
        }
        if (possessive || stopsAfter) {
            ended = true;
        }
        // "these" ends with its plural: "these Greek gods" (and "these types of")
        if (!isThis && !(ofHeads.has(lower) && tokens[i + 1] === "of") && isPlural(lower)) {
            ended = true;
        }
    }

    if (words.length === 0 || words[words.length - 1] === "of") {
        return undefined;
    }
    const last: string = words[words.length - 1].toLowerCase();
    // It has to end on a noun: "this alleged", "this 1958", "this resulted" or "this includes" don't
    if (/^[\p{N}\-]+$/u.test(last) || isVerbLike(last, isThis) || (/ing$/.test(last) && !ingNouns.has(last))) {
        return undefined;
    }
    if (/ly$/.test(last) && !lyNouns.has(last)) {
        return undefined;
    }
    if (notIdentifiers.has(last)) {
        return undefined;
    }
    // "This 16th century [Italian]": a date that goes with what follows
    if (/^(?:century|centuries|millennium|dynasty|era)$/.test(last) && words.length > 1 && /\d/.test(words[words.length - 2])) {
        return undefined;
    }
    // "This important [evolutionary biologist]", "This Intel [assembly language]": only a noun we know can be the end
    if (cutShort && !likelyNouns.has(last)) {
        return undefined;
    }
    // "This George Harrison", "This E.": a name, so the noun it went with is missing
    if (words.length > 1 && /^\p{Lu}/u.test(words[words.length - 1])) {
        return undefined;
    }
    // "these" names a plural: "these artist" isn't one
    if (!isThis && !words.some((w) => isPlural(w.toLowerCase()))) {
        return undefined;
    }

    return (isThis ? "This " : "These ") + words.join(" ");
}

// Whether a word can only come straight after the end of the identifier: "this ballet suite which"
// ("this British surrealist paid", "this surrealist notably")
function closesBefore(token: string | undefined, isThis: boolean): boolean {
    if (token == undefined) {
        return false;
    }
    const word: string = token.toLowerCase().replace(/[,.;:!?]+$/, "");
    return (
        /^(?:who|whom|whose|which|that|is|was|were|are|has|had|of)$/.test(word) ||
        irregularPasts.has(word) ||
        (likelyVerbs.has(word) && !endWords.has(word)) ||
        (isThis && word.length >= 4 && /[^s]s$/.test(word) && !singularS.test(word) && !likelyNouns.has(word)) ||
        (word.length >= 4 && /ed$/.test(word) && !/eed$/.test(word)) ||
        (word.length >= 5 && /ly$/.test(word) && !lyNouns.has(word))
    );
}

function isPlural(word: string): boolean {
    return irregularPlurals.has(word) || (/s$/.test(word) && !/(?:ss|us|is)$/.test(word));
}
