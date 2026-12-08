import { expect } from "chai";

import * as GameFormats from "src/state/GameFormats";
import { ITossupWord, Tossup } from "src/state/PacketState";
import {
    buildReadingLayout,
    clueLinesOf,
    cluesOf,
    guideSyllables,
    guideTextOf,
    IGuidedUnit,
    IReadingLayout,
    phrasesOf,
    ReadingUnit,
} from "src/components/ClueLines";

const format = GameFormats.ACFGameFormat;

function layoutOf(question: string): IReadingLayout {
    const words: ITossupWord[] = new Tossup(question, "answer").getWords(format);
    return buildReadingLayout(
        words,
        format.powers.map((power) => power.marker)
    );
}

function wordsText(words: ITossupWord[]): string {
    return words.map((word) => word.word.map((segment) => segment.text).join("")).join(" ");
}

function guided(units: ReadingUnit[]): IGuidedUnit[] {
    return units.filter((unit): unit is IGuidedUnit => unit.kind === "guided");
}

function splitClueTexts(question: string, splitSentences = true): string[] {
    return clueLinesOf(layoutOf(question).units, splitSentences).map((clue) =>
        clue.map((phrase) => phrase.units.map((unit) => unit.text).join(" ")).join(" ")
    );
}

function clueTexts(question: string): string[] {
    return cluesOf(phrasesOf(layoutOf(question).units)).map((clue) =>
        clue.map((phrase) => phrase.units.map((unit) => unit.text).join(" ")).join(" / ")
    );
}

const mondrian =
    "<b>David Shapiro published a history of flower paintings this artist kept secret for 20 years. In the 2010s, " +
    "X-ray photography revealed that an ochre and gray-colored painting by this artist was patterned around the " +
    "golden ratio. Six “shift dresses” created by Yves Saint Laurent </b>(“eev san lo-RON”)<b> were inspired by " +
    "this painter. In 2022, curators discovered that a tattered work by this painter had been hanging (*) </b>upside " +
    "down for 80 years. This painter used canvases tilted 45 degrees to create a set of mostly white “lozenges.” " +
    "After breaking with Theo van Doesburg (“TAY-oh von DOOZ-burk”), this hater of diagonal lines created red, " +
    "yellow, and blue rectangles encased within black grids. For 10 points, what co-founder of De Stijl " +
    "(“duh STYLE”) painted <em>Broadway Boogie Woogie</em>?";

