/**
 * Quizbowl pronunciation guides are English respellings: "MON-dree-ahn", "zhahn ah-NOOY", "eev san lo-RON". This
 * turns one into IPA for moderators who read that more easily: [ˈmɒn.driː.ɑːn]. Hyphens are syllable breaks, and a
 * syllable in capitals is stressed. The rules follow the respelling key most packets use (the one Wikipedia's
 * respelling key also follows): "ah" is ɑː, "ay" eɪ, "ee" iː, "oh" oʊ, "oo" uː, "uh" ə, "zh" ʒ, "kh" x, and so on.
 *
 * It is a reading aid, not a phonetician: a respelling only says so much ("a" could be æ or a French a), so the
 * converter picks the usual value. A guide that isn't a plain respelling (digits, "rhymes with", quotation marks
 * inside, IPA already) is left as written.
 */

// Longest first, so "eye" is read before "ey" and "y"
const vowelGraphemes: [string, string, string?][] = [
    // [respelling, IPA, IPA when unstressed (if different)]
    ["eye", "aɪ"],
    ["igh", "aɪ"],
    ["yoo", "juː"],
    ["oor", "ʊər"],
    ["our", "aʊər"],
    ["air", "ɛər"],
    ["arr", "ær"],
    ["eer", "ɪər"],
    ["ear", "ɪər"],
    ["ah", "ɑː"],
    ["aw", "ɔː"],
    ["ay", "eɪ"],
    ["ai", "eɪ"],
    ["ee", "iː"],
    ["eh", "ɛ"],
    ["ih", "ɪ"],
    ["oh", "oʊ"],
    ["oo", "uː"],
    ["ow", "aʊ"],
    ["oy", "ɔɪ"],
    ["oi", "ɔɪ"],
    ["oe", "oʊ"],
    ["oa", "oʊ"],
    ["uh", "ʌ", "ə"],
    ["ew", "juː"],
    ["eu", "ø"],
    ["ur", "ɜːr", "ər"],
    ["er", "ɜːr", "ər"],
    ["ir", "ɜːr", "ər"],
    ["ar", "ɑːr"],
    ["or", "ɔːr"],
];

const consonantGraphemes: [string, string][] = [
    ["tch", "tʃ"],
    ["zh", "ʒ"],
    ["sh", "ʃ"],
    ["ch", "tʃ"],
    ["th", "θ"],
    ["dh", "ð"],
    ["ng", "ŋ"],
    ["kh", "x"],
    ["ts", "ts"],
    ["tz", "ts"],
    ["j", "dʒ"],
    ["g", "ɡ"],
    ["c", "k"],
    ["q", "k"],
    ["x", "ks"],
];

const singleVowels: Set<string> = new Set(["a", "e", "i", "o", "u"]);

