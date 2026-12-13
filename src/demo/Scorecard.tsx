// Experimental: the moderator's post-round scorecard on Klaxon's moderator page. Turned on per screen from MODAQ's
// menu ("Moderator scorecard (experimental)"); off for everyone until then. Combines what this screen timed
// (MODAQ's src/scorecard) with what the room saw (GET /api/rooms/:code/scorecard). Only the moderator sees it.

import * as React from "react";

import {
    bonusConferLongMs,
    bonusConferShortMissedMs,
    bonusPartLongMs,
    bonusPartShortMissedMs,
    buildRoundScorecard,
    deadTossupShortWaitMs,
    IRoundScorecard,
    IStumbleItem,
    ITimedItem,
    ITimingSummary,
} from "../scorecard/RoundScorecard";
import { clearRoundTiming, getRoundTiming, IRoundTimingLog } from "../scorecard/RoundTiming";

interface IRoomRoundSummary {
    buzzes: number;
    acceptedBuzzes: number;
    buzzToRuling: { count: number; medianMs: number | null; slowest: { question: number | null; ms: number }[] };
    accidentalClears: number;
    undoneClears: number;
    withdrawals: { count: number; byPlayer: number; free: number };
    stuckAlerts: number;
    protests: { count: number; byStatus: Record<string, number> };
    errata: { count: number; thrownOut: number };
}

interface IHighlight {
    kind: "good" | "warn" | "info";
    text: string;
}

export interface IScorecard {
    // Where this game's timings are filed (ModaqControl's roundTimingKey)
    key: string;
    enabled: boolean;
    onChange: (enabled: boolean) => void;
    // The toolbar button and the panel it opens; nothing while the scorecard is off
    button: JSX.Element | null;
    panel: JSX.Element | null;
}

/**
 * One game's scorecard. `game` names the game within the room (a round, a packet), so each gets its own timings.
 */
export function useScorecard(code: string, token: string | null, game: string, round: string | null): IScorecard {
    const key = `klaxon-${code}-${game}`;
    const [enabled, setEnabled] = React.useState(false);
    const [open, setOpen] = React.useState(false);
    const onChange = React.useCallback((on: boolean) => {
        setEnabled(on);
        if (!on) {
            setOpen(false);
        }
    }, []);

    const button: JSX.Element | null = enabled ? (
        <button
            onClick={() => setOpen((v) => !v)}
            title="Timing, rulings and reading for this round. Only you see it."
        >
            {open ? "Hide your round" : "Your round"}
        </button>
    ) : null;
    const panel: JSX.Element | null =
        enabled && open ? (
            <ScorecardPanel code={code} token={token} timingKey={key} round={round} onClose={() => setOpen(false)} />
        ) : null;
    return { key, enabled, onChange, button, panel };
}

