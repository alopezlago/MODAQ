// Experimental: the moderator scorecard, computed from the timings RoundTiming.ts recorded. Describes, never
// grades: times and counts, with the few questions worth a second look. Reading items are left out when
// read-along heard too little of the round to be trusted.

import {
    IRoundTimingLog,
    IRoundTimingQuestion,
    IRoundTimingRuling,
    TimedPosition,
    VoiceBurst,
} from "./RoundTiming";

// Gaps up to a minute are normal transitions between questions; longer gaps (up to 10 min) are listed separately
// as breaks (halftime score checks, timeouts, protests) so they don't skew dead-air averages.
const maximumTransitionGapMs = 60 * 1000;
const maximumBreakMs = 10 * 60 * 1000;

// Tossups read-along must have heard for its numbers to show
const minimumCoverage = 0.6;

// Excess silence (beyond expected reading time for words spanned) before flagging a mid-tossup pause
const longPauseMs = 2000;

// Bonus part turnaround (end of part -> start of next part) includes ~5 s conferring + answer + ruling + "For 10 points".
// Over 12 s is long; unconverted parts under 3.5 s may be quick passes or cutting conferring short of 5 s.
export const bonusPartLongMs = 12000;
export const bonusPartShortMissedMs = 3500;

// True bonus conferring silence (from VAD voice stop to next voice start): standard rule is 5 s
export const bonusConferLongMs = 8500;
export const bonusConferShortMissedMs = 3500;

// VAD stop-on-buzz reaction time past this is listed (human reaction + finishing a syllable is ~200-500 ms)
const slowStopOnBuzzMs = 800;

// Mid-sentence hesitation threshold before a pronunciation guide or proper noun
const hardWordHesitationMs = 1000;
const hardWordVadSilenceMs = 800;

// Standard post-tossup wait before calling time on a dead tossup is 5 s
export const deadTossupShortWaitMs = 4500;
const deadTossupLongWaitMs = 12000;

// Gaps between questions past this are listed as longest
const longTransitionGapMs = 10000;

// Answer waits on tossups past this are listed (3 s to start + speaking + ruling is typically 2-6 s)
const longTossupWaitMs = 7000;

// Resuming reading after a wrong mid-tossup buzz past this is listed
const longPostNegResumeMs = 6000;

// ASR latency window after a buzz: words arriving inside 1 s may just be buffered speech spoken before the buzz.
// Reading past ruling.position + 2 after 1 s, or advancing 3+ words past the settled position after 1.5 s, means
// the reader genuinely kept reading after the buzz.
const keptReadingSettleMs = 1000;
const keptReadingContinuedMs = 1500;

// Minimum span for a reading segment's WPM to be meaningful (avoids noisy 4-word bursts on early powers)
const minimumPaceWords = 8;
const minimumPaceMs = 2000;

export interface ITimedItem {
    // 1-based question number (the cycle)
    question: number;
    ms: number;
    // Extra context: the word, the bonus part, the outcome
    detail?: string;
}

export interface ITimingSummary {
    count: number;
    medianMs?: number;
    averageMs?: number;
    totalMs?: number;
    longest: ITimedItem[];
}

export interface ITossupAnswerSummary extends ITimingSummary {
    correctMedianMs?: number;
    wrongMedianMs?: number;
}

export interface IBonusPartSummary extends ITimingSummary {
    overLong: number;
    shortUnconverted: ITimedItem[];
}

export interface IBonusConferSummary extends ITimingSummary {
    overLong: number;
    shortUnconverted: ITimedItem[];
}

export interface IDeadTossupWaitSummary extends ITimingSummary {
    shortWaits: ITimedItem[];
    fromVoice: boolean;
}

export interface IStumbleItem {
    question: number;
    word: string;
    wordIndex: number;
    target: "guide" | "name" | "other";
    kind: "hesitation" | "repeat" | "correction";
    ms?: number;
}

export interface IHardWordSummary {
    total: number;
    atGuides: number;
    atNames: number;
    atOther: number;
    items: IStumbleItem[];
}

export interface ISentencePace {
    question: number;
    sentence: number;
    words: number;
    ms: number;
    wordsPerSecond: number;
    isGiveaway?: boolean;
}

export interface IRoundScorecard {
    questionsShown: number;
    questionsPlayed: number;
    convertedTossups: number;
    deadTossups: number;
    roundMs?: number;
    msPerQuestion?: number;
    betweenQuestions: ITimingSummary;
    breaks: ITimedItem[];
    deadTossupWait: IDeadTossupWaitSummary;
    tossupAnswerWait: ITossupAnswerSummary;
    postNegResume: ITimingSummary;
    bonusPartWait: IBonusPartSummary;
    bonusConferWait: IBonusConferSummary;
    bonusDuration: ITimingSummary;
    rulingHeardToEntered: ITimingSummary;
    reading: IReadingScorecard | undefined;
    // Why reading items are missing, when they are
    readingHiddenBecause?: string;
}

export interface IReadingScorecard {
    coverage: number;
    tossupsHeard: number;
    tossupsEligible: number;
    wordsPerMinute?: number;
    // Interquartile range [25th, 75th percentile] across tossups when at least 4 tossups have pace
    paceRangeWpm?: [number, number];
    // Pace in the second half of the round against the first (1.1 = 10% faster)
    paceDrift?: number;
    // Pace after the power mark (*) against in-power pace (1.15 = 15% faster after power)
    powerPaceRatio?: number;
    // Pace on rebounds (after a wrong buzz) against pre-neg pace
    reboundPaceRatio?: number;
    sentenceSeconds: ITimingSummary;
    sentenceWordsPerSecond?: number;
    // Inter-sentence silence beat measured from local VAD (typical crisp beat: 0.4-0.9 s)
    sentencePause: ITimingSummary;
    // Exact voice-stop reaction time after a Klaxon buzz, from local VAD
    stopOnBuzz: ITimingSummary;
    // Median reading volume change from first half to second half of the round (in dB; negative = quieter)
    voiceFadeDb?: number;
    // Actual giveaway (final) sentence WPM against earlier sentences in the same tossup
    giveawayPaceRatio?: number;
    slowestSentences: ISentencePace[];
    longPauses: ITimedItem[];
    keptReading: ITimedItem[];
    hardWordStumbles: IHardWordSummary;
    // Saved buzz word minus where read-along had the reader when the buzz came, in words (mid-tossup buzzes only)
    buzzNudgeMedian?: number;
    buzzNudges: number;
}

interface IPairedRuling {
    ruling: IRoundTimingRuling;
    buzzAt?: number;
    fromBuzzer: boolean;
}

interface IReadingSegment {
    points: TimedPosition[];
    isRebound: boolean;
}