describe("ClueLinesTests", () => {
    describe("guides", () => {
        it("A guide with no anchor covers as many words as it has", () => {
            const guides: IGuidedUnit[] = guided(layoutOf(mondrian).units);
            expect(guides.map((unit) => wordsText(unit.words))).to.deep.equal([
                "Yves Saint Laurent",
                "Theo van Doesburg",
                "De Stijl",
            ]);
            expect(guides.map((unit) => unit.guide)).to.deep.equal([
                "eev san lo-RON",
                "TAY-oh von DOOZ-burk",
                "duh STYLE",
            ]);
        });
        it("A one-word guide covers a whole name when its syllables do", () => {
            const covered = (question: string): string[] =>
                guided(layoutOf(question).units).map((unit) => wordsText(unit.words));
            expect(
                covered("This name was adopted by François-Noël Babeuf (“frah-swah-no-ell-bah-buff”), who led it.")
            ).to.deep.equal(["François-Noël Babeuf"]);
            // ...but a guide for the surname alone stays on it
            expect(covered("A urinal by Marcel Duchamp (“doo-SHAHM”) was signed.")).to.deep.equal(["Duchamp"]);
            expect(covered("The psychologist Wilhelm Wundt (“VOONT”) founded a lab.")).to.deep.equal(["Wundt"]);
            // ...and never reaches past a lowercase word that isn't part of a name
            expect(covered("He met the painter Rothko (“ROTH-koh”) once.")).to.deep.equal(["Rothko"]);
            expect(covered("A play by Pierre de Marivaux (“pyair duh mah-ree-VOH”) opened.")).to.deep.equal([
                "Pierre de Marivaux",
            ]);
        });

        it("A guide that says a symbol aloud covers the symbol alone", () => {
            const covered = (question: string): string[] =>
                guided(layoutOf(question).units).map((unit) => wordsText(unit.words));
            expect(covered("A tail is added to the 3’ (“three prime”) end of it.")).to.deep.equal(["3’"]);
            expect(covered("Used ones include HindIII (“hindi three”) and others.")).to.deep.equal(["HindIII"]);
            expect(covered("Algorithms are based on an O(N3) (“big O of N cubed”) method.")).to.deep.equal(["O(N3)"]);
            expect(covered("Letting dx/dt (“D-X-D-T”) equal P works.")).to.deep.equal(["dx/dt"]);
            expect(covered("The iconic Roland TR-808 (“eight oh eight”) kick drum.")).to.deep.equal(["TR-808"]);
            // ...but an acronym can end a name, and a roman numeral is part of one
            expect(covered("The rapper Juice WRLD (“juice world”) died.")).to.deep.equal(["Juice WRLD"]);
            expect(covered("It was ruled by Moshoeshoe II (“MAH-shway-shway the second”) then.")).to.deep.equal([
                "Moshoeshoe II",
            ]);
            // ...and a name with a capital inside isn't a symbol
            expect(covered("He played Kareem Abdul-Jabbar (“kuh-REEM ab-DOOL-juh-BAR”) once.")).to.deep.equal([
                "Kareem Abdul-Jabbar",
            ]);
        });

        it("A guide never covers the power marker or starts on a small word", () => {
            const covered = (question: string): string[] =>
                guided(layoutOf(question).units).map((unit) => wordsText(unit.words));
            expect(covered("The Twitter account (*) @projectexile7 (“at project exile seven”) used it.")).to.deep.equal([
                "@projectexile7",
            ]);
            expect(covered("It moves the (*) Fo (“F sub O”) subunit.")).to.deep.equal(["Fo"]);
            expect(
                covered("A xanthene compound whose isothiocyanate (“EYE-soh-thy-uh SYE-uh-nayt”) is used.")
            ).to.deep.equal(["isothiocyanate"]);
            expect(covered("The Coalition-Skaikru (“sky crew”) conflicts began.")).to.deep.equal(["Coalition-Skaikru"]);
            // ...but small words inside a name, and a title's first word, stay
            expect(covered("A poem by Thérèse of Lisieux (“tay-REZ of leez-YUH”) is short.")).to.deep.equal([
                "Thérèse of Lisieux",
            ]);
            expect(covered("He set In taberna quando sumus (“een tah-BAIR-nah KWAN-doh SOO-moose”) here.")).to.deep.equal(
                ["In taberna quando sumus"]
            );
        });

        it("Punctuation after the guide stays with the words", () => {
            const doesburg: IGuidedUnit = guided(layoutOf(mondrian).units)[1];
            expect(doesburg.tail.map((segment) => segment.text).join("")).to.equal(",");
            expect(doesburg.text).to.equal("Theo van Doesburg,");
        });

        it("A guide doesn't reach back past punctuation", () => {
            const guides: IGuidedUnit[] = guided(layoutOf('He painted, Mondrian ("MON-dree-ahn ok") said.').units);
            expect(guides.map((unit) => wordsText(unit.words))).to.deep.equal(["Mondrian"]);
        });

        it("A guide covers its anchored words when the packet has them", () => {
            const units: ReadingUnit[] = layoutOf(
                'The painter <pg>Piet Mondrian</pg> ("peet MON-dree-ahn") lived in Paris.'
            ).units;
            const guides: IGuidedUnit[] = guided(units);
            expect(guides).to.have.length(1);
            expect(wordsText(guides[0].words)).to.equal("Piet Mondrian");
            expect(guides[0].anchored).to.deep.equal([true, true]);
        });

        it("An anchor wins over the word count", () => {
            // Three words in the guide, but the packet says it covers only one
            const guides: IGuidedUnit[] = guided(
                layoutOf('Works by Yves Saint <pg>Laurent</pg> ("lo RON x") were shown.').units
            );
            expect(wordsText(guides[0].words)).to.equal("Laurent");
        });

        it("Words between an anchor and its guide go with it, unmarked", () => {
            const guides: IGuidedUnit[] = guided(
                layoutOf('He met <pg>Diderot</pg> himself ("DID-er-OW") there.').units
            );
            expect(wordsText(guides[0].words)).to.equal("Diderot himself");
            expect(guides[0].anchored).to.deep.equal([true, false]);
        });

        it("Buzzable words keep their indexes", () => {
            const words: ITossupWord[] = new Tossup(mondrian, "a").getWords(format);
            const layout: IReadingLayout = layoutOf(mondrian);
            const indexes: number[] = [];
            for (const unit of layout.units) {
                const unitWords: ITossupWord[] =
                    unit.kind === "word" ? [unit.word] : unit.kind === "guided" ? unit.words : unit.words;
                for (const word of unitWords) {
                    if (word.canBuzzOn) {
                        indexes.push(word.wordIndex);
                    }
                }
            }

            const expected: number[] = words
                .filter((word) => word.canBuzzOn && !word.isLastWord)
                .map((word) => (word.canBuzzOn ? word.wordIndex : -1));
            expect(indexes).to.deep.equal(expected);
            expect(layout.end?.canBuzzOn && layout.end.isLastWord).to.equal(true);
        });

        it("Reader directives aren't guides", () => {
            const layout: IReadingLayout = layoutOf("This word (emphasize) matters here.");
            expect(guided(layout.units)).to.have.length(0);
            expect(layout.units.some((unit) => unit.kind === "other")).to.equal(true);
        });

        it("Guide text loses its markers", () => {
            expect(guideTextOf("(“eev san lo-RON”)")).to.equal("eev san lo-RON");
            expect(guideTextOf('("GOH-tee-ay")')).to.equal("GOH-tee-ay");
        });

        it("Stressed syllables are the capitalized ones", () => {
            expect(guideSyllables("TAY-oh von DOOZ-burk")).to.deep.equal([
                { text: "TAY", stressed: true },
                { text: "·", stressed: false },
                { text: "oh", stressed: false },
                { text: " ", stressed: false },
                { text: "von", stressed: false },
                { text: " ", stressed: false },
                { text: "DOOZ", stressed: true },
                { text: "·", stressed: false },
                { text: "burk", stressed: false },
            ]);
        });
    });

    describe("clue lines", () => {
        it("Splits the tossup into the preview's clues", () => {
            const clues: string[] = clueTexts(mondrian);
            expect(clues).to.have.length(7);
            expect(clues[0]).to.equal(
                "David Shapiro published a history of flower paintings this artist kept secret for 20 years."
            );
            expect(clues[1]).to.match(/^In the 2010s,/);
            expect(clues[2]).to.match(/^Six “shift dresses” created by Yves Saint Laurent were inspired/);
            expect(clues[3]).to.match(/^In 2022,.*\(\*\) upside down for 80 years\.$/);
            expect(clues[4]).to.match(/^This painter used canvases/);
            expect(clues[5]).to.match(/^After breaking with Theo van Doesburg, \/ this hater/);
            expect(clues[clues.length - 1]).to.match(/^For 10 points, what co-founder of De Stijl painted/);
        });

        it("The power marker doesn't split a clue", () => {
            const clues: string[] = clueTexts(
                "A curator born in this country built an archive and was named (*) Harald Szeemann " +
                    '("ZAY-mahn"). For 10 points, name this country.'
            );
            expect(clues).to.have.length(2);
            expect(clues[0]).to.contain("(*) Harald Szeemann.");
        });

        it("Keeps a non-buzzable power marker in its clue in a format with powers", () => {
            const pace = GameFormats.PACEGameFormat;
            const words: ITossupWord[] = new Tossup(mondrian, "a").getWords(pace);
            const layout: IReadingLayout = buildReadingLayout(
                words,
                pace.powers.map((power) => power.marker)
            );
            const power = layout.units.find((unit) => unit.text === "(*)");
            expect(power?.kind === "word" && !power.word.canBuzzOn && power.isPower).to.equal(true);
            const clue = cluesOf(phrasesOf(layout.units))[3];
            const text: string = clue.map((phrase) => phrase.units.map((unit) => unit.text).join(" ")).join(" ");
            expect(text).to.match(/hanging \(\*\) upside down for 80 years\.$/);
        });

        it("A list doesn't break at its commas", () => {
            const clue: string = clueTexts(mondrian)[5];
            expect(clue).to.contain("red, yellow, and blue rectangles");
        });

        it("Starts a clue at For 10 points even without a sentence end before it", () => {
            const clues: string[] = clueTexts("This man did a thing; For 10 points, name him.");
            expect(clues[clues.length - 1]).to.match(/^For 10 points/);
        });

        it("Doesn't end a clue at an abbreviation", () => {
            const clues: string[] = clueTexts(
                "This saint visited St. Louis and then left the city. For 10 points, who?"
            );
            expect(clues).to.have.length(2);
        });

        it("Ends a sentence at a single capital after a lowercase word", () => {
            expect(
                clueTexts(
                    "Radars measure the reflectivity factor Z. Before it was used, forecasters relied on spotters. " +
                        "For 10 points, name this."
                )
            ).to.deep.equal([
                "Radars measure the reflectivity factor Z.",
                "Before it was used, / forecasters relied on spotters.",
                "For 10 points, name this.",
            ]);
        });

        it("Doesn't end a sentence at an initial", () => {
            expect(
                clueTexts("This man shot John F. Kennedy in Dallas. For 10 points, name this assassin.")
            ).to.have.length(2);
            expect(
                clueTexts("This book was written by W. E. B. Du Bois in 1903. For 10 points, name this book.")
            ).to.have.length(2);
        });
    });

    describe("clue lines split inside sentences", () => {
        const twoClauses =
            "This composer's second symphony was premiered in Vienna by a young orchestra; his opera about a " +
            "doomed sailor was booed off the stage in Paris. For 10 points, name this composer.";

        it("Starts a clue at an independent clause after a semicolon", () => {
            expect(splitClueTexts(twoClauses)).to.deep.equal([
                "This composer's second symphony was premiered in Vienna by a young orchestra;",
                "his opera about a doomed sailor was booed off the stage in Paris.",
                "For 10 points, name this composer.",
            ]);
        });

        it("Starts a clue at a relative clause that carries its own clue", () => {
            const clues: string[] = splitClueTexts(
                "This philosopher quoted the jurist William Barclay, who argued against the Monarchomachs, in a " +
                    "chapter about the dissolution of government. For 10 points, name this philosopher."
            );
            expect(clues[0]).to.equal("This philosopher quoted the jurist William Barclay,");
            expect(clues[1]).to.match(/^who argued against the Monarchomachs/);
        });

        it("Marks only the clues that carry on a sentence, which are shown indented", () => {
            const clues = clueLinesOf(layoutOf(twoClauses).units, true);
            expect(clues.map((clue) => clue[0].midSentence === true)).to.deep.equal([false, true, false]);
        });

        it("Keeps sentences whole when turned off", () => {
            expect(splitClueTexts(twoClauses, false)).to.have.length(2);
        });

        it("Doesn't split a list, or a prepositional phrase that completes the clause", () => {
            expect(splitClueTexts(mondrian)).to.deep.equal(splitClueTexts(mondrian, false));
        });

        it("Never splits after a word a phrase can't end on", () => {
            const clues: string[] = splitClueTexts(
                "This process requires a donor site, an acceptor site, and a branch point, the last of which is " +
                    "required to form a lariat. For 10 points, name this process."
            );
            expect(clues.some((clue) => /^which/.test(clue))).to.be.false;
        });

        it("Splits only where the writer put a comma, semicolon or colon", () => {
            // The model alone gives the gap before "when" 0.60; with no pause there the second line read as a
            // sentence broken in two
            const chromium =
                "Heightened levels of this minority element in duplex mixtures make them susceptible to " +
                "embrittlement around 475 degrees Celsius when this minority element undergoes spinodal decomposition " +
                "into an enriched nanophase. For 10 points, name this transition metal.";
            expect(splitClueTexts(chromium)).to.deep.equal(splitClueTexts(chromium, false));
        });

        it("Leaves every new line at least six words long", () => {
            const clues: string[] = splitClueTexts(
                "Lines describing an allegory on the banks of the Nile appear in a play by this author in which " +
                    "Jack Absolute disguises himself as the penniless Ensign Beverley to pursue Lydia Languish, " +
                    "whose guardian is the comic Mrs. Malaprop. For 10 points, name this playwright."
            );
            for (const clue of clues.slice(0, -1)) {
                expect(clue.split(" ").length, clue).to.be.at.least(6);
            }
        });
    });
});