function ScorecardPanel(props: {
    code: string;
    token: string | null;
    timingKey: string;
    round: string | null;
    onClose: () => void;
}): JSX.Element {
    const { code, token, timingKey, round } = props;
    const [refreshes, setRefreshes] = React.useState(0);
    // The log is the recorder's live object, so it's re-read (and the card rebuilt) on every refresh
    const [timing, card]: [IRoundTimingLog | undefined, IRoundScorecard | undefined] = React.useMemo(() => {
        const log: IRoundTimingLog | undefined = getRoundTiming(timingKey);
        return [log, log == undefined ? undefined : buildRoundScorecard(log)];
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [timingKey, refreshes]);
    const startedAt: number = timing?.startedAt ?? 0;

    const [room, setRoom] = React.useState<IRoomRoundSummary | undefined>();
    const [roomError, setRoomError] = React.useState("");
    React.useEffect(() => {
        let cancelled = false;
        const sessionToken: string = localStorage.getItem("bz_sessionToken") || "";
        const params = new URLSearchParams({ token: token || "", sessionToken, since: String(startedAt) });
        if (round != null) {
            params.set("round", round);
        }

        fetch(`/api/rooms/${code}/scorecard?${params.toString()}`)
            .then((res) => (res.ok ? res.json() : Promise.reject(new Error(res.statusText))))
            .then((summary: IRoomRoundSummary) => !cancelled && setRoom(summary))
            .catch((error: Error) => !cancelled && setRoomError(error.message));
        return () => {
            cancelled = true;
        };
    }, [code, token, round, startedAt, refreshes]);

    const highlights: IHighlight[] = React.useMemo(() => buildHighlights(card, room), [card, room]);

    const roomHasEvents: boolean =
        room != undefined &&
        (room.accidentalClears > 0 ||
            room.undoneClears > 0 ||
            room.withdrawals.count > 0 ||
            room.stuckAlerts > 0 ||
            room.protests.count > 0 ||
            room.errata.count > 0);

    return (
        <div className="mod-prev mod-scorecard" role="dialog" aria-label="Your round">
            <div className="sc-head">
                <h3>
                    Your round <span className="sc-tag">experimental</span>{" "}
                    <span className="sc-private">Only you see this</span>
                </h3>
                <span className="sc-actions">
                    <button onClick={() => setRefreshes((n) => n + 1)}>Refresh</button>
                    <button onClick={props.onClose}>Close</button>
                </span>
            </div>

            {highlights.length > 0 && (
                <ul className="sc-highlights" aria-label="At a glance">
                    {highlights.map((h, idx) => (
                        <li key={idx} className={`sc-hl sc-hl-${h.kind}`}>
                            <span className="sc-dot" aria-hidden="true" />
                            <span>{h.text}</span>
                        </li>
                    ))}
                </ul>
            )}

            {card == undefined || card.questionsShown === 0 ? (
                <p className="sc-empty">Nothing timed yet.</p>
            ) : (
                <>
                    <section>
                        <h4>Pacing</h4>
                        <dl>
                            <Row
                                label="Questions"
                                value={
                                    card.questionsPlayed > 0
                                        ? `${card.questionsPlayed} (${card.convertedTossups} converted, ${card.deadTossups} dead)`
                                        : String(card.questionsShown)
                                }
                            />
                            {card.roundMs != undefined && (
                                <Row
                                    label="Round length"
                                    tip="A 20-tossup round with bonuses typically runs 25–35 min (~1:15–1:45 per question)."
                                    value={
                                        card.msPerQuestion != undefined
                                            ? `${clock(card.roundMs)} (${seconds(card.msPerQuestion)} / Q)`
                                            : clock(card.roundMs)
                                    }
                                />
                            )}
                            <SummaryRow
                                label="Between questions"
                                tip="End of one question to the first word of the next. Breaks over 1 min and unfollowed bonuses are excluded."
                                summary={card.betweenQuestions}
                                showTotal={card.betweenQuestions.count >= 2}
                            />
                            {card.breaks.length > 0 && (
                                <Row
                                    label={`Breaks (${card.breaks.length})`}
                                    tip="Gaps over 1 minute (score checks, timeouts, protests)."
                                    value={card.breaks
                                        .map((b) => `Before Q${b.question} (${clock(b.ms)})`)
                                        .join(" · ")}
                                />
                            )}
                            {card.deadTossupWait.count > 0 && (
                                <Row
                                    label={`Dead-tossup wait (${card.deadTossupWait.count})`}
                                    tip={
                                        card.deadTossupWait.fromVoice
                                            ? "Silence from your voice stopping on the last word until calling time or moving on (5 s rule)."
                                            : "From the last word heard to moving on. Standard rule: 5 s."
                                    }
                                    value={formatTiming(card.deadTossupWait)}
                                    note={
                                        card.deadTossupWait.shortWaits.length > 0
                                            ? `Under ${seconds(deadTossupShortWaitMs)}: ${card.deadTossupWait.shortWaits
                                                  .map(item)
                                                  .join(", ")}`
                                            : undefined
                                    }
                                />
                            )}
                        </dl>
                    </section>

                    <section>
                        <h4>Timing</h4>
                        <dl>
                            {card.tossupAnswerWait.count > 0 ? (
                                <Row
                                    label={`Buzz to ruling (${card.tossupAnswerWait.count})`}
                                    tip="From buzz-in to ruling entered. Standard rule: 3 s to begin answering."
                                    value={formatTiming(card.tossupAnswerWait)}
                                    note={
                                        [
                                            card.tossupAnswerWait.correctMedianMs != undefined &&
                                            card.tossupAnswerWait.wrongMedianMs != undefined
                                                ? `Correct ${seconds(card.tossupAnswerWait.correctMedianMs)} · Wrong ${seconds(
                                                      card.tossupAnswerWait.wrongMedianMs
                                                  )}`
                                                : undefined,
                                            card.tossupAnswerWait.longest.length > 0
                                                ? `Slowest: ${card.tossupAnswerWait.longest.map(item).join(", ")}`
                                                : undefined,
                                        ]
                                            .filter(Boolean)
                                            .join(" · ") || undefined
                                    }
                                />
                            ) : room?.buzzToRuling.medianMs != null ? (
                                <Row
                                    label={`Buzz to ruling (${room.buzzToRuling.count})`}
                                    tip="From Klaxon buzz-in to buzzer clear."
                                    value={seconds(room.buzzToRuling.medianMs)}
                                    note={
                                        room.buzzToRuling.count >= 2 && room.buzzToRuling.slowest[0]?.ms > 7000
                                            ? `Slowest: ${room.buzzToRuling.slowest
                                                  .filter((w) => w.ms > 7000)
                                                  .map((w) => `${w.question ? `Q${w.question} ` : ""}${seconds(w.ms)}`)
                                                  .join(", ")}`
                                            : undefined
                                    }
                                />
                            ) : (
                                <Row
                                    label="Buzz to ruling"
                                    tip="From buzz-in to ruling entered."
                                    value="—"
                                />
                            )}
                            {card.postNegResume.count > 0 && (
                                <SummaryRow
                                    label="Resume after neg"
                                    tip="From a mid-tossup wrong ruling to reading the next word."
                                    summary={card.postNegResume}
                                />
                            )}
                            {card.bonusConferWait.count > 0 && (
                                <Row
                                    label={`Bonus conferring (${card.bonusConferWait.count})`}
                                    tip="Silence from your voice finishing a bonus part until prompting or ruling (5 s rule)."
                                    value={formatTiming(card.bonusConferWait)}
                                    note={
                                        [
                                            card.bonusConferWait.longest.length > 0
                                                ? `Over ${seconds(bonusConferLongMs)}: ${card.bonusConferWait.longest
                                                      .map(shortBonusItem)
                                                      .join(", ")}`
                                                : undefined,
                                            card.bonusConferWait.shortUnconverted.length > 0
                                                ? `Quick missed (< ${seconds(
                                                      bonusConferShortMissedMs
                                                  )}): ${card.bonusConferWait.shortUnconverted
                                                      .map(shortBonusItem)
                                                      .join(", ")}`
                                                : undefined,
                                        ]
                                            .filter(Boolean)
                                            .join(" · ") || undefined
                                    }
                                />
                            )}
                            <Row
                                label={
                                    card.bonusPartWait.count > 0
                                        ? `Bonus parts (${card.bonusPartWait.count})`
                                        : "Bonus parts"
                                }
                                tip="End of each part to reading the next (covers ~5 s confer, answer, ruling, and transition)."
                                value={card.bonusPartWait.count > 0 ? formatTiming(card.bonusPartWait) : "—"}
                                note={
                                    card.bonusPartWait.count === 0
                                        ? "Needs read-along"
                                        : [
                                              card.bonusPartWait.longest.length > 0
                                                  ? `Over ${seconds(bonusPartLongMs)}: ${card.bonusPartWait.longest
                                                        .map(shortBonusItem)
                                                        .join(", ")}`
                                                  : undefined,
                                              card.bonusConferWait.count === 0 &&
                                              card.bonusPartWait.shortUnconverted.length > 0
                                                  ? `Quick missed (< ${seconds(bonusPartShortMissedMs)}): ${card.bonusPartWait.shortUnconverted
                                                        .map(shortBonusItem)
                                                        .join(", ")}`
                                                  : undefined,
                                          ]
                                              .filter(Boolean)
                                              .join(" · ") || undefined
                                }
                            />
                            {card.bonusDuration.count > 0 && (
                                <SummaryRow
                                    label="Full bonus"
                                    tip="Start of bonus to finishing part 3. Typical: 30–45 s."
                                    summary={card.bonusDuration}
                                />
                            )}
                            {card.rulingHeardToEntered.count > 0 && (
                                <SummaryRow
                                    label="Spoken to entered"
                                    tip='From hearing "correct"/"neg"/"power" to entering the ruling in MODAQ.'
                                    summary={card.rulingHeardToEntered}
                                />
                            )}
                        </dl>
                    </section>

                    <section>
                        <h4>Reading</h4>
                        {card.reading == undefined ? (
                            <p className="sc-empty">{shortHiddenReason(card.readingHiddenBecause)}</p>
                        ) : (
                            <dl>
                                {card.reading.wordsPerMinute != undefined && (
                                    <Row
                                        label="Pace"
                                        tip="Typical competitive quizbowl pace: 150–200 WPM."
                                        value={`${Math.round(card.reading.wordsPerMinute)} WPM`}
                                        note={
                                            [
                                                card.reading.paceRangeWpm != undefined
                                                    ? `${Math.round(card.reading.paceRangeWpm[0])}–${Math.round(
                                                          card.reading.paceRangeWpm[1]
                                                      )} WPM middle half`
                                                    : undefined,
                                                shortDrift(card.reading.paceDrift),
                                            ]
                                                .filter(Boolean)
                                                .join(" · ") || undefined
                                        }
                                    />
                                )}
                                <Row
                                    label="Heard"
                                    tip="Share of played tossups followed by read-along."
                                    value={`${card.reading.tossupsHeard} / ${card.reading.tossupsEligible} (${Math.round(
                                        card.reading.coverage * 100
                                    )}%)`}
                                />
                                {card.reading.powerPaceRatio != undefined && (
                                    <Row
                                        label="After power (*)"
                                        tip="Reading speed after the power mark compared to in-power clues."
                                        value={shortRatio(card.reading.powerPaceRatio, "Steady")}
                                    />
                                )}
                                {card.reading.giveawayPaceRatio != undefined && (
                                    <Row
                                        label="Giveaways"
                                        tip="Reading speed on the final sentence compared to earlier clues."
                                        value={shortRatio(card.reading.giveawayPaceRatio, "Steady")}
                                    />
                                )}
                                {card.reading.reboundPaceRatio != undefined && (
                                    <Row
                                        label="Rebounds"
                                        tip="Reading speed after a wrong buzz compared to before it."
                                        value={shortRatio(card.reading.reboundPaceRatio, "Steady")}
                                    />
                                )}
                                <Row
                                    label="Stopped on buzz"
                                    tip={
                                        card.reading.stopOnBuzz.count > 0
                                            ? "Voice-stop reaction time after a Klaxon buzz (typical ~0.2–0.5 s) and whether reading ran past the buzz."
                                            : "Whether reading continued more than 2 words past a buzz after recognizer catch-up."
                                    }
                                    value={
                                        card.reading.keptReading.length > 0
                                            ? card.reading.keptReading.map(item).join(" · ")
                                            : card.reading.stopOnBuzz.count > 0
                                            ? `${seconds(card.reading.stopOnBuzz.medianMs)} · clean`
                                            : "Clean"
                                    }
                                    note={
                                        card.reading.stopOnBuzz.longest.length > 0
                                            ? `Slowest stop: ${card.reading.stopOnBuzz.longest.map(item).join(", ")}`
                                            : undefined
                                    }
                                />
                                {card.reading.sentencePause.count >= 2 && (
                                    <Row
                                        label="Sentence beat"
                                        tip="Silence between sentences from local mic (crisp quizbowl beat: 0.4–0.9 s)."
                                        value={formatTiming(card.reading.sentencePause)}
                                        note={
                                            (card.reading.sentencePause.medianMs ?? 999) < 250
                                                ? "Short beat — sentences running close together"
                                                : undefined
                                        }
                                    />
                                )}
                                <Row
                                    label="Pauses (> 2 s)"
                                    tip="Mid-tossup stalls over 2 s beyond normal reading pace."
                                    value={
                                        card.reading.longPauses.length > 0
                                            ? card.reading.longPauses.map(shortPauseItem).join(" · ")
                                            : "None"
                                    }
                                />
                                {card.reading.hardWordStumbles.total > 0 && (
                                    <Row
                                        label="Hard words"
                                        tip="Verbal repeats, self-corrections, or mid-sentence hesitations at pronunciation guides and proper nouns."
                                        value={formatStumbleCounts(card.reading.hardWordStumbles)}
                                        note={card.reading.hardWordStumbles.items.map(shortStumbleItem).join(" · ")}
                                    />
                                )}
                                {card.reading.voiceFadeDb != undefined && Math.abs(card.reading.voiceFadeDb) >= 3 && (
                                    <Row
                                        label="Volume"
                                        tip="Change in median reading volume from first half to second half of the round."
                                        value={`${card.reading.voiceFadeDb > 0 ? "+" : "−"}${Math.abs(
                                            card.reading.voiceFadeDb
                                        ).toFixed(1)} dB in 2nd half`}
                                    />
                                )}
                                {card.reading.slowestSentences.length > 0 && card.reading.sentenceSeconds.count >= 4 && (
                                    <Row
                                        label="Slowest sentences"
                                        value={card.reading.slowestSentences
                                            .map((s) => `Q${s.question} s${s.sentence} (${s.wordsPerSecond.toFixed(1)} w/s)`)
                                            .join(" · ")}
                                    />
                                )}
                                {card.reading.buzzNudgeMedian != undefined &&
                                    Math.abs(Math.round(card.reading.buzzNudgeMedian)) >= 1 && (
                                        <Row
                                            label="Buzz-point offset"
                                            tip={`Saved word vs. read-along across ${card.reading.buzzNudges} mid-tossup buzzes.`}
                                            value={shortNudge(card.reading.buzzNudgeMedian)}
                                        />
                                    )}
                            </dl>
                        )}
                    </section>
                </>
            )}

            <section>
                <h4>Room</h4>
                {room == undefined ? (
                    <p className="sc-empty">{roomError ? `Unavailable (${roomError})` : "Loading…"}</p>
                ) : room.buzzes === 0 && !roomHasEvents ? (
                    <p className="sc-empty">No buzzer activity yet.</p>
                ) : (
                    <dl>
                        <Row
                            label="Buzzes"
                            value={
                                room.buzzes === room.acceptedBuzzes
                                    ? String(room.acceptedBuzzes)
                                    : `${room.acceptedBuzzes} accepted / ${room.buzzes} attempts`
                            }
                            note={!roomHasEvents ? "No clears, withdrawals, protests, or errata" : undefined}
                        />
                        {(room.accidentalClears > 0 || room.undoneClears > 0) && (
                            <Row
                                label="Clears"
                                value={[
                                    room.accidentalClears > 0 ? `${room.accidentalClears} accidental` : undefined,
                                    room.undoneClears > 0 ? `${room.undoneClears} undone` : undefined,
                                ]
                                    .filter(Boolean)
                                    .join(" · ")}
                            />
                        )}
                        {room.withdrawals.count > 0 && (
                            <Row
                                label="Withdrawals"
                                value={`${room.withdrawals.count}${
                                    room.withdrawals.byPlayer > 0 ? ` (${room.withdrawals.byPlayer} by player)` : ""
                                }`}
                            />
                        )}
                        {room.stuckAlerts > 0 && (
                            <Row
                                label="Stuck alerts"
                                tip='Players tapped "Is the buzzer stuck?" after waiting 10+ s.'
                                value={String(room.stuckAlerts)}
                            />
                        )}
                        {room.protests.count > 0 && (
                            <Row
                                label="Protests"
                                value={Object.entries(room.protests.byStatus)
                                    .map(([status, n]) => `${n} ${status}`)
                                    .join(", ")}
                            />
                        )}
                        {room.errata.count > 0 && (
                            <Row
                                label="Errata"
                                value={`${room.errata.count}${
                                    room.errata.thrownOut ? ` (${room.errata.thrownOut} thrown out)` : ""
                                }`}
                            />
                        )}
                    </dl>
                )}
            </section>

            {timing != undefined && (
                <p className="sc-foot">
                    <button
                        className="sc-clear"
                        onClick={() => {
                            clearRoundTiming(timingKey);
                            setRefreshes((n) => n + 1);
                        }}
                    >
                        Clear timings
                    </button>
                </p>
            )}
        </div>
    );
}

function buildHighlights(card: IRoundScorecard | undefined, room: IRoomRoundSummary | undefined): IHighlight[] {
    const out: IHighlight[] = [];
    if (card != undefined) {
        const reading = card.reading;
        if (reading != undefined) {
            if (reading.keptReading.length > 0) {
                out.push({
                    kind: "warn",
                    text: `Kept reading past a buzz on ${reading.keptReading
                        .slice(0, 3)
                        .map((k) => `Q${k.question}`)
                        .join(", ")}`,
                });
            } else if (card.tossupAnswerWait.count >= 3) {
                out.push({ kind: "good", text: "Stopped cleanly on every buzz" });
            }

            if (reading.wordsPerMinute != undefined) {
                const wpm = Math.round(reading.wordsPerMinute);
                const driftPct =
                    reading.paceDrift != undefined ? Math.round(Math.abs(reading.paceDrift - 1) * 100) : 0;
                if (wpm < 140) {
                    out.push({ kind: "warn", text: `Slow pace (${wpm} WPM; typical 150–200)` });
                } else if (wpm > 215) {
                    out.push({ kind: "warn", text: `Fast pace (${wpm} WPM; typical 150–200)` });
                } else if (driftPct >= 12 && reading.paceDrift != undefined) {
                    out.push({
                        kind: "warn",
                        text: `${wpm} WPM · ${driftPct}% ${
                            reading.paceDrift > 1 ? "faster" : "slower"
                        } in second half`,
                    });
                } else if (reading.tossupsHeard >= 3) {
                    out.push({
                        kind: "good",
                        text: reading.paceDrift != undefined ? `${wpm} WPM · steady pace` : `${wpm} WPM`,
                    });
                }
            }

            if (reading.giveawayPaceRatio != undefined && Math.abs(reading.giveawayPaceRatio - 1) >= 0.14) {
                const pct = Math.round(Math.abs(reading.giveawayPaceRatio - 1) * 100);
                out.push({
                    kind: pct >= 18 ? "warn" : "info",
                    text: `Giveaways ${pct}% ${reading.giveawayPaceRatio > 1 ? "faster" : "slower"} than earlier clues`,
                });
            }

            if (reading.reboundPaceRatio != undefined && Math.abs(reading.reboundPaceRatio - 1) >= 0.14) {
                const pct = Math.round(Math.abs(reading.reboundPaceRatio - 1) * 100);
                out.push({
                    kind: "info",
                    text: `Rebounds ${pct}% ${reading.reboundPaceRatio > 1 ? "faster" : "slower"} after a neg`,
                });
            }

            if (reading.powerPaceRatio != undefined && Math.abs(reading.powerPaceRatio - 1) >= 0.14) {
                const pct = Math.round(Math.abs(reading.powerPaceRatio - 1) * 100);
                out.push({
                    kind: "info",
                    text: `${pct}% ${reading.powerPaceRatio > 1 ? "faster" : "slower"} after (*)`,
                });
            }

            if (reading.hardWordStumbles.atGuides >= 2) {
                out.push({
                    kind: "info",
                    text: `${reading.hardWordStumbles.atGuides} stumbles at pronunciation guides — try Guides above words in View`,
                });
            }

            if (
                reading.sentencePause.count >= 4 &&
                reading.sentencePause.medianMs != undefined &&
                reading.sentencePause.medianMs < 250
            ) {
                out.push({
                    kind: "info",
                    text: `Tight sentence cadence (${seconds(reading.sentencePause.medianMs)} beat between clues)`,
                });
            }

            if (reading.voiceFadeDb != undefined && reading.voiceFadeDb <= -3.5) {
                out.push({
                    kind: "info",
                    text: `Voice dropped ${Math.abs(reading.voiceFadeDb).toFixed(0)} dB in second half`,
                });
            }

            if (reading.buzzNudgeMedian != undefined && Math.abs(Math.round(reading.buzzNudgeMedian)) >= 1) {
                const w = Math.round(reading.buzzNudgeMedian);
                out.push({
                    kind: "info",
                    text: `Try a ${w > 0 ? "+" : ""}${w} buzz-point offset in Options`,
                });
            }
        }

        if (card.deadTossupWait.shortWaits.length > 0) {
            out.push({
                kind: "warn",
                text: `Short dead-tossup wait (< ${seconds(deadTossupShortWaitMs)}): ${card.deadTossupWait.shortWaits
                    .slice(0, 2)
                    .map(item)
                    .join(", ")}`,
            });
        } else if (card.deadTossupWait.count >= 2) {
            out.push({ kind: "good", text: `Full wait on all ${card.deadTossupWait.count} dead tossups` });
        }

        if (card.bonusConferWait.shortUnconverted.length > 0) {
            out.push({
                kind: "warn",
                text: `Short bonus confer (< ${seconds(
                    bonusConferShortMissedMs
                )}): ${card.bonusConferWait.shortUnconverted.slice(0, 2).map(shortBonusItem).join(", ")}`,
            });
        } else if (card.bonusPartWait.overLong > 0) {
            out.push({
                kind: "warn",
                text: `${card.bonusPartWait.overLong} bonus part${
                    card.bonusPartWait.overLong === 1 ? "" : "s"
                } over ${seconds(bonusPartLongMs)}`,
            });
        }
    }

    if (room != undefined && room.stuckAlerts > 0) {
        out.push({
            kind: "warn",
            text: `Stuck-buzzer alert tapped ${room.stuckAlerts} time${room.stuckAlerts === 1 ? "" : "s"}`,
        });
    }

    const order: Record<IHighlight["kind"], number> = { warn: 0, info: 1, good: 2 };
    return out.sort((a, b) => order[a.kind] - order[b.kind]).slice(0, 4);
}

function Row(props: { label: string; value: string; note?: string; tip?: string }): JSX.Element {
    return (
        <>
            <dt className={props.tip ? "sc-tip" : undefined} title={props.tip}>
                {props.label}
            </dt>
            <dd>
                {props.value}
                {props.note && <span className="sc-note">{props.note}</span>}
            </dd>
        </>
    );
}

function SummaryRow(props: {
    label: string;
    summary: ITimingSummary;
    tip?: string;
    showTotal?: boolean;
}): JSX.Element {
    const { summary } = props;
    if (summary.count === 0) {
        return <Row label={props.label} value="—" tip={props.tip} />;
    }

    const valueParts: string[] = [formatTiming(summary)];
    if (props.showTotal && summary.totalMs != undefined) {
        valueParts.push(`${clock(summary.totalMs)} total`);
    }

    const note: string | undefined =
        summary.longest.length > 0 ? `Slowest: ${summary.longest.map(item).join(", ")}` : undefined;
    return (
        <Row
            label={`${props.label} (${summary.count})`}
            tip={props.tip}
            value={valueParts.join(" · ")}
            note={note}
        />
    );
}

// Show median cleanly; add average only when count >= 3 and average diverges noticeably from median.
function formatTiming(summary: ITimingSummary): string {
    if (summary.medianMs == undefined) {
        return "—";
    }
    const med: string = seconds(summary.medianMs);
    if (
        summary.count >= 3 &&
        summary.averageMs != undefined &&
        Math.abs(summary.averageMs - summary.medianMs) >= Math.max(500, summary.medianMs * 0.15)
    ) {
        return `${med} typical · ${seconds(summary.averageMs)} avg`;
    }
    return med;
}

const item = (i: ITimedItem): string => `Q${i.question} ${seconds(i.ms)}${i.detail ? ` (${i.detail})` : ""}`;

const shortBonusItem = (i: ITimedItem): string =>
    `Q${i.question}${i.detail ? ` ${i.detail.replace("part ", "p")}` : ""} (${seconds(i.ms)})`;

const shortPauseItem = (i: ITimedItem): string => {
    const quoted: RegExpExecArray | null = /“([^”]+)”/.exec(i.detail ?? "");
    return `Q${i.question} ${seconds(i.ms)}${quoted ? ` (“${quoted[1]}”)` : ""}`;
};

const shortStumbleItem = (s: IStumbleItem): string =>
    `Q${s.question} “${s.word}”${s.ms != undefined ? ` (${seconds(s.ms)})` : ""}`;

function formatStumbleCounts(summary: { total: number; atGuides: number; atNames: number }): string {
    const parts: string[] = [];
    if (summary.atGuides > 0) {
        parts.push(`${summary.atGuides} guide${summary.atGuides === 1 ? "" : "s"}`);
    }
    if (summary.atNames > 0) {
        parts.push(`${summary.atNames} name${summary.atNames === 1 ? "" : "s"}`);
    }
    return parts.length > 0 ? `${summary.total} (${parts.join(", ")})` : String(summary.total);
}

function shortHiddenReason(reason: string | undefined): string {
    if (reason == undefined) {
        return "Read-along off.";
    }
    if (reason.startsWith("Read-along wasn't on")) {
        return "Turn on microphone read-along for reading stats.";
    }
    const match: RegExpExecArray | null = /(\d+ of \d+)/.exec(reason);
    return match ? `Read-along heard ${match[1]} tossups (needs 60%+).` : reason;
}

function seconds(ms: number | null | undefined): string {
    if (ms == undefined) {
        return "—";
    }

    return ms >= 60000 ? clock(ms) : `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s`;
}

function clock(ms: number): string {
    const total: number = Math.round(ms / 1000);
    const h: number = Math.floor(total / 3600);
    const m: number = Math.floor((total % 3600) / 60);
    const s: string = String(total % 60).padStart(2, "0");
    return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

function shortDrift(ratio: number | undefined): string | undefined {
    if (ratio == undefined) {
        return undefined;
    }
    if (Math.abs(ratio - 1) < 0.08) {
        return "steady";
    }
    const pct = Math.round(Math.abs(ratio - 1) * 100);
    return `${ratio > 1 ? "+" : "−"}${pct}% in 2nd half`;
}

function shortRatio(ratio: number, steadyLabel: string): string {
    if (Math.abs(ratio - 1) < 0.1) {
        return steadyLabel;
    }
    const pct = Math.round(Math.abs(ratio - 1) * 100);
    return `${pct}% ${ratio > 1 ? "faster" : "slower"}`;
}

function shortNudge(median: number): string {
    const words: number = Math.round(median);
    return `Try ${words > 0 ? "+" : ""}${words} word${Math.abs(words) === 1 ? "" : "s"} in Options`;
}

// Timings from games over a fortnight old are dropped, so they don't pile up in this browser
export function pruneOldRoundTimings(): void {
    try {
        const cutoff: number = Date.now() - 14 * 24 * 60 * 60 * 1000;
        for (let i = localStorage.length - 1; i >= 0; i--) {
            const storageKey: string | null = localStorage.key(i);
            if (storageKey?.startsWith("modaq-round-timing:")) {
                const log = getRoundTiming(storageKey.slice("modaq-round-timing:".length));
                if (log == undefined || log.startedAt < cutoff) {
                    localStorage.removeItem(storageKey);
                }
            }
        }
    } catch {
        // Storage unavailable: nothing to prune
    }
}