export function buildRoundScorecard(log: IRoundTimingLog): IRoundScorecard {
    const questions: IRoundTimingQuestion[] = Object.values(log.questions).sort((a, b) => a.cycle - b.cycle);
    const hasBonuses: boolean = log.hasBonuses !== false;

    const cutoffs: (number | undefined)[] = questions.map((question, index) => {
        const next: IRoundTimingQuestion | undefined = questions[index + 1];
        return question.leftAt ?? next?.shownAt;
    });

    // Questions that actually saw play (an untouched trailing question the moderator just clicked onto isn't counted
    // as a dead tossup yet)
    const playedFlags: boolean[] = questions.map((question, index) => {
        const isTrailing: boolean = index === questions.length - 1;
        const hasActivity: boolean =
            question.rulings.length > 0 ||
            question.trace.length > 0 ||
            question.bonus != undefined ||
            question.leftAt != undefined;
        return !isTrailing || hasActivity || questions.length === 1;
    });
    const questionsPlayed: number = playedFlags.filter(Boolean).length;
    const convertedTossups: number = questions.filter(
        (q, i) => playedFlags[i] && liveRulings(q, cutoffs[i]).some((r) => r.correct)
    ).length;
    const deadTossups: number = Math.max(0, questionsPlayed - convertedTossups);

    const endTimes: number[] = questions.map((q, i) => lastActivityWithin(q, cutoffs[i]));
    const roundMs: number | undefined =
        questions.length > 0
            ? Math.max(0, Math.max(...endTimes) - Math.min(...questions.map((q) => q.shownAt)))
            : undefined;
    const msPerQuestion: number | undefined =
        roundMs != undefined && questionsPlayed >= 2 ? roundMs / questionsPlayed : undefined;

    // Time between questions & breaks, plus post-tossup 5 s wait checks on dead tossups
    const gaps: ITimedItem[] = [];
    const breaks: ITimedItem[] = [];
    const deadWaits: ITimedItem[] = [];
    const shortDeadWaits: ITimedItem[] = [];
    let deadWaitFromVoice = false;

    for (let i = 0; i < questions.length; i++) {
        const current: IRoundTimingQuestion = questions[i];
        const next: IRoundTimingQuestion | undefined = questions[i + 1];
        const cutoff: number | undefined = cutoffs[i];
        const rulings: IRoundTimingRuling[] = liveRulings(current, cutoff);
        const hasCorrect: boolean = rulings.some((r) => r.correct);

        // Post-tossup wait on dead tossups: when read-along heard the end of the tossup and nobody buzzed after it.
        // When local VAD bursts are present, measure exact silence from the last reading burst ending until the
        // moderator speaks again (calling "Time") or moves on.
        if (!hasCorrect && current.words != undefined && current.words.length > 0) {
            const wordCount: number = current.words.length;
            const traceInWindow: TimedPosition[] = traceBefore(current.trace, cutoff);
            const endPoints: TimedPosition[] = traceInWindow.filter(([, word]) => word >= wordCount - 2);
            const movedOnAt: number | undefined = current.leftAt ?? next?.shownAt;
            if (endPoints.length > 0 && movedOnAt != undefined) {
                const lastWordAt: number = endPoints[endPoints.length - 1][0];
                const rulingAfterEnd: boolean = rulings.some((r) => r.at >= lastWordAt);
                if (!rulingAfterEnd) {
                    const voice: VoiceBurst[] = voiceBefore(current.voice, cutoff);
                    const vadWait: number | undefined = deadSilenceFromVoice(voice, lastWordAt, movedOnAt);
                    const waitMs: number = vadWait ?? movedOnAt - lastWordAt;
                    if (vadWait != undefined) {
                        deadWaitFromVoice = true;
                    }
                    if (waitMs >= 0 && waitMs <= maximumTransitionGapMs) {
                        const waitItem: ITimedItem = { question: current.cycle + 1, ms: waitMs };
                        deadWaits.push(waitItem);
                        if (waitMs < deadTossupShortWaitMs) {
                            shortDeadWaits.push(waitItem);
                        }
                    }
                }
            }
        }

        if (next == undefined || next.cycle !== current.cycle + 1) {
            continue;
        }

        const nextStart: number = startOf(next);
        const prevEnd: number | undefined = transitionEndOf(current, hasCorrect, hasBonuses, cutoff);
        if (prevEnd == undefined) {
            continue;
        }

        const gap: number = nextStart - prevEnd;
        if (gap >= 0 && gap <= maximumTransitionGapMs) {
            gaps.push({
                question: next.cycle + 1,
                ms: gap,
                detail: hasCorrect && hasBonuses ? "after bonus" : hasCorrect ? undefined : "after dead tossup",
            });
        } else if (gap > maximumTransitionGapMs && gap <= maximumBreakMs) {
            breaks.push({ question: next.cycle + 1, ms: gap });
        }
    }

    // Tossup answer waits, post-neg resume times, and spoken-ruling-to-entered times
    const tossupWaits: ITimedItem[] = [];
    const correctWaits: number[] = [];
    const wrongWaits: number[] = [];
    const postNegResumes: ITimedItem[] = [];
    const heardToEntered: ITimedItem[] = [];

    questions.forEach((question, index) => {
        const cutoff: number | undefined = cutoffs[index];
        const paired: IPairedRuling[] = pairRulings(question, cutoff);
        const wordCount: number = question.words?.length ?? 0;
        const traceInWindow: TimedPosition[] = traceBefore(question.trace, cutoff);

        paired.forEach((pair, pairIndex) => {
            const { ruling, buzzAt } = pair;
            if (buzzAt != undefined && ruling.at >= buzzAt) {
                const waitMs: number = ruling.at - buzzAt;
                tossupWaits.push({
                    question: question.cycle + 1,
                    ms: waitMs,
                    detail: ruling.correct ? "correct" : "wrong",
                });
                if (ruling.correct) {
                    correctWaits.push(waitMs);
                } else {
                    wrongWaits.push(waitMs);
                }

                // Use the LAST ruling word heard between buzz and ruling entry to avoid stray words earlier in the turn
                const heardCandidates: number[] = question.heard.filter((at) => at > buzzAt && at <= ruling.at);
                if (heardCandidates.length > 0) {
                    const lastHeard: number = heardCandidates[heardCandidates.length - 1];
                    const lag: number = ruling.at - lastHeard;
                    if (lag >= 0 && lag <= 15000) {
                        heardToEntered.push({ question: question.cycle + 1, ms: lag });
                    }
                }
            }

            // Post-neg resume: time from a mid-tossup wrong ruling to the reader advancing past that word
            if (!ruling.correct && wordCount > 0 && ruling.position < wordCount - 1) {
                const nextBuzzAt: number | undefined = paired[pairIndex + 1]?.buzzAt;
                const upper: number = Math.min(nextBuzzAt ?? Infinity, cutoff ?? Infinity);
                const resumed: TimedPosition | undefined = traceInWindow.find(
                    ([at, word]) => at > ruling.at && at < upper && word > ruling.position
                );
                if (resumed != undefined) {
                    const resumeMs: number = resumed[0] - ruling.at;
                    if (resumeMs >= 0 && resumeMs <= 30000) {
                        postNegResumes.push({ question: question.cycle + 1, ms: resumeMs });
                    }
                }
            }
        });
    });

    // Bonus part turnaround, VAD conferring silence, and total bonus duration
    const bonusWaits: ITimedItem[] = [];
    const shortUnconvertedParts: ITimedItem[] = [];
    const bonusConfers: ITimedItem[] = [];
    const shortUnconvertedConfers: ITimedItem[] = [];
    const bonusDurations: ITimedItem[] = [];

    questions.forEach((question, index) => {
        const next: IRoundTimingQuestion | undefined = questions[index + 1];
        const cutoff: number | undefined = cutoffs[index];
        const movedOnAt: number | undefined = question.leftAt ?? next?.shownAt;
        const result = analyzeBonus(question, cutoff, movedOnAt);
        bonusWaits.push(...result.partWaits);
        shortUnconvertedParts.push(...result.shortUnconverted);
        bonusConfers.push(...result.conferWaits);
        shortUnconvertedConfers.push(...result.shortConferUnconverted);
        if (result.duration != undefined) {
            bonusDurations.push(result.duration);
        }
    });

    const bonusSummary: ITimingSummary = summarize(bonusWaits, (item) => item.ms > bonusPartLongMs);
    const conferSummary: ITimingSummary = summarize(bonusConfers, (item) => item.ms > bonusConferLongMs);
    const deadSummary: ITimingSummary = summarize(deadWaits, (item) => item.ms > deadTossupLongWaitMs);
    const tossupSummary: ITimingSummary = summarize(tossupWaits, (item) => item.ms > longTossupWaitMs);
    const reading = buildReading(
        questions.filter((_, i) => playedFlags[i]),
        cutoffs.filter((_, i) => playedFlags[i])
    );

    return {
        questionsShown: questions.length,
        questionsPlayed,
        convertedTossups,
        deadTossups,
        roundMs,
        msPerQuestion,
        betweenQuestions: summarize(gaps, (item) => item.ms > longTransitionGapMs),
        breaks: breaks.sort((a, b) => b.ms - a.ms).slice(0, 5),
        deadTossupWait: {
            ...deadSummary,
            shortWaits: shortDeadWaits.sort((a, b) => a.ms - b.ms).slice(0, 5),
            fromVoice: deadWaitFromVoice,
        },
        tossupAnswerWait: {
            ...tossupSummary,
            correctMedianMs: correctWaits.length > 0 ? median(correctWaits) : undefined,
            wrongMedianMs: wrongWaits.length > 0 ? median(wrongWaits) : undefined,
        },
        postNegResume: summarize(postNegResumes, (item) => item.ms > longPostNegResumeMs),
        bonusPartWait: {
            ...bonusSummary,
            overLong: bonusWaits.filter((item) => item.ms > bonusPartLongMs).length,
            shortUnconverted: shortUnconvertedParts.sort((a, b) => a.ms - b.ms).slice(0, 5),
        },
        bonusConferWait: {
            ...conferSummary,
            overLong: bonusConfers.filter((item) => item.ms > bonusConferLongMs).length,
            shortUnconverted: shortUnconvertedConfers.sort((a, b) => a.ms - b.ms).slice(0, 5),
        },
        bonusDuration: summarize(bonusDurations),
        rulingHeardToEntered: summarize(heardToEntered),
        reading: reading.card,
        readingHiddenBecause: reading.hiddenBecause,
    };
}

