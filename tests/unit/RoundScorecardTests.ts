import { expect } from "chai";

import * as RoundTiming from "src/scorecard/RoundTiming";
import { buildRoundScorecard, IRoundScorecard, sentenceStarts } from "src/scorecard/RoundScorecard";
import { watchRoundTiming } from "src/scorecard/watchRoundTiming";
import { detectVerbalStumble } from "src/components/ReaderFollowerSession";
import { VadProcessor, VoiceBurst } from "src/speech/VoiceActivityTracker";
import { AppState } from "src/state/AppState";
import { IBuzzPointPlacement } from "src/state/UIState";
import { Cycle } from "src/state/Cycle";
import * as GameFormats from "src/state/GameFormats";
import { Bonus, PacketState, Tossup } from "src/state/PacketState";
import { Player } from "src/state/TeamState";

let clock = 0;
const at = (ms: number): void => {
    clock = ms;
};

// Reads `words` from word `from` to `to` (inclusive) at one word every `msPerWord`, starting at `start`
function read(kind: "tossup" | "bonus", from: number, to: number, start: number, msPerWord: number): number {
    for (let word = from; word <= to; word++) {
        at(start + (word - from) * msPerWord);
        RoundTiming.recordReaderPosition(kind, word);
    }

    return clock;
}

const tossupWords: string[] = (
    "This composer wrote a famous mass. He served in Leipzig for decades. " +
    "J. S. Bach is the answer here? For ten points, name this composer."
).split(" ");