/** Whether a guide reads as a plain respelling this can convert */
export function isRespelling(guide: string): boolean {
    const text: string = guide.trim();
    if (text.length === 0 || !/^[A-Za-z' -]+$/.test(text)) {
        return false;
    }

    // Reader directives and glosses, not sounds
    return !/\b(rhymes|like|as in|silent|emphasis|accent|stress)\b/i.test(text);
}

/** IPA for a guide, or the guide unchanged when it isn't a plain respelling */
export function respellingToIpa(guide: string): string {
    if (!isRespelling(guide)) {
        return guide;
    }

    return guide
        .trim()
        .split(/\s+/)
        .map((word) => {
            const syllables: string[] = word.split("-").filter((syllable) => syllable.replace(/'/g, "").length > 0);
            return syllables
                .map((syllable, index) => {
                    const stressed: boolean = isStressed(syllable);
                    const ipa: string = syllableToIpa(syllable.replace(/'/g, "").toLowerCase(), stressed);
                    if (stressed) {
                        return `ˈ${ipa}`;
                    }

                    // A dot between syllables, as dictionaries do; the stress mark is a break of its own
                    return index > 0 ? `.${ipa}` : ipa;
                })
                .join("");
        })
        .join(" ");
}

function isStressed(syllable: string): boolean {
    const letters: string = syllable.replace(/[^A-Za-z]/g, "");
    return letters.length >= 2 && letters === letters.toUpperCase();
}

// A silent final e makes the vowel before it long: "STYLE" is staɪl, "KITE" kaɪt, "MAKE" meɪk, "zoles" zoʊlz
const magicE = /^([^aeiouy]*)([aiouy])([^aeiouy]{1,2})e(s?)$/;
const longVowels: Record<string, string> = { a: "eɪ", i: "aɪ", y: "aɪ", o: "oʊ", u: "uː" };
// ...and after a vowel already spelled out it is just silent: "deece" is diːs
const silentFinalE = /^(.*(?:[aeiou]|[^aeiouy]y)[^aeiouy]{1,2})e(s?)$/;

/** Spelling a respelling borrows from English that the graphemes don't need to know about */
function normalizeSyllable(syllable: string): string {
    return (
        syllable
            .replace(/ck/g, "k")
            // "OCKS", "FOSS", "sulls": a doubled consonant is one sound
            .replace(/([b-df-hj-np-tv-z])\1/g, "$1")
            // A soft c: "deece", "cee"
            .replace(/c(?=[eiy])/g, "s")
            .replace(/^kn/, "n")
            // A trailing h after a long vowel adds nothing: "ooh", "eeh"
            .replace(/(oo|ee)h$/, "$1")
    );
}

function syllableToIpa(spelled: string, stressed: boolean): string {
    const syllable: string = normalizeSyllable(spelled);
    const plural = (ending: string): string => (ending === "s" ? "z" : "");
    const longE: RegExpExecArray | null = magicE.exec(syllable);
    if (longE != null) {
        return (
            syllableToIpa(longE[1], stressed) +
            longVowels[longE[2]] +
            syllableToIpa(longE[3], stressed) +
            plural(longE[4])
        );
    }

    const silentE: RegExpExecArray | null = silentFinalE.exec(syllable);
    if (silentE != null) {
        return syllableToIpa(silentE[1], stressed) + plural(silentE[2]);
    }

    let ipa = "";
    let index = 0;
    while (index < syllable.length) {
        const rest: string = syllable.substring(index);
        const atEnd = (length: number): boolean => index + length >= syllable.length;

        const vowel: [string, string, string?] | undefined = vowelGraphemes.find(([spelling]) =>
            rest.startsWith(spelling)
        );
        if (vowel != undefined) {
            ipa += !stressed && vowel[2] != undefined ? vowel[2] : vowel[1];
            index += vowel[0].length;
            continue;
        }

        const consonant: [string, string] | undefined = consonantGraphemes.find(([spelling]) =>
            rest.startsWith(spelling)
        );
        if (consonant != undefined) {
            ipa += consonant[1];
            index += consonant[0].length;
            continue;
        }

        const letter: string = syllable[index];
        if (letter === "y") {
            // "yah": a consonant before a vowel, and after one ("NOOY"); "by", "my": the vowel in "eye"; otherwise "ih"
            if (
                (index + 1 < syllable.length && isVowelLetter(syllable[index + 1])) ||
                (index > 0 && isVowelLetter(syllable[index - 1]))
            ) {
                ipa += "j";
            } else if (atEnd(1) && index > 0) {
                ipa += "aɪ";
            } else {
                ipa += "ɪ";
            }
        } else if (singleVowels.has(letter)) {
            ipa += singleVowelToIpa(letter, atEnd(1), stressed);
        } else {
            ipa += letter;
        }

        index++;
    }

    return ipa;
}

function isVowelLetter(letter: string | undefined): boolean {
    return letter != undefined && singleVowels.has(letter);
}

// A lone vowel letter: short in a closed syllable ("MON" is ɒ), long at the end of one ("lo" is oʊ)
function singleVowelToIpa(letter: string, endsSyllable: boolean, stressed: boolean): string {
    switch (letter) {
        case "a":
            return endsSyllable ? "ɑː" : "æ";
        case "e":
            return "ɛ";
        case "i":
            return endsSyllable ? "iː" : "ɪ";
        case "o":
            return endsSyllable ? "oʊ" : "ɒ";
        case "u":
            return endsSyllable ? "uː" : stressed ? "ʌ" : "ə";
        default:
            return letter;
    }
}