// How long each bonus part took from end-of-part to starting the next part (or moving on after part 3),
// true conferring silence from VAD (when available), plus total bonus duration.
function analyzeBonus(
    question: IRoundTimingQuestion,
    cutoff: number | undefined,
    movedOnAt: number | undefined
): {
    partWaits: ITimedItem[];
    shortUnconverted: ITimedItem[];
    conferWaits: ITimedItem[];
    shortConferUnconverted: ITimedItem[];
    duration?: ITimedItem;
} {
    const bonus = question.bonus;
    if (bonus == undefined || bonus.parts.length === 0 || bonus.trace.length === 0) {
        return { partWaits: [], shortUnconverted: [], conferWaits: [], shortConferUnconverted: [] };
    }

    const trace: TimedPosition[] = traceBefore(bonus.trace, cutoff);
    if (trace.length === 0) {
        return { partWaits: [], shortUnconverted: [], conferWaits: [], shortConferUnconverted: [] };
    }

    const voice: VoiceBurst[] = voiceBefore(bonus.voice, cutoff);
    const partWaits: ITimedItem[] = [];
    const shortUnconverted: ITimedItem[] = [];
    const conferWaits: ITimedItem[] = [];
    const shortConferUnconverted: ITimedItem[] = [];
    let lastPartEndAt: number | undefined;

    bonus.parts.forEach(([first, last], partIndex) => {
        const ends: TimedPosition[] = trace.filter(([, word]) => word >= Math.max(first, last - 2) && word <= last);
        if (ends.length === 0) {
            return;
        }

        const endedAt: number = ends[ends.length - 1][0];
        let resumedAt: number | undefined;
        const nextPart: [number, number] | undefined = bonus.parts[partIndex + 1];
        const scoredRaw: number | null | undefined = bonus.scored[partIndex];
        const scoredAt: number | undefined =
            scoredRaw != undefined && (cutoff == undefined || scoredRaw <= cutoff) ? scoredRaw : undefined;
        const points: number | null | undefined = bonus.partPoints?.[partIndex];
        // Converted if explicitly > 0, or in legacy logs (no partPoints) if scored timestamp exists
        const converted: boolean = points != undefined ? points > 0 : scoredAt != undefined;

        if (nextPart != undefined) {
            resumedAt = trace.find(([at, word]) => at > endedAt && word >= nextPart[0])?.[0];
        } else {
            lastPartEndAt = endedAt;
            // For part 3, use scored time (when converted) or when the moderator moved to the next question
            // (leftAt / next.shownAt), not the next tossup's first spoken word
            const candidates: number[] = [
                converted && scoredAt != undefined ? scoredAt : Infinity,
                movedOnAt ?? Infinity,
            ].filter((at) => at > endedAt && at !== Infinity);
            resumedAt = candidates.length > 0 ? Math.min(...candidates) : undefined;
        }

        if (resumedAt != undefined && resumedAt - endedAt <= maximumTransitionGapMs) {
            const ms: number = resumedAt - endedAt;
            const entry: ITimedItem = { question: question.cycle + 1, ms, detail: `part ${partIndex + 1}` };
            partWaits.push(entry);
            if (!converted && ms < bonusPartShortMissedMs) {
                shortUnconverted.push(entry);
            }
        }

        // True conferring silence from local VAD: silence from the moderator's voice ending this part until their
        // voice starts again (prompting "Answer?", ruling, or moving on)
        if (voice.length > 0) {
            const partStartAt: number | undefined = trace.find(([, word]) => word >= first && word <= last)?.[0];
            const endBurst: VoiceBurst | undefined = burstEndingNear(voice, endedAt, 2000, 500);
            if (endBurst != undefined && (partStartAt == undefined || endBurst[1] >= partStartAt - 800)) {
                const upperBound: number = resumedAt != undefined ? resumedAt + 500 : cutoff ?? Infinity;
                const nextBurst: VoiceBurst | undefined = voice.find(
                    ([start]) => start >= endBurst[1] + 500 && start <= upperBound
                );
                const silenceEnd: number | undefined = nextBurst?.[0] ?? (nextPart == undefined ? movedOnAt : undefined);
                if (silenceEnd != undefined && silenceEnd > endBurst[1]) {
                    const conferMs: number = silenceEnd - endBurst[1];
                    if (conferMs >= 500 && conferMs <= maximumTransitionGapMs) {
                        const conferItem: ITimedItem = {
                            question: question.cycle + 1,
                            ms: conferMs,
                            detail: `part ${partIndex + 1}`,
                        };
                        conferWaits.push(conferItem);
                        if (!converted && conferMs < bonusConferShortMissedMs) {
                            shortConferUnconverted.push(conferItem);
                        }
                    }
                }
            }
        }
    });

    // Total bonus duration when we saw the start (leadin / early part 1) and the end of part 3
    let duration: ITimedItem | undefined;
    const firstWordLimit: number = bonus.parts[0][0] + 4;
    const firstPoint: TimedPosition | undefined = trace.find(([, word]) => word <= firstWordLimit);
    const lastPartIndex: number = bonus.parts.length - 1;
    const lastScoredRaw: number | null | undefined = bonus.scored[lastPartIndex];
    const lastScored: number | undefined =
        lastScoredRaw != undefined && (cutoff == undefined || lastScoredRaw <= cutoff) ? lastScoredRaw : undefined;
    let finishAt: number | undefined;
    if (lastPartEndAt != undefined) {
        if (lastScored != undefined && lastScored >= lastPartEndAt) {
            finishAt = lastScored;
        } else if (movedOnAt != undefined && movedOnAt > lastPartEndAt && movedOnAt - lastPartEndAt <= maximumTransitionGapMs) {
            finishAt = movedOnAt;
        } else {
            finishAt = lastPartEndAt;
        }
    }
    if (firstPoint != undefined && finishAt != undefined && finishAt > firstPoint[0]) {
        const durMs: number = finishAt - firstPoint[0];
        if (durMs >= 5000 && durMs <= maximumBreakMs) {
            duration = { question: question.cycle + 1, ms: durMs };
        }
    }

    return { partWaits, shortUnconverted, conferWaits, shortConferUnconverted, duration };
}