describe("RoundScorecardTests", () => {
    beforeEach(() => {
        clock = 0;
        RoundTiming.setRoundTimingClock(() => clock);
        RoundTiming.configureRoundTiming(true, `test-${Math.random()}`);
    });

    afterEach(() => {
        RoundTiming.configureRoundTiming(false, undefined);
    });

    it("splits sentences, skipping initials and abbreviations", () => {
        expect(sentenceStarts(tossupWords)).to.deep.equal([0, 6, 12, 19]);
        expect(sentenceStarts("Visit St. Louis. Then go home.".split(" "))).to.deep.equal([0, 3]);
    });

    it("records nothing until turned on with a key", () => {
        RoundTiming.configureRoundTiming(false, "off");
        RoundTiming.recordQuestionShown(0, 1);
        expect(RoundTiming.getRoundTiming()).to.be.undefined;
        RoundTiming.configureRoundTiming(true, undefined);
        expect(RoundTiming.isRoundTimingActive()).to.be.false;
    });

    it("times questions, answers, bonus parts, sentences and giveaway", () => {
        // Question 1: read at 300 ms a word, buzzed after the third sentence starts, ruled correct 2 s later
        at(1000);
        RoundTiming.recordQuestionShown(0, 1);
        RoundTiming.recordTossupWords(tossupWords);
        read("tossup", 0, 14, 3000, 300); // last word at 7200
        at(7400);
        RoundTiming.recordBuzzRecognized("buzzer");
        at(8600);
        RoundTiming.recordRulingHeard();
        at(9400);
        RoundTiming.recordRuling(true, 15, 10);

        // Its bonus: leadin of 4 words, parts of 5 words each
        RoundTiming.recordBonusWords(4, [5, 5, 5]);
        read("bonus", 0, 8, 10000, 300); // part 1 ends (word 8) at 12400
        read("bonus", 9, 13, 16400, 300); // part 2 starts 4 s later; ends at 17600
        read("bonus", 14, 18, 31600, 300); // part 3 starts 14 s later (over 12 s); ends at 32800
        at(35800);
        RoundTiming.recordBonusPartScored(2, 10); // last part scored 3 s after it was read

        // Question 2: shown at 37 s, first word heard at 41.8 s, dead tossup
        at(37000);
        RoundTiming.recordQuestionLeft(0);
        RoundTiming.recordQuestionShown(1, 2);
        RoundTiming.recordTossupWords(tossupWords);
        read("tossup", 0, 23, 41800, 300);

        const card: IRoundScorecard = buildRoundScorecard(RoundTiming.getRoundTiming()!);
        expect(card.questionsShown).to.equal(2);
        expect(card.questionsPlayed).to.equal(2);
        expect(card.convertedTossups).to.equal(1);
        expect(card.deadTossups).to.equal(1);
        // From the last part scored (35.8 s) to question 2's first word (41.8 s)
        expect(card.betweenQuestions.count).to.equal(1);
        expect(card.betweenQuestions.medianMs).to.equal(6000);
        expect(card.tossupAnswerWait.count).to.equal(1);
        expect(card.tossupAnswerWait.medianMs).to.equal(2000);
        expect(card.tossupAnswerWait.correctMedianMs).to.equal(2000);
        expect(card.rulingHeardToEntered.medianMs).to.equal(800);
        expect(card.bonusPartWait.count).to.equal(3);
        expect(card.bonusPartWait.longest.map((item) => item.ms)).to.deep.equal([14000]);
        expect(card.bonusPartWait.overLong).to.equal(1);
        expect(card.bonusPartWait.totalMs).to.equal(4000 + 14000 + 3000);
        expect(card.bonusDuration.count).to.equal(1);
        expect(card.bonusDuration.medianMs).to.equal(25800);

        const reading = card.reading!;
        expect(reading).to.not.be.undefined;
        expect(reading.coverage).to.equal(1);
        expect(Math.round(reading.wordsPerMinute!)).to.equal(200);
        // Question 1 timed 2 full sentences, question 2 timed all 4 (including the giveaway!)
        expect(reading.sentenceSeconds.count).to.equal(6);
        expect(reading.sentenceSeconds.medianMs).to.equal(1800);
        expect(reading.longPauses).to.be.empty;
        expect(reading.keptReading).to.be.empty;
        // Saved on word 15; read-along had the reader on word 14
        expect(reading.buzzNudges).to.equal(1);
    });

    it("notices real pauses and reading on after a buzz, while ignoring ASR skips and lag catch-up", () => {
        at(0);
        RoundTiming.recordQuestionShown(0, 1);
        RoundTiming.recordTossupWords(tossupWords);
        read("tossup", 0, 5, 1000, 300); // word 5 at 2500
        read("tossup", 6, 10, 5000, 300); // real 2.5 s stall after "mass." (word 10 at 6200)
        at(6300);
        RoundTiming.recordBuzzRecognized("buzzer");
        read("tossup", 11, 16, 7600, 200); // still reading 1.3-2.3 s after the buzz (6 words on)
        at(9000);
        RoundTiming.recordRuling(false, 10, -5);

        // Question 2: ASR skips 6 words smoothly in 2.4 s (NOT a pause) and flushes buffered words 1.1 s after buzz
        // up to ruling.position (NOT kept reading)
        at(20000);
        RoundTiming.recordQuestionLeft(0);
        RoundTiming.recordQuestionShown(1, 2);
        RoundTiming.recordTossupWords(tossupWords);
        read("tossup", 0, 4, 21000, 300); // word 4 at 22200
        at(24600);
        RoundTiming.recordReaderPosition("tossup", 10); // jumped 6 words in 2.4 s = 400 ms/word -> not a pause
        read("tossup", 11, 12, 24900, 300); // word 12 at 25200
        at(25300);
        RoundTiming.recordBuzzRecognized("buzzer");
        // 1.1 s later, ASR flushes words 13..16 that were spoken before the buzz; moderator marks buzz on word 16
        at(26400);
        RoundTiming.recordReaderPosition("tossup", 16);
        at(27500);
        RoundTiming.recordRuling(true, 16, 10);

        for (let cycle = 2; cycle < 5; cycle++) {
            at(10000 * (cycle + 2));
            RoundTiming.recordQuestionLeft(cycle - 1);
            RoundTiming.recordQuestionShown(cycle, cycle + 1);
            RoundTiming.recordTossupWords(tossupWords);
            read("tossup", 0, 23, clock + 1000, 300);
        }

        const reading = buildRoundScorecard(RoundTiming.getRoundTiming()!).reading!;
        expect(reading.longPauses.map((pause) => [pause.question, pause.ms])).to.deep.equal([[1, 2500]]);
        expect(reading.longPauses[0].detail).to.contain("mass.");
        expect(reading.keptReading.map((item) => item.question)).to.deep.equal([1]);
        expect(reading.keptReading[0].detail).to.equal("6 words on");
    });

    it("ignores accidental cleared buzzes so they do not poison wait times or kept-reading", () => {
        at(0);
        RoundTiming.recordQuestionShown(0, 1);
        RoundTiming.recordTossupWords(tossupWords);
        read("tossup", 0, 4, 1000, 300);
        at(2500);
        RoundTiming.recordBuzzRecognized("buzzer"); // accidental buzz
        at(3500);
        RoundTiming.recordBuzzCleared("buzzer");
        read("tossup", 5, 16, 4000, 300); // resumed reading normally (word 16 at 7300)
        at(7500);
        RoundTiming.recordBuzzRecognized("buzzer"); // real buzz
        at(9500);
        RoundTiming.recordRuling(true, 16, 10);

        const card: IRoundScorecard = buildRoundScorecard(RoundTiming.getRoundTiming()!);
        expect(card.tossupAnswerWait.count).to.equal(1);
        expect(card.tossupAnswerWait.medianMs).to.equal(2000);
        expect(card.reading?.keptReading).to.be.empty;
    });

    it("checks post-tossup 5 s wait on dead tossups and skips unmeasured 0/30 bonuses from dead air", () => {
        RoundTiming.recordGameFormat(true);
        // Q1: dead tossup, moderator moved on after only 3 s (short wait!)
        at(0);
        RoundTiming.recordQuestionShown(0, 1);
        RoundTiming.recordTossupWords(tossupWords);
        read("tossup", 0, 23, 1000, 300); // ends at 7900
        at(10900); // only 3 s after last word
        RoundTiming.recordQuestionLeft(0);

        // Q2: converted tossup, read-along off on bonus and team went 0/30 (35 s spent reading bonus)
        RoundTiming.recordQuestionShown(1, 2);
        RoundTiming.recordTossupWords(tossupWords);
        read("tossup", 0, 15, 12000, 300);
        at(17000);
        RoundTiming.recordBuzzRecognized("buzzer");
        at(19000);
        RoundTiming.recordRuling(true, 15, 10);
        // 35 s later, after reading a 0/30 bonus with no parts scored or traced, moderator moves to Q3
        at(54000);
        RoundTiming.recordQuestionLeft(1);

        // Q3: dead tossup, proper 6 s wait
        RoundTiming.recordQuestionShown(2, 3);
        RoundTiming.recordTossupWords(tossupWords);
        read("tossup", 0, 23, 56000, 300); // ends at 62900
        at(68900); // 6 s after last word
        RoundTiming.recordQuestionLeft(2);
        RoundTiming.recordQuestionShown(3, 4);

        const card: IRoundScorecard = buildRoundScorecard(RoundTiming.getRoundTiming()!);
        // Trailing untouched Q4 is not counted as played
        expect(card.questionsShown).to.equal(4);
        expect(card.questionsPlayed).to.equal(3);
        // Q1's 3 s dead-tossup wait is flagged as short; Q3's 6 s wait is fine
        expect(card.deadTossupWait.count).to.equal(2);
        expect(card.deadTossupWait.shortWaits.map((w) => [w.question, w.ms])).to.deep.equal([[1, 3000]]);
        // Q2 -> Q3 (unmeasured 0/30 bonus) was NOT miscounted as a 35 s dead-air gap
        expect(card.betweenQuestions.longest.every((g) => g.question !== 3)).to.be.true;
    });

    it("measures giveaway speed, power vs post-power speed, post-neg resume, and rebound speed", () => {
        for (let cycle = 0; cycle < 3; cycle++) {
            const base = cycle * 40000;
            at(base);
            RoundTiming.recordQuestionShown(cycle, cycle + 1);
            // Power mark at word 12 (start of sentence 3)
            RoundTiming.recordTossupWords(tossupWords, 12);
            // In-power (words 0..11) at 400 ms/word (150 WPM)
            read("tossup", 0, 11, base + 1000, 400); // word 11 at base + 5400
            // Wrong buzz at word 11
            at(base + 5600);
            RoundTiming.recordBuzzRecognized("buzzer");
            at(base + 7600);
            RoundTiming.recordRuling(false, 11, -5);
            // Resumes 2.4 s later on word 12; post-power / rebound (words 12..18) at 300 ms/word (200 WPM)
            read("tossup", 12, 18, base + 10000, 300); // word 18 at base + 11800
            // Giveaway sentence (words 19..23) rushed at 200 ms/word (300 WPM)
            read("tossup", 19, 23, base + 12100, 200);
            at(base + 18000);
            RoundTiming.recordQuestionLeft(cycle);
        }

        const card: IRoundScorecard = buildRoundScorecard(RoundTiming.getRoundTiming()!);
        expect(card.postNegResume.count).to.equal(3);
        expect(card.postNegResume.medianMs).to.equal(2400);

        const reading = card.reading!;
        expect(reading.powerPaceRatio).to.be.greaterThan(1.3);
        expect(reading.reboundPaceRatio).to.be.greaterThan(1.3);
        expect(reading.giveawayPaceRatio).to.be.greaterThan(1.3);
    });

    it("hides reading numbers when read-along heard too little", () => {
        for (let cycle = 0; cycle < 4; cycle++) {
            at(cycle * 20000);
            RoundTiming.recordQuestionShown(cycle, cycle + 1);
            RoundTiming.recordTossupWords(tossupWords);
            if (cycle === 0) {
                read("tossup", 0, 23, clock + 1000, 300);
            }
            at(cycle * 20000 + 15000);
            RoundTiming.recordQuestionLeft(cycle);
        }

        const card: IRoundScorecard = buildRoundScorecard(RoundTiming.getRoundTiming()!);
        expect(card.reading).to.be.undefined;
        expect(card.readingHiddenBecause).to.contain("1 of 4");
        // Without read-along, time between questions runs to the next question being shown
        expect(card.betweenQuestions.count).to.equal(3);
    });

    it("does not count an untouched next question against read-along coverage", () => {
        at(0);
        RoundTiming.recordQuestionShown(0, 1);
        RoundTiming.recordTossupWords(tossupWords);
        read("tossup", 0, 23, 1000, 300);
        at(12000);
        RoundTiming.recordQuestionLeft(0);
        // Moved onto Q2, words registered on mount, haven't started reading Q2 yet
        RoundTiming.recordQuestionShown(1, 2);
        RoundTiming.recordTossupWords(tossupWords);

        const card: IRoundScorecard = buildRoundScorecard(RoundTiming.getRoundTiming()!);
        expect(card.reading).to.not.be.undefined;
        expect(card.reading!.tossupsHeard).to.equal(1);
        expect(card.reading!.tossupsEligible).to.equal(1);
        expect(card.reading!.coverage).to.equal(1);
    });

    it("uses local VAD for stop-on-buzz, inter-sentence beat, dead-tossup silence, and bonus conferring", () => {
        // Q1: converted tossup with Klaxon buzz + VAD bursts + bonus conferring silence
        at(0);
        RoundTiming.recordQuestionShown(0, 1);
        RoundTiming.recordTossupWords(tossupWords);
        // Sentence 1 (0..5) spoken 1000..2500, 600 ms beat, sentence 2 (6..11) spoken 3100..4700
        RoundTiming.recordVoiceBurst("tossup", [1000, 2500, -18]);
        RoundTiming.recordVoiceBurst("tossup", [3100, 5050, -18]);
        read("tossup", 0, 5, 1300, 300); // word 5 at 2800
        read("tossup", 6, 11, 3400, 300); // boundary at 3400 (600 ms VAD gap in window), word 11 at 4900
        at(4700);
        RoundTiming.recordBuzzRecognized("buzzer"); // active burst ends at 5050 -> 350 ms stop reaction!
        at(6700);
        RoundTiming.recordRuling(true, 11, 10);

        // Bonus: leadin (4) + 3 parts (5 each), VAD shows 5.2 s conferring silence on part 1, 2.5 s on missed part 2,
        // and 4.0 s on part 3
        RoundTiming.recordBonusWords(4, [5, 5, 5]);
        RoundTiming.recordVoiceBurst("bonus", [10000, 12200, -18]); // reading leadin + part 1
        RoundTiming.recordVoiceBurst("bonus", [17400, 18500, -18]); // prompting/ruling after 5.2 s silence
        RoundTiming.recordVoiceBurst("bonus", [19000, 20500, -18]); // reading part 2
        RoundTiming.recordVoiceBurst("bonus", [23000, 23600, -18]); // moving on after only 2.5 s silence (short!)
        RoundTiming.recordVoiceBurst("bonus", [24100, 25000, -18]); // reading part 3 -> 4.0 s silence until movedOnAt 29000
        read("bonus", 0, 8, 10200, 300); // part 1 ends at 12600
        at(18000);
        RoundTiming.recordBonusPartScored(0, 10);
        read("bonus", 9, 13, 19200, 300); // part 2 ends at 20400
        read("bonus", 14, 18, 24200, 300); // part 3 ends at 25400
        at(29000);
        RoundTiming.recordQuestionLeft(0);

        // Q2: dead tossup where VAD voice ends at 37000 and moderator calls "Time" at 42200 (5.2 s exact silence)
        RoundTiming.recordQuestionShown(1, 2);
        RoundTiming.recordTossupWords(tossupWords);
        RoundTiming.recordVoiceBurst("tossup", [31000, 37000, -19]);
        RoundTiming.recordVoiceBurst("tossup", [42200, 44000, -19]);
        read("tossup", 0, 23, 31400, 280); // word 23 at 37840 (840 ms ASR lag)
        at(45000);
        RoundTiming.recordQuestionLeft(1);

        const card: IRoundScorecard = buildRoundScorecard(RoundTiming.getRoundTiming()!);
        expect(card.deadTossupWait.fromVoice).to.be.true;
        expect(card.deadTossupWait.count).to.equal(1);
        expect(card.deadTossupWait.medianMs).to.equal(5200);
        expect(card.deadTossupWait.shortWaits).to.be.empty;

        expect(card.bonusConferWait.count).to.equal(3);
        expect(card.bonusConferWait.medianMs).to.equal(4000);
        expect(card.bonusConferWait.shortUnconverted.map((i) => i.ms)).to.deep.equal([2500]);

        const reading = card.reading!;
        expect(reading.stopOnBuzz.count).to.equal(1);
        expect(reading.stopOnBuzz.medianMs).to.equal(350);
        // Q1 has a 600 ms beat between sentences 1 and 2; Q2's single continuous burst bridges 3 boundaries (0 ms)
        expect(reading.sentencePause.count).to.equal(4);
        expect(reading.sentencePause.longest[0].ms).to.equal(600);
    });

    it("tracks pronunciation-guide and proper-noun stumbles and hesitations", () => {
        const guidedTossup: string[] = (
            "This painter Mondrian painted grids in Paris before moving to New York."
        ).split(" ");
        // Index 2 = "Mondrian" (guided), index 6 = "Paris" (proper noun)
        at(0);
        RoundTiming.recordQuestionShown(0, 1);
        RoundTiming.recordTossupWords(guidedTossup, undefined, [2]);
        read("tossup", 0, 1, 1000, 300); // word 1 at 1300
        read("tossup", 2, 5, 2900, 300); // 1.6 s hesitation right before guided word "Mondrian"! (word 5 at 3800)
        read("tossup", 6, 11, 4100, 300);
        // Verbal repeat stumble on proper noun "Paris" (index 6)
        at(4300);
        RoundTiming.recordStumble(6, "repeat");

        const reading = buildRoundScorecard(RoundTiming.getRoundTiming()!).reading!;
        expect(reading.hardWordStumbles.total).to.equal(2);
        expect(reading.hardWordStumbles.atGuides).to.equal(1);
        expect(reading.hardWordStumbles.atNames).to.equal(1);
        expect(reading.hardWordStumbles.items[0].word).to.equal("Mondrian");
        expect(reading.hardWordStumbles.items[0].target).to.equal("guide");
        expect(reading.hardWordStumbles.items[1].word).to.equal("Paris");
        expect(reading.hardWordStumbles.items[1].kind).to.equal("repeat");
    });
});