function buildReading(
    played: IRoundTimingQuestion[],
    cutoffs: (number | undefined)[]
): { card: IReadingScorecard | undefined; hiddenBecause?: string } {
    const tossupsWithWords: { question: IRoundTimingQuestion; cutoff: number | undefined }[] = played
        .map((question, index) => ({ question, cutoff: cutoffs[index] }))
        .filter(({ question }) => question.words != undefined && question.words.length > 0);

    if (tossupsWithWords.length === 0) {
        return { card: undefined, hiddenBecause: "Read-along wasn't on, so there's nothing about reading." };
    }

    // Ultra-early buzzes (< 8 words read) are too short for any speech recognizer to lock onto reliably; count them
    // if heard, but don't penalize coverage if missed.
    const eligible: { question: IRoundTimingQuestion; cutoff: number | undefined }[] = [];
    const heard: { question: IRoundTimingQuestion; cutoff: number | undefined }[] = [];
    for (const item of tossupsWithWords) {
        const readUpTo: number = readLengthOf(item.question, item.cutoff);
        const isHeard: boolean = wasHeard(item.question, item.cutoff, readUpTo);
        if (isHeard) {
            heard.push(item);
            eligible.push(item);
        } else if (readUpTo >= 8) {
            eligible.push(item);
        }
    }

    const denominator: number = Math.max(1, eligible.length);
    const coverage: number = heard.length / denominator;
    if (heard.length === 0 || coverage < minimumCoverage) {
        return {
            card: undefined,
            hiddenBecause: `Read-along heard only ${heard.length} of ${eligible.length} tossups well enough, so reading numbers would mislead. A closer microphone or a quieter room helps.`,
        };
    }

    const paces: { cycle: number; wpm: number }[] = [];
    const powerRatios: number[] = [];
    const reboundRatios: number[] = [];
    const kept: ITimedItem[] = [];
    const stopOnBuzzItems: ITimedItem[] = [];
    const sentencePauseItems: ITimedItem[] = [];
    const questionVoiceLevels: { cycle: number; db: number }[] = [];
    const sentences: ISentencePace[] = [];
    const giveawayRatios: number[] = [];
    const nudges: number[] = [];

    // Collect clean reading segments per tossup in pass 1 (so we know the reader's own typical ms/word before
    // checking ASR-skip-adjusted mid-tossup pauses and hard-word hesitations in pass 2)
    const perQuestionSegments: {
        question: IRoundTimingQuestion;
        cutoff: number | undefined;
        segments: IReadingSegment[];
        voice: VoiceBurst[];
        starts: number[];
    }[] = [];

    for (const { question, cutoff } of heard) {
        const words: string[] = question.words ?? [];
        const paired: IPairedRuling[] = pairRulings(question, cutoff);
        const trace: TimedPosition[] = traceBefore(question.trace, cutoff);
        const voice: VoiceBurst[] = voiceBefore(question.voice, cutoff);
        const segments: IReadingSegment[] = extractReadingSegments(question, trace, paired, cutoff);
        const starts: number[] = sentenceStarts(words);
        perQuestionSegments.push({ question, cutoff, segments, voice, starts });

        // Reading volume level for this tossup (only bursts overlapping active reading segments)
        if (voice.length > 0 && segments.length > 0) {
            const levelSamples: number[] = [];
            for (const burst of voice) {
                const db: number | undefined = burst[2];
                if (db == undefined || burst[1] - burst[0] < 300) {
                    continue;
                }
                const inReading: boolean = segments.some((seg) => {
                    if (seg.points.length === 0) {
                        return false;
                    }
                    const s0: number = seg.points[0][0] - 1500;
                    const s1: number = seg.points[seg.points.length - 1][0] + 200;
                    return burst[1] >= s0 && burst[0] <= s1;
                });
                if (inReading) {
                    levelSamples.push(db);
                }
            }
            if (levelSamples.length > 0) {
                questionVoiceLevels.push({ cycle: question.cycle, db: median(levelSamples) });
            }
        }

        // Overall tossup pace across all clean reading segments (pre-buzz and post-neg continuations)
        const totalSpan = sumSegmentSpans(segments);
        if (totalSpan.words >= minimumPaceWords && totalSpan.ms >= minimumPaceMs) {
            paces.push({ cycle: question.cycle, wpm: (totalSpan.words / totalSpan.ms) * 60000 });
        }

        // Power vs. post-power pace when the tossup has a power mark (*)
        if (question.powerMark != undefined) {
            const inPower = sumSlicedSpans(segments, 0, question.powerMark - 1);
            const postPower = sumSlicedSpans(segments, question.powerMark, words.length);
            if (
                inPower.words >= minimumPaceWords &&
                inPower.ms >= minimumPaceMs &&
                postPower.words >= minimumPaceWords &&
                postPower.ms >= minimumPaceMs
            ) {
                const inWpm: number = (inPower.words / inPower.ms) * 60000;
                const postWpm: number = (postPower.words / postPower.ms) * 60000;
                powerRatios.push(postWpm / inWpm);
            }
        }

        // Rebound pace (after a neg) vs. pre-neg pace
        const preNeg = sumSegmentSpans(segments.filter((seg) => !seg.isRebound));
        const rebound = sumSegmentSpans(segments.filter((seg) => seg.isRebound));
        if (
            preNeg.words >= minimumPaceWords &&
            preNeg.ms >= minimumPaceMs &&
            rebound.words >= minimumPaceWords &&
            rebound.ms >= minimumPaceMs
        ) {
            const preWpm: number = (preNeg.words / preNeg.ms) * 60000;
            const rebWpm: number = (rebound.words / rebound.ms) * 60000;
            reboundRatios.push(rebWpm / preWpm);
        }

        // Kept reading after a buzz (ASR-lag-adjusted), VAD stop-on-buzz reaction time, and buzz-point calibration
        for (const { ruling, buzzAt, fromBuzzer } of paired) {
            if (buzzAt == undefined) {
                continue;
            }

            const at: number | undefined = positionAt(trace, buzzAt);
            if (at == undefined) {
                continue;
            }

            // Mid-tossup buzzes only for stop-on-buzz and kept-reading
            if (at < words.length - 1) {
                // Exact VAD voice-stop reaction time on Klaxon buzzer buzzes
                if (fromBuzzer && voice.length > 0) {
                    const activeBurst: VoiceBurst | undefined = voice.find(
                        ([start, end]) => start <= buzzAt + 150 && end >= buzzAt
                    );
                    if (activeBurst != undefined) {
                        const stopMs: number = activeBurst[1] - buzzAt;
                        if (stopMs >= 0 && stopMs <= 4000) {
                            stopOnBuzzItems.push({ question: question.cycle + 1, ms: stopMs });
                        }
                    }
                }

                const settled: number = positionAt(trace, buzzAt + keptReadingSettleMs) ?? at;
                const afterSettle: TimedPosition[] = trace.filter(
                    ([time]) => time > buzzAt + keptReadingSettleMs && time < ruling.at
                );
                let furthest: TimedPosition | undefined;
                for (const point of afterSettle) {
                    if (furthest == undefined || point[1] > furthest[1]) {
                        furthest = point;
                    }
                }

                if (
                    furthest != undefined &&
                    (furthest[1] > ruling.position + 2 ||
                        (furthest[0] >= buzzAt + keptReadingContinuedMs && furthest[1] >= settled + 3))
                ) {
                    const extraWords: number = furthest[1] - at;
                    if (extraWords > 2) {
                        kept.push({
                            question: question.cycle + 1,
                            ms: furthest[0] - buzzAt,
                            detail: `${extraWords} words on`,
                        });
                    }
                }
            }

            if (ruling.position < words.length && at < words.length) {
                nudges.push(ruling.position - at);
            }
        }

        // Sentence-by-sentence pace (including the final/giveaway sentence), guarded against ASR skips
        const questionSentences: ISentencePace[] = [];
        for (let s = 0; s < starts.length; s++) {
            const sentStart: number = starts[s];
            const sentEnd: number = (s + 1 < starts.length ? starts[s + 1] : words.length) - 1;
            const sentLen: number = sentEnd - sentStart + 1;
            if (sentLen < 3) {
                continue;
            }

            const timed = timeSentenceInSegments(
                segments,
                sentStart,
                sentEnd,
                s + 1 < starts.length ? starts[s + 1] : undefined
            );
            if (timed == undefined) {
                continue;
            }

            const isGiveaway: boolean =
                s === starts.length - 1 ||
                /^for\s+(?:ten|10|\d+)\s+points/i.test(words.slice(sentStart, sentStart + 4).join(" "));
            questionSentences.push({
                question: question.cycle + 1,
                sentence: s + 1,
                words: timed.words,
                ms: timed.ms,
                wordsPerSecond: timed.words / (timed.ms / 1000),
                isGiveaway,
            });
        }

        // Inter-sentence beat from local VAD: silence gap right around each clean sentence boundary
        if (voice.length > 0) {
            for (let s = 0; s + 1 < starts.length; s++) {
                const boundaryWord: number = starts[s + 1];
                const boundaryAt: number | undefined = boundaryTimeInSegments(segments, boundaryWord);
                if (boundaryAt == undefined) {
                    continue;
                }
                const beatMs: number | undefined = voicePauseNear(voice, boundaryAt);
                if (beatMs != undefined) {
                    sentencePauseItems.push({ question: question.cycle + 1, ms: beatMs });
                }
            }
        }

        sentences.push(...questionSentences);
        const giveawaySentence: ISentencePace | undefined = questionSentences.find((s) => s.isGiveaway);
        const earlierSentences: number[] = questionSentences
            .filter((s) => !s.isGiveaway)
            .map((s) => s.wordsPerSecond);
        if (giveawaySentence != undefined && earlierSentences.length >= 2) {
            giveawayRatios.push(giveawaySentence.wordsPerSecond / median(earlierSentences));
        }
    }

    const overallWpm: number | undefined = paces.length > 0 ? median(paces.map((p) => p.wpm)) : undefined;
    const expectedMsPerWord: number =
        overallWpm != undefined ? Math.max(250, Math.min(500, 60000 / overallWpm)) : 350;

    // Pass 2: mid-tossup pauses (ASR-skip-adjusted) and pronunciation-guide / proper-noun stumbles
    const pauses: ITimedItem[] = [];
    const allStumbles: IStumbleItem[] = [];
    for (const { question, cutoff, segments, voice, starts } of perQuestionSegments) {
        const words: string[] = question.words ?? [];
        for (const segment of segments) {
            const pts: TimedPosition[] = segment.points;
            for (let i = 1; i < pts.length; i++) {
                const deltaWords: number = pts[i][1] - pts[i - 1][1];
                // Large jumps mean the recognizer skipped words while the reader kept talking, not a real pause
                if (deltaWords <= 0 || deltaWords > 4) {
                    continue;
                }

                const gap: number = pts[i][0] - pts[i - 1][0];
                const excessMs: number = gap - deltaWords * expectedMsPerWord;
                if (excessMs >= longPauseMs) {
                    const word: number = pts[i - 1][1];
                    const nextWord: string | undefined = words[word + 1];
                    const snippet: string =
                        nextWord != undefined
                            ? `after “${words[word] ?? ""}” before “${nextWord}” (word ${word + 1})`
                            : `after “${words[word] ?? ""}” (word ${word + 1})`;
                    // Report exact gap for single-word steps, and subtract skipped intermediate words for 2-4 word steps
                    const pauseMs: number = Math.round(gap - (deltaWords - 1) * expectedMsPerWord);
                    pauses.push({
                        question: question.cycle + 1,
                        ms: pauseMs,
                        detail: snippet,
                    });
                }
            }
        }

        allStumbles.push(...collectHardWordStumbles(question, cutoff, segments, voice, starts, expectedMsPerWord));
    }

    const half: number = Math.floor(paces.length / 2);
    const firstHalf: number[] = paces.slice(0, half).map((pace) => pace.wpm);
    const secondHalf: number[] = paces.slice(half).map((pace) => pace.wpm);
    const allWpms: number[] = paces.map((pace) => pace.wpm);
    const paceRangeWpm: [number, number] | undefined =
        allWpms.length >= 4 ? [percentile(allWpms, 0.25), percentile(allWpms, 0.75)] : undefined;

    const voiceHalf: number = Math.floor(questionVoiceLevels.length / 2);
    const voiceFadeDb: number | undefined =
        voiceHalf >= 3
            ? Math.round(
                  (median(questionVoiceLevels.slice(voiceHalf).map((v) => v.db)) -
                      median(questionVoiceLevels.slice(0, voiceHalf).map((v) => v.db))) *
                      10
              ) / 10
            : undefined;

    const targetPriority: Record<IStumbleItem["target"], number> = { guide: 0, name: 1, other: 2 };
    const sortedStumbles: IStumbleItem[] = [...allStumbles].sort(
        (a, b) => targetPriority[a.target] - targetPriority[b.target] || (b.ms ?? 0) - (a.ms ?? 0)
    );
    const hardWordStumbles: IHardWordSummary = {
        total: sortedStumbles.length,
        atGuides: sortedStumbles.filter((s) => s.target === "guide").length,
        atNames: sortedStumbles.filter((s) => s.target === "name").length,
        atOther: sortedStumbles.filter((s) => s.target === "other").length,
        items: sortedStumbles.slice(0, 5),
    };

    return {
        card: {
            coverage,
            tossupsHeard: heard.length,
            tossupsEligible: eligible.length,
            wordsPerMinute: overallWpm,
            paceRangeWpm,
            paceDrift:
                firstHalf.length >= 3 && secondHalf.length >= 3 ? median(secondHalf) / median(firstHalf) : undefined,
            powerPaceRatio: powerRatios.length >= 3 ? median(powerRatios) : undefined,
            reboundPaceRatio: reboundRatios.length >= 2 ? median(reboundRatios) : undefined,
            sentenceSeconds: summarize(sentences.map((s) => ({ question: s.question, ms: s.ms }))),
            sentenceWordsPerSecond:
                sentences.length > 0 ? median(sentences.map((sentence) => sentence.wordsPerSecond)) : undefined,
            sentencePause: summarize(sentencePauseItems),
            stopOnBuzz: summarize(stopOnBuzzItems, (item) => item.ms > slowStopOnBuzzMs),
            voiceFadeDb,
            giveawayPaceRatio: giveawayRatios.length >= 2 ? median(giveawayRatios) : undefined,
            slowestSentences: sentences
                .filter((sentence) => sentence.words >= 4)
                .sort((a, b) => a.wordsPerSecond - b.wordsPerSecond)
                .slice(0, 3),
            longPauses: pauses.sort((a, b) => b.ms - a.ms).slice(0, 5),
            keptReading: kept,
            hardWordStumbles,
            buzzNudgeMedian: nudges.length >= 3 ? median(nudges) : undefined,
            buzzNudges: nudges.length,
        },
    };
}

function timeSentenceInSegments(
    segments: IReadingSegment[],
    sentStart: number,
    sentEnd: number,
    nextSentStart: number | undefined
): { words: number; ms: number } | undefined {
    const sentLen: number = sentEnd - sentStart + 1;
    const minWords: number = Math.max(3, Math.ceil(sentLen * 0.5));
    const maxStartOffset: number = Math.min(3, Math.floor(sentLen * 0.35));

    for (const seg of segments) {
        const pts: TimedPosition[] = seg.points;
        const firstIn: TimedPosition | undefined = pts.find(
            ([, word]) => word >= sentStart && word <= Math.min(sentEnd, sentStart + maxStartOffset)
        );
        if (firstIn == undefined) {
            continue;
        }

        let endPoint: TimedPosition | undefined;
        if (nextSentStart != undefined) {
            // Prefer the start of the next sentence if read-along caught it cleanly (within 3 words), so the natural
            // sentence duration includes its closing beat without absorbing a skipped sentence
            endPoint = pts.find(([at, word]) => at > firstIn[0] && word >= nextSentStart && word <= nextSentStart + 3);
        }
        if (endPoint == undefined) {
            // Final sentence (or next sentence wasn't caught near its start): use the last point near the end of this
            // sentence (including the END marker words.length for the final sentence)
            const maxWord: number = nextSentStart != undefined ? sentEnd : sentEnd + 1;
            const inSent: TimedPosition[] = pts.filter(
                ([at, word]) => at > firstIn[0] && word >= sentEnd - 1 && word <= maxWord
            );
            if (inSent.length > 0) {
                endPoint = inSent[inSent.length - 1];
            }
        }

        if (endPoint == undefined) {
            continue;
        }

        const spannedWords: number = Math.min(endPoint[1], sentEnd + 1) - firstIn[1];
        const dt: number = endPoint[0] - firstIn[0];
        if (spannedWords >= minWords && dt >= 500) {
            return { words: spannedWords, ms: dt };
        }
    }

    return undefined;
}