describe("VadAndStumbleUnitTests", () => {
    it("VadProcessor detects speech bursts with hysteresis and ignores short clicks", () => {
        const bursts: VoiceBurst[] = [];
        const vad = new VadProcessor((b) => bursts.push(b));

        // 10 quiet frames at -60 dB
        for (let t = 0; t < 400; t += 40) {
            vad.processFrame(-60, t);
        }
        // Single loud click (40 ms) -> ignored
        vad.processFrame(-15, 400);
        vad.processFrame(-60, 440);
        // Speech burst from 500 to 1100 (16 frames at -20 dB), followed by 360 ms of quiet
        for (let t = 500; t <= 1100; t += 40) {
            vad.processFrame(-20, t);
        }
        for (let t = 1140; t <= 1500; t += 40) {
            vad.processFrame(-60, t);
        }

        expect(bursts.length).to.equal(1);
        expect(bursts[0][0]).to.equal(500);
        expect(bursts[0][1]).to.equal(1100);
        expect(bursts[0][2]).to.be.closeTo(-20, 0.5);
    });

    it("detectVerbalStumble catches repeated content words and self-corrections without false positives", () => {
        const target = "This composer wrote a famous mass in Leipzig for Bach".split(" ");
        expect(detectVerbalStumble(["in", "Leipzig", "Leipzig", "for"], target, 7)).to.deep.equal({
            wordIndex: 7,
            kind: "repeat",
        });
        expect(detectVerbalStumble(["famous", "sorry", "mass"], target, 5)).to.deep.equal({
            wordIndex: 5,
            kind: "correction",
        });
        // Stopwords and clean reading do not trigger
        expect(detectVerbalStumble(["this", "this", "composer"], target, 2)).to.be.undefined;
        expect(detectVerbalStumble(["This", "composer", "wrote", "a", "famous", "mass"], target, 5)).to.be.undefined;
    });
});