// Pair each live ruling on a question with the active buzz that triggered it, skipping accidental/cancelled buzzes.
function pairRulings(question: IRoundTimingQuestion, cutoff: number | undefined): IPairedRuling[] {
    const rulings: IRoundTimingRuling[] = liveRulings(question, cutoff);
    const trace: TimedPosition[] = traceBefore(question.trace, cutoff);
    const buzzerRecs: number[] = question.buzzerRecognized ?? [];
    const buzzerClears: number[] = question.buzzerCleared ?? [];
    const allRecs: number[] = question.recognized;
    const allClears: number[] = question.cleared ?? [];

    const paired: IPairedRuling[] = [];
    let since: number = question.shownAt;

    for (const ruling of rulings) {
        let buzzAt: number | undefined;
        let fromBuzzer = false;

        // 1. Prefer the host's buzzer timestamp (exact buzz moment, unaffected by Escaping a manual menu click)
        if (buzzerRecs.length > 0) {
            const lastBuzzerClear: number | undefined = lastBefore(buzzerClears, since, ruling.at);
            const floor: number = Math.max(since, lastBuzzerClear ?? -Infinity);
            const found: number | undefined = buzzerRecs.find((at) => at > floor && at <= ruling.at);
            if (found != undefined) {
                buzzAt = found;
                fromBuzzer = true;
            }
        }

        // 2. Fall back to manual recognitions (Space / buzz menu / legacy logs)
        if (buzzAt == undefined) {
            const lastClear: number | undefined = lastBefore(allClears, since, ruling.at);
            const floor: number = Math.max(since, lastClear ?? -Infinity);
            const candidates: number[] = allRecs.filter((at) => at > floor && at <= ruling.at);
            if (candidates.length > 0) {
                // Guard for legacy logs without `cleared`: if reading clearly resumed (4+ words) well after an
                // earlier recognition and another recognition followed, the earlier one was abandoned
                let chosen: number = candidates[0];
                for (let i = 0; i + 1 < candidates.length; i++) {
                    const posThen: number | undefined = positionAt(trace, candidates[i] + keptReadingSettleMs);
                    const posNext: number | undefined = positionAt(trace, candidates[i + 1]);
                    if (
                        candidates[i + 1] - candidates[i] > 2000 &&
                        posThen != undefined &&
                        posNext != undefined &&
                        posNext >= posThen + 4
                    ) {
                        chosen = candidates[i + 1];
                    }
                }
                buzzAt = chosen;
            }
        }

        paired.push({ ruling, buzzAt, fromBuzzer });
        since = ruling.at;
    }

    return paired;
}

// Extract clean reading segments from a tossup's trace, excluding pauses while buzzes were being resolved or cleared.
function extractReadingSegments(
    question: IRoundTimingQuestion,
    trace: TimedPosition[],
    paired: IPairedRuling[],
    cutoff: number | undefined
): IReadingSegment[] {
    if (trace.length === 0) {
        return [];
    }

    // Build stop/resume intervals: reading stops at a buzz and resumes after a wrong ruling (or accidental clear).
    // A correct ruling ends tossup reading completely.
    const pauses: { start: number; end: number; isWrongRuling: boolean; position?: number }[] = [];
    let correctStopAt = Infinity;

    for (const { ruling, buzzAt } of paired) {
        const stopAt: number = buzzAt ?? ruling.at;
        if (ruling.correct) {
            correctStopAt = Math.min(correctStopAt, stopAt);
            break;
        }
        pauses.push({ start: stopAt, end: ruling.at, isWrongRuling: true, position: ruling.position });
    }

    // Also exclude cleared-without-ruling buzz intervals
    const clears: number[] = question.cleared ?? [];
    for (const clearAt of clears) {
        if (clearAt >= correctStopAt || (cutoff != undefined && clearAt > cutoff)) {
            continue;
        }
        const startRec: number | undefined = lastBefore(question.recognized, question.shownAt, clearAt);
        if (startRec != undefined && clearAt > startRec) {
            const overlapsRuling: boolean = pauses.some((p) => startRec < p.end && clearAt > p.start);
            if (!overlapsRuling) {
                pauses.push({ start: startRec, end: clearAt, isWrongRuling: false });
            }
        }
    }

    pauses.sort((a, b) => a.start - b.start);

    const segments: IReadingSegment[] = [];
    let current: TimedPosition[] = [];
    let isRebound = false;
    let minWord = -1;
    let pauseIndex = 0;

    for (const point of trace) {
        const [at, word] = point;
        if (at > correctStopAt) {
            break;
        }

        // Advance past any pause intervals that ended before this point
        let crossedPause = false;
        while (pauseIndex < pauses.length && at >= pauses[pauseIndex].start) {
            const p = pauses[pauseIndex];
            if (at <= p.end) {
                // Inside a buzz/clear pause: skip this trace point
                if (current.length > 0) {
                    segments.push({ points: current, isRebound });
                    current = [];
                }
                crossedPause = true;
                break;
            }
            // Passed the end of this pause
            if (current.length > 0) {
                segments.push({ points: current, isRebound });
                current = [];
            }
            if (p.isWrongRuling) {
                isRebound = true;
                if (p.position != undefined) {
                    minWord = Math.max(minWord, p.position);
                }
            }
            pauseIndex++;
        }

        if (crossedPause) {
            continue;
        }

        // After a wrong ruling, wait until the reader actually moves past the buzzed word before starting the rebound
        if (isRebound && current.length === 0 && word <= minWord) {
            continue;
        }

        current.push(point);
    }

    if (current.length > 0) {
        segments.push({ points: current, isRebound });
    }

    return segments;
}

function sumSegmentSpans(segments: IReadingSegment[]): { words: number; ms: number } {
    let words = 0;
    let ms = 0;
    for (const seg of segments) {
        if (seg.points.length < 2) {
            continue;
        }
        const [startAt, startWord] = seg.points[0];
        const [endAt, endWord] = seg.points[seg.points.length - 1];
        if (endAt > startAt && endWord > startWord) {
            words += endWord - startWord;
            ms += endAt - startAt;
        }
    }
    return { words, ms };
}

function sumSlicedSpans(segments: IReadingSegment[], minWord: number, maxWord: number): { words: number; ms: number } {
    let words = 0;
    let ms = 0;
    for (const seg of segments) {
        const sliced: TimedPosition[] = seg.points.filter(([, w]) => w >= minWord && w <= maxWord);
        if (sliced.length < 2) {
            continue;
        }
        const [startAt, startWord] = sliced[0];
        const [endAt, endWord] = sliced[sliced.length - 1];
        if (endAt > startAt && endWord > startWord) {
            words += endWord - startWord;
            ms += endAt - startAt;
        }
    }
    return { words, ms };
}

function readLengthOf(question: IRoundTimingQuestion, cutoff: number | undefined): number {
    const wordCount: number = question.words?.length ?? 0;
    const firstCorrect: number | undefined = liveRulings(question, cutoff).find((r) => r.correct)?.position;
    return Math.min(wordCount, firstCorrect != undefined ? firstCorrect + 1 : wordCount);
}

// Read-along heard a tossup if it followed a good share of what was read of it
function wasHeard(question: IRoundTimingQuestion, cutoff: number | undefined, readUpTo: number): boolean {
    const wordCount: number = question.words?.length ?? 0;
    const trace: TimedPosition[] = traceBefore(question.trace, cutoff);
    const minEntries: number = Math.min(5, Math.max(2, Math.floor(readUpTo / 2)));
    if (wordCount === 0 || readUpTo === 0 || trace.length < minEntries) {
        return false;
    }

    const reached: number = Math.max(...trace.map(([, word]) => word)) + 1;
    return reached >= readUpTo * 0.5;
}

/** Word indexes where each sentence starts: after a word ending in . ? or ! that isn't an abbreviation. */
export function sentenceStarts(words: string[]): number[] {
    const starts: number[] = words.length > 0 ? [0] : [];
    for (let i = 0; i + 1 < words.length; i++) {
        if (endsSentence(words[i], words[i + 1])) {
            starts.push(i + 1);
        }
    }

    return starts;
}

const abbreviations: ReadonlySet<string> = new Set([
    "mr",
    "mrs",
    "ms",
    "dr",
    "st",
    "mt",
    "ft",
    "jr",
    "sr",
    "vs",
    "no",
    "op",
    "ca",
    "c",
    "e.g",
    "i.e",
    "u.s",
    "u.k",
    "a.d",
    "b.c",
    "lt",
    "gen",
    "col",
    "capt",
    "sgt",
    "rev",
    "fr",
    "prof",
]);

function endsSentence(word: string, next: string): boolean {
    const stripped: string = word.replace(/["'”’)\]]+$/, "");
    if (!/[.?!]$/.test(stripped)) {
        return false;
    }

    if (/[?!]$/.test(stripped)) {
        return true;
    }

    const bare: string = stripped.slice(0, -1).replace(/^["'“‘(\[]+/, "").toLowerCase();
    // An initial ("J. S. Bach") or a known abbreviation
    if (/^[a-z]$/.test(bare) || abbreviations.has(bare)) {
        return false;
    }

    // A sentence starts with a capital, a digit or a quote
    return /^["'“‘(\[]?[A-Z0-9]/.test(next);
}

function liveRulings(question: IRoundTimingQuestion, cutoff: number | undefined): IRoundTimingRuling[] {
    // Allow a small grace window after leftAt only if no later cycle started; rulings entered much later are edits
    const filtered: IRoundTimingRuling[] =
        cutoff == undefined ? question.rulings : question.rulings.filter((r) => r.at <= cutoff + 2000);
    return [...filtered].sort((a, b) => a.at - b.at);
}

function traceBefore(trace: TimedPosition[], cutoff: number | undefined): TimedPosition[] {
    return cutoff == undefined ? trace : trace.filter(([at]) => at <= cutoff);
}

function lastBefore(times: number[], after: number, before: number): number | undefined {
    let best: number | undefined;
    for (const at of times) {
        if (at > after && at < before && (best == undefined || at > best)) {
            best = at;
        }
    }
    return best;
}

function startOf(question: IRoundTimingQuestion): number {
    const firstWord: number | undefined = question.trace[0]?.[0];
    return firstWord != undefined && firstWord >= question.shownAt ? firstWord : question.shownAt;
}

// End of a question for computing the transition gap to the next question. Returns undefined if the question had a
// bonus whose end wasn't observed (e.g. read-along off and 0/30 on the bonus), so bonus reading time is never
// mistaken for dead air.
function transitionEndOf(
    question: IRoundTimingQuestion,
    hasCorrect: boolean,
    hasBonuses: boolean,
    cutoff: number | undefined
): number | undefined {
    if (hasCorrect && hasBonuses) {
        const bonus = question.bonus;
        if (bonus == undefined) {
            return undefined;
        }
        const bonusTrace: TimedPosition[] = traceBefore(bonus.trace, cutoff);
        const lastPart: [number, number] | undefined = bonus.parts[bonus.parts.length - 1];
        // When read-along wasn't on the bonus (`parts.length === 0`), only Part 3 being scored proves the bonus ended;
        // scoring Part 1 alone must not turn Parts 2-3 into "between questions" dead air.
        const lastPartIndex: number = bonus.parts.length > 0 ? bonus.parts.length - 1 : 2;
        const lastScoredRaw: number | null | undefined = bonus.scored[lastPartIndex];
        const lastScored: number | undefined =
            lastScoredRaw != undefined && (cutoff == undefined || lastScoredRaw <= cutoff) ? lastScoredRaw : undefined;
        const reachedLastPart: boolean =
            lastPart != undefined && bonusTrace.some(([, word]) => word >= lastPart[0]);

        if (!reachedLastPart && lastScored == undefined) {
            return undefined;
        }

        const times: number[] = [];
        if (bonusTrace.length > 0) {
            times.push(bonusTrace[bonusTrace.length - 1][0]);
        }
        if (lastScored != undefined) {
            times.push(lastScored);
        }
        return times.length > 0 ? Math.max(...times) : undefined;
    }

    return lastActivityWithin(question, cutoff);
}

function lastActivityWithin(question: IRoundTimingQuestion, cutoff: number | undefined): number {
    const rulings: IRoundTimingRuling[] = liveRulings(question, cutoff);
    const bonusScored: number[] = (question.bonus?.scored ?? []).filter(
        (at): at is number => at != undefined && (cutoff == undefined || at <= cutoff)
    );
    const bonusTrace: TimedPosition[] = traceBefore(question.bonus?.trace ?? [], cutoff);
    const times: number[] = [
        question.shownAt,
        ...rulings.map((ruling) => ruling.at),
        ...bonusScored,
        ...bonusTrace.map(([at]) => at),
    ];
    // Reading the tossup counts only when nobody answered it: then the end of reading is where it went dead
    const tossupTrace: TimedPosition[] = traceBefore(question.trace, cutoff);
    if (!rulings.some((ruling) => ruling.correct) && tossupTrace.length > 0) {
        times.push(tossupTrace[tossupTrace.length - 1][0]);
    }

    return Math.max(...times);
}

function voiceBefore(voice: VoiceBurst[] | undefined, cutoff: number | undefined): VoiceBurst[] {
    if (voice == undefined || voice.length === 0) {
        return [];
    }
    return cutoff == undefined ? voice : voice.filter(([start]) => start <= cutoff);
}

// Find the voice burst whose end sits closest to `targetAt` within `[targetAt - maxBefore, targetAt + maxAfter]`.
function burstEndingNear(
    voice: VoiceBurst[],
    targetAt: number,
    maxBefore: number,
    maxAfter: number
): VoiceBurst | undefined {
    let best: VoiceBurst | undefined;
    let bestDist = Infinity;
    for (const burst of voice) {
        const end: number = burst[1];
        if (end < targetAt - maxBefore || end > targetAt + maxAfter) {
            continue;
        }
        const dist: number = Math.abs(end - targetAt);
        if (dist < bestDist) {
            bestDist = dist;
            best = burst;
        }
    }
    return best;
}

// Exact dead-tossup silence from local VAD: from the reading burst ending near the last word until the moderator
// speaks again (calling "Time" / giving the answer) or moves on.
function deadSilenceFromVoice(voice: VoiceBurst[], lastWordAt: number, movedOnAt: number): number | undefined {
    if (voice.length === 0) {
        return undefined;
    }
    const endBurst: VoiceBurst | undefined = burstEndingNear(voice, lastWordAt, 2000, 500);
    if (endBurst == undefined) {
        return undefined;
    }
    const nextBurst: VoiceBurst | undefined = voice.find(
        ([start]) => start >= endBurst[1] + 1000 && start <= movedOnAt
    );
    const silenceEnd: number = nextBurst != undefined ? nextBurst[0] : movedOnAt;
    return silenceEnd >= endBurst[1] ? silenceEnd - endBurst[1] : undefined;
}

// Timestamp where a clean reading segment crosses from sentence s to sentence s + 1 (at `boundaryWord`).
function boundaryTimeInSegments(segments: IReadingSegment[], boundaryWord: number): number | undefined {
    for (const seg of segments) {
        const pts: TimedPosition[] = seg.points;
        for (let i = 1; i < pts.length; i++) {
            if (pts[i - 1][1] < boundaryWord && pts[i][1] >= boundaryWord && pts[i][1] <= boundaryWord + 3) {
                return pts[i][0];
            }
        }
    }
    return undefined;
}

// Inter-sentence silence beat near an ASR boundary timestamp (accounting for ~0.2-1.6 s ASR lag).
// Returns the silence gap in ms (150-2500 ms), or 0 if a single continuous voice burst bridged straight across.
function voicePauseNear(voice: VoiceBurst[], boundaryAt: number): number | undefined {
    const windowStart: number = boundaryAt - 1800;
    const windowEnd: number = boundaryAt + 400;

    let bestGap: number | undefined;
    let bestDist = Infinity;
    for (let i = 0; i + 1 < voice.length; i++) {
        const gapStart: number = voice[i][1];
        const gapEnd: number = voice[i + 1][0];
        const gap: number = gapEnd - gapStart;
        if (gap < 150 || gap > 2500) {
            continue;
        }
        const mid: number = (gapStart + gapEnd) / 2;
        if (mid >= windowStart && mid <= windowEnd) {
            const dist: number = Math.abs(mid - (boundaryAt - 500));
            if (dist < bestDist) {
                bestDist = dist;
                bestGap = gap;
            }
        }
    }
    if (bestGap != undefined) {
        return bestGap;
    }

    // No gap found: if a single continuous burst spanned straight across the boundary window, the reader ran the
    // sentences together with no pause (0 ms)
    const bridged: boolean = voice.some(([start, end]) => start <= boundaryAt - 1200 && end >= boundaryAt + 150);
    return bridged ? 0 : undefined;
}

function isProperNoun(word: string): boolean {
    const bare: string = word.replace(/^["'“‘(\[]+/, "").replace(/[^A-Za-z'-]+$/, "");
    return bare.length >= 2 && /^[A-Z][a-z]/.test(bare);
}

function cleanWord(word: string | undefined): string {
    return (word ?? "").replace(/^["'“‘(\[]+/, "").replace(/[.,;:!?"'”’)\]]+$/, "");
}

// Collect verbal stumbles (repeats / self-corrections) and mid-sentence hesitations at pronunciation-guided words
// or proper nouns, deduplicated within ±2 words per question.
function collectHardWordStumbles(
    question: IRoundTimingQuestion,
    cutoff: number | undefined,
    segments: IReadingSegment[],
    voice: VoiceBurst[],
    starts: number[],
    expectedMsPerWord: number
): IStumbleItem[] {
    const words: string[] = question.words ?? [];
    if (words.length === 0) {
        return [];
    }

    const guidedSet: ReadonlySet<number> = new Set(question.guidedWords ?? []);
    const sentStartSet: ReadonlySet<number> = new Set(starts);

    const classify = (idx: number): IStumbleItem["target"] => {
        if (idx < 0 || idx >= words.length) {
            return "other";
        }
        if (guidedSet.has(idx)) {
            return "guide";
        }
        if (!sentStartSet.has(idx) && isProperNoun(words[idx])) {
            return "name";
        }
        return "other";
    };

    const pickTarget = (candidates: number[]): { wordIndex: number; target: IStumbleItem["target"] } => {
        for (const idx of candidates) {
            if (classify(idx) === "guide") {
                return { wordIndex: idx, target: "guide" };
            }
        }
        for (const idx of candidates) {
            if (classify(idx) === "name") {
                return { wordIndex: idx, target: "name" };
            }
        }
        return { wordIndex: candidates[0], target: "other" };
    };

    const raw: IStumbleItem[] = [];

    // 1. Verbal stumbles (repeated content words or self-corrections from finalized ASR)
    for (const [at, wordIdx, kind] of question.stumbles ?? []) {
        if (cutoff != undefined && at > cutoff) {
            continue;
        }
        const hit = pickTarget([wordIdx, wordIdx + 1, wordIdx - 1].filter((i) => i >= 0 && i < words.length));
        raw.push({
            question: question.cycle + 1,
            word: cleanWord(words[hit.wordIndex]),
            wordIndex: hit.wordIndex,
            target: hit.target,
            kind,
        });
    }

    // 2. Mid-sentence ASR hesitations (>= 1 s excess pause) directly before/at a guided word or proper noun
    for (const seg of segments) {
        const pts: TimedPosition[] = seg.points;
        for (let i = 1; i < pts.length; i++) {
            const w0: number = pts[i - 1][1];
            const w1: number = pts[i][1];
            const deltaWords: number = w1 - w0;
            if (deltaWords <= 0 || deltaWords > 3 || sentStartSet.has(w0 + 1)) {
                continue;
            }
            const gap: number = pts[i][0] - pts[i - 1][0];
            const excessMs: number = gap - deltaWords * expectedMsPerWord;
            if (excessMs < hardWordHesitationMs) {
                continue;
            }

            const candidates: number[] = [];
            for (let w = w0 + 1; w <= Math.min(w1, words.length - 1); w++) {
                candidates.push(w);
            }
            if (candidates.length === 0) {
                continue;
            }
            const hit = pickTarget(candidates);
            if (hit.target === "guide" || hit.target === "name") {
                raw.push({
                    question: question.cycle + 1,
                    word: cleanWord(words[hit.wordIndex]),
                    wordIndex: hit.wordIndex,
                    target: hit.target,
                    kind: "hesitation",
                    ms: Math.round(gap - (deltaWords - 1) * expectedMsPerWord),
                });
            }
        }
    }

    // 3. Mid-sentence VAD silences (>= 800 ms) landing right before a guided word or proper noun
    if (voice.length >= 2) {
        const sentenceBoundaryTimes: number[] = [];
        for (let s = 0; s + 1 < starts.length; s++) {
            const bt: number | undefined = boundaryTimeInSegments(segments, starts[s + 1]);
            if (bt != undefined) {
                sentenceBoundaryTimes.push(bt);
            }
        }

        for (let i = 0; i + 1 < voice.length; i++) {
            const gapStart: number = voice[i][1];
            const gapEnd: number = voice[i + 1][0];
            const gap: number = gapEnd - gapStart;
            if (gap < hardWordVadSilenceMs || gap > 5000) {
                continue;
            }
            // Skip silences near a sentence end (those are inter-sentence beats, not mid-sentence hesitations)
            const nearBoundary: boolean = sentenceBoundaryTimes.some(
                (bt) => gapStart >= bt - 1800 && gapEnd <= bt + 500
            );
            if (nearBoundary) {
                continue;
            }

            // Find the reading segment containing this silence and the word resumed right after it
            for (const seg of segments) {
                if (seg.points.length < 2) {
                    continue;
                }
                const s0: number = seg.points[0][0] - 1200;
                const s1: number = seg.points[seg.points.length - 1][0];
                if (gapStart < s0 || gapEnd > s1) {
                    continue;
                }
                const resumed: TimedPosition | undefined = seg.points.find(
                    ([t]) => t >= gapEnd && t <= gapEnd + 1500
                );
                if (resumed == undefined) {
                    continue;
                }
                const w: number = resumed[1];
                const candidates: number[] = [w, w - 1, w + 1].filter(
                    (idx) => idx >= 0 && idx < words.length && !sentStartSet.has(idx)
                );
                if (candidates.length === 0) {
                    continue;
                }
                const hit = pickTarget(candidates);
                if (hit.target === "guide" || hit.target === "name") {
                    raw.push({
                        question: question.cycle + 1,
                        word: cleanWord(words[hit.wordIndex]),
                        wordIndex: hit.wordIndex,
                        target: hit.target,
                        kind: "hesitation",
                        ms: Math.round(gap),
                    });
                }
                break;
            }
        }
    }

    // Deduplicate within ±2 words (prefer verbal repeat/correction over hesitation, and guide over name)
    const rank = (item: IStumbleItem): number =>
        (item.kind === "hesitation" ? 0 : 10) + (item.target === "guide" ? 2 : item.target === "name" ? 1 : 0);
    const deduped: IStumbleItem[] = [];
    for (const entry of raw) {
        const existingIdx: number = deduped.findIndex((e) => Math.abs(e.wordIndex - entry.wordIndex) <= 2);
        if (existingIdx < 0) {
            deduped.push(entry);
        } else if (rank(entry) > rank(deduped[existingIdx])) {
            deduped[existingIdx] = entry;
        }
    }
    return deduped;
}

function positionAt(trace: TimedPosition[], at: number): number | undefined {
    let position: number | undefined;
    for (const [time, word] of trace) {
        if (time > at) {
            break;
        }

        position = word;
    }

    return position;
}

function summarize(items: ITimedItem[], listed?: (item: ITimedItem) => boolean): ITimingSummary {
    if (items.length === 0) {
        return { count: 0, longest: [] };
    }

    const values: number[] = items.map((item) => item.ms);
    const total: number = values.reduce((sum, value) => sum + value, 0);
    return {
        count: items.length,
        medianMs: median(values),
        averageMs: total / items.length,
        totalMs: total,
        longest: [...items]
            .filter((item) => listed == undefined || listed(item))
            .sort((a, b) => b.ms - a.ms)
            .slice(0, 3),
    };
}

function percentile(values: number[], p: number): number {
    const sorted: number[] = [...values].sort((a, b) => a - b);
    const index: number = (sorted.length - 1) * p;
    const lo: number = Math.floor(index);
    const hi: number = Math.ceil(index);
    return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (index - lo);
}

function median(values: number[]): number {
    return percentile(values, 0.5);
}