describe("watchRoundTimingTests", () => {
    it("records the question on screen, rulings, bonus parts, Space, Escape cancels, and leftAt", () => {
        let now = 1000;
        RoundTiming.setRoundTimingClock(() => now);
        const key = `watch-${Math.random()}`;
        RoundTiming.configureRoundTiming(true, key);

        const appState: AppState = new AppState();
        // Started before the game loads, as on the page
        const dispose = watchRoundTiming(appState);
        appState.game.addNewPlayers([new Player("Alice", "Alpha", true), new Player("Bob", "Beta", true)]);
        const packet: PacketState = new PacketState();
        packet.setTossups([new Tossup("First question here.", "A"), new Tossup("Second question here.", "B")]);
        packet.setBonuses([
            new Bonus("Leadin.", [
                { question: "One?", answer: "a", value: 10 },
                { question: "Two?", answer: "b", value: 10 },
            ]),
            new Bonus("Leadin two.", []),
        ]);
        appState.game.loadPacket(packet);
        appState.uiState.toggleRoundScorecard();

        try {
            RoundTiming.recordQuestionShown(0, 1);
            // Accidental Space then Escape without a ruling -> recorded as cleared
            now = 1500;
            appState.uiState.startBuzzPointPlacement({ startTime: 1500, startLivePosition: -1 } as IBuzzPointPlacement);
            now = 1800;
            appState.uiState.endBuzzPointPlacement();

            now = 2000;
            appState.uiState.startBuzzPointPlacement({ startTime: 2000, startLivePosition: -1 } as IBuzzPointPlacement);
            now = 3000;
            const cycle: Cycle = appState.game.cycles[0];
            cycle.addWrongBuzz(
                { player: appState.game.players[1], points: -5, position: 1, isLastWord: false },
                0,
                GameFormats.ACFGameFormat
            );
            now = 4000;
            cycle.addCorrectBuzz(
                { player: appState.game.players[0], points: 10, position: 2, isLastWord: false },
                0,
                GameFormats.ACFGameFormat,
                0,
                2
            );
            now = 5000;
            cycle.setBonusPartAnswer(1, "Alpha", 10);
            now = 6000;
            appState.uiState.setCycleIndex(1);

            const log = RoundTiming.getRoundTiming(key)!;
            expect(log.hasBonuses).to.be.true;
            expect(log.questions[0].recognized).to.deep.equal([1500, 2000]);
            expect(log.questions[0].cleared).to.deep.equal([1800]);
            const q = log.questions[0];
            expect(q.rulings).to.deep.equal([
                { at: 3000, correct: false, position: 1, points: -5 },
                { at: 4000, correct: true, position: 2, points: 10 },
            ]);
            expect(q.bonus?.scored[1]).to.equal(5000);
            expect(q.bonus?.partPoints?.[1]).to.equal(10);
            expect(q.leftAt).to.equal(6000);
            expect(log.questions[1]?.shownAt).to.equal(6000);
        } finally {
            dispose();
            RoundTiming.configureRoundTiming(false, undefined);
        }
    });
});
