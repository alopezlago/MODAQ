import * as React from "react";
import { observer } from "mobx-react-lite";

import * as CycleChooserController from "../CycleChooserController";
import * as GameFormats from "../../state/GameFormats";
import * as PhoneView from "../../state/PhoneView";
import * as TossupQuestionController from "../TossupQuestionController";
import { AboveTossupContext } from "../../contexts/AboveTossupContext";
import { BelowTossupContext } from "../../contexts/BelowTossupContext";
import { IPhoneHost, PhoneHostContext } from "../../contexts/PhoneHostContext";
import { useAppState } from "../../contexts/StateContext";
import { useTiebreakers } from "../../contexts/TiebreakerContext";
import { UndoContext } from "../../contexts/UndoContext";
import { AppState } from "../../state/AppState";
import { Cycle } from "../../state/Cycle";
import { ITossupAnswerEvent } from "../../state/Events";
import { GameState } from "../../state/GameState";
import { IGameFormat } from "../../state/IGameFormat";
import { Bonus, ITossupWord, Tossup } from "../../state/PacketState";
import { Player } from "../../state/TeamState";
import { UIState } from "../../state/UIState";
import { Answer } from "../Answer";
import { onNextClick } from "../CycleChooser";
import { BonusProtestDialog } from "../dialogs/BonusProtestDialog";
import { TossupProtestDialog } from "../dialogs/TossupProtestDialog";
import { buildReadingLayout, ReadingUnit } from "../ClueLines";
import { FormattedText } from "../FormattedText";
import { ReaderFollowerIndicator } from "../ReaderFollowerIndicator";
import { useReaderFollower } from "../useReaderFollower";
import { isPartMarked, PhoneBonus } from "./PhoneBonus";
import { IWho, PhonePick, PhoneRule } from "./PhoneBuzzMenu";
import { getWordsWithRepeatedGuides } from "../RepeatedGuides";
import { getGuideKey, GuidedWords, PhoneText } from "./PhoneGuides";
import { IBox, IMenuPlacement, nearestBox, placeMenu, isClearOfWord } from "./PhoneMenuPlacement";
import { signed } from "./PhoneScores";
import { PhoneSheet } from "./PhoneSheet";
import { useAutoScroll } from "./useAutoScroll";
import { IPages, pageMargin, usePages } from "./usePages";

// A tap that lands just as the screen changes was meant for what was there before
const settleInMs = 300;

// Holding this long shows the word under the finger, large, until it lifts
const holdInMs = 130;

// The next in the queue is asked right after a wrong answer, on the same word
const nextInQueueInMs = 5000;

// A finger that moves this far, quickly, turns the page
const swipeInPixels = 40;

const largestText = 24;
const smallestText = 18;
const longBonusText = 20;

/** One thing the reader did, said in the bar and taken back by Undo */
interface IStep {
    kind: "move" | "rule" | "remove" | "part" | "clear";
    label: string;
    cycleIndex: number;
    onBonus: boolean;

    /** How far back the game's own history went once this was done. Any deeper, and something else came after. */
    depth: number;
    at: number;
    wordIndex?: number;
    player?: IWho;

    /** It let go of the host's buzz, so undoing it puts that back too */
    hadHostBuzz?: boolean;
}

const isSame = (a: IWho | undefined, b: IWho | undefined): boolean =>
    a != undefined && b != undefined && a.name === b.name && a.teamName === b.teamName;

/**
 * The question alone, laid out for a phone: tap a word and a menu floats by it, over or under, without moving the
 * text. It works on the same game as the desktop page, so either can take over from the other mid-question.
 */
export const PhoneReader = observer(function PhoneReader(): JSX.Element {
    const appState: AppState = useAppState();
    const tiebreakers = useTiebreakers();
    const history = React.useContext(UndoContext);
    const host: IPhoneHost | undefined = React.useContext(PhoneHostContext);
    const aboveTossup: React.ReactNode = React.useContext(AboveTossupContext);
    const belowTossup: React.ReactNode = React.useContext(BelowTossupContext);

    const uiState: UIState = appState.uiState;
    const game: GameState = appState.activeGame;
    const gameFormat: IGameFormat = game.gameFormat;
    const cycleIndex: number = uiState.cycleIndex;
    const cycle: Cycle | undefined = game.playableCycles[cycleIndex];
    const tossupIndex: number = game.getTossupIndex(cycleIndex);
    const tossup: Tossup | undefined =
        tossupIndex >= 0 && tossupIndex < game.packet.tossups.length ? game.packet.tossups[tossupIndex] : undefined;
    const bonusIndex: number = game.getBonusIndex(cycleIndex);
    const bonus: Bonus | undefined =
        GameFormats.hasBonuses(gameFormat) && bonusIndex >= 0 && bonusIndex < game.packet.bonuses.length
            ? game.packet.bonuses[bonusIndex]
            : undefined;
    const onBonus: boolean = CycleChooserController.isOnBonus(appState);

    useReaderFollower(appState, cycle, tossup, bonusIndex);

    const isRepeating: boolean = uiState.repeatPronunciationGuides;
    const words: ITossupWord[] = React.useMemo(() => {
        if (tossup == undefined) {
            return [];
        }

        return isRepeating ? getWordsWithRepeatedGuides(tossup, gameFormat) : tossup.getWords(gameFormat);
    }, [tossup, gameFormat, isRepeating]);
    const wordTexts: string[] = React.useMemo(
        () =>
            words
                .filter((word) => word.canBuzzOn)
                .map((word) =>
                    word.canBuzzOn && word.isLastWord ? "End" : word.word.map((segment) => segment.text).join("").trim()
                ),
        [words]
    );

    const [sheet, setSheet] = React.useState(false);
    const [sizeChange, setSizeChange] = React.useState(PhoneView.loadSizeChange);
    const [reading, setReading] = React.useState(PhoneView.loadReadingOptions);
    const [isNew, setIsNew] = React.useState(() => !PhoneView.hasUsedPhoneView());
    const [steps, setSteps] = React.useState<IStep[]>([]);
    const [undone, setUndone] = React.useState<string | undefined>(undefined);

    // The buzz menu: open while the buzz point is being placed, as the player pad is, so the read-along moves the word
    // the same way. First who, then right or wrong.
    const isOpen: boolean = uiState.buzzPointPlacement != undefined && uiState.selectedWordIndex >= 0 && !onBonus;
    const mark: number = isOpen ? uiState.selectedWordIndex : -1;
    const [player, setPlayer] = React.useState<IWho | undefined>(undefined);
    const [editing, setEditing] = React.useState<{ who: IWho; ruled: "right" | "wrong" } | undefined>(undefined);
    const [team, setTeam] = React.useState<string | undefined>(undefined);
    const [heard, setHeard] = React.useState(-1);

    // Who the host's buzzer says buzzed in, until they're dealt with. The host takes a moment to hear about a ruling,
    // and its answer to the last buzz isn't another one.
    const buzzedIn: IWho | undefined = uiState.buzzedInPlayer;
    const buzzedInKey: string = buzzedIn == undefined ? "" : JSON.stringify([buzzedIn.teamName, buzzedIn.name]);
    const [dealtWith, setDealtWith] = React.useState("");
    React.useEffect(() => {
        if (dealtWith !== "" && buzzedInKey !== dealtWith) {
            setDealtWith("");
        }
    }, [buzzedInKey, dealtWith]);
    const isLive: boolean = cycle != undefined && tossup != undefined && cycle.correctBuzz == undefined && !onBonus;
    const waiting: IWho | undefined =
        buzzedIn != undefined && isLive && buzzedInKey !== dealtWith ? resolve(appState, buzzedIn) : undefined;
    const waitingKey: string = waiting == undefined ? "" : buzzedInKey;
    const nextInQueue: React.MutableRefObject<{ wordIndex: number; at: number } | undefined> = React.useRef(undefined);

    const closeMenu = (): void => TossupQuestionController.cancelBuzzPointPlacement(appState);
    const openMenu = (wordIndex: number, who: IWho | undefined): void => {
        setPlayer(who);
        setEditing(undefined);
        setTeam(undefined);
        setUndone(undefined);
        TossupQuestionController.placeBuzzPointAt(appState, wordIndex, /* anchorToWord */ true);
    };

    // The menu can close from outside: the reader read on, or another key ended it
    React.useEffect(() => {
        if (!isOpen) {
            setPlayer(undefined);
            setEditing(undefined);
            setTeam(undefined);
        }
    }, [isOpen]);

    // Someone buzzed in: feel it, and if we know the word (the microphone heard it, or it's the next in the queue)
    // go straight to the ruling
    const lastWaiting: React.MutableRefObject<string> = React.useRef("");
    React.useEffect(() => {
        const before: string = lastWaiting.current;
        lastWaiting.current = waitingKey;
        if (waiting == undefined || waitingKey === before) {
            // Their buzz went away, on another screen or by their own hand: so does the question about it
            if (waiting == undefined && before !== "" && player != undefined && editing == undefined && isOpen) {
                const [teamName, name] = JSON.parse(before);
                if (isSame(resolve(appState, { name, teamName }), player)) {
                    closeMenu();
                }
            }

            return;
        }

        navigator.vibrate?.(60);
        if (isOpen) {
            // The reader was already on the word when the buzz came through
            if (player == undefined) {
                setPlayer(waiting);
            }

            return;
        }

        const next = nextInQueue.current;
        nextInQueue.current = undefined;
        if (next != undefined && Date.now() - next.at < nextInQueueInMs) {
            openMenu(next.wordIndex, waiting);
        } else if (uiState.trackReaderWithMicrophone && uiState.readerFollowerLivePosition >= 0) {
            TossupQuestionController.handleBuzzShortcut(appState);
            setPlayer(waiting);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [waitingKey]);

    // The buzz menu of the desktop page has nowhere to open here; the keys that open it open this one
    const isBuzzMenuOpen: boolean = uiState.buzzMenuState.visible;
    React.useEffect(() => {
        if (isBuzzMenuOpen) {
            const wordIndex: number = uiState.selectedWordIndex;
            uiState.hideBuzzMenu();
            TossupQuestionController.placeBuzzPointAt(appState, wordIndex, /* anchorToWord */ true);
        }
    }, [appState, uiState, isBuzzMenuOpen]);

    // A new question starts clean
    const [answerOpen, setAnswerOpen] = React.useState(false);
    const questionKey = `${cycleIndex}/${tossupIndex}/${onBonus ? `b${bonusIndex}` : "t"}`;
    React.useEffect(() => {
        setAnswerOpen(false);
        setHeard(-1);
        nextInQueue.current = undefined;
    }, [questionKey]);

    // Undo goes with the game: when its history starts over, what the steps describe is gone
    const resets: number = history?.resets ?? 0;
    React.useEffect(() => {
        setSteps([]);
        setUndone(undefined);
    }, [resets]);

    // The host page puts its own panels away under this
    React.useLayoutEffect(() => {
        document.body.classList.add("modaq-phone");
        return () => document.body.classList.remove("modaq-phone");
    }, []);

    // ---- Taps -------------------------------------------------------------------------------------------------------
    const phase: string = !isOpen ? "read" : player == undefined ? "pick" : "rule";
    const armedAt: React.MutableRefObject<number> = React.useRef(0);
    const screenKey = `${questionKey}/${phase}/${team ?? ""}/${player?.name ?? ""}/${sheet}`;
    React.useLayoutEffect(() => {
        armedAt.current = Date.now() + settleInMs;
    }, [screenKey]);
    const sure = <T extends unknown[]>(action: (...args: T) => void) => (...args: T): void => {
        if (Date.now() >= armedAt.current) {
            action(...args);
        }
    };

    const addStep = (step: Omit<IStep, "cycleIndex" | "onBonus" | "depth" | "at">): void => {
        setUndone(undefined);
        setSteps((current) => [
            ...current.slice(-99),
            { ...step, cycleIndex, onBonus, depth: history?.depth ?? 0, at: Date.now() },
        ]);
    };

    const ruledAt = (wordIndex: number): ITossupAnswerEvent | undefined =>
        cycle?.orderedBuzzes.find((buzz) => buzz.tossupIndex === tossupIndex && buzz.marker.position === wordIndex);

    const tapWord = (wordIndex: number): void => {
        if (isOpen) {
            TossupQuestionController.placeBuzzPointAt(appState, wordIndex, /* anchorToWord */ true);
            return;
        }

        const buzz: ITossupAnswerEvent | undefined = waiting == undefined ? ruledAt(wordIndex) : undefined;
        if (buzz != undefined) {
            const who: IWho = { name: buzz.marker.player.name, teamName: buzz.marker.player.teamName };
            openMenu(wordIndex, who);
            setEditing({ who, ruled: cycle?.correctBuzz === buzz ? "right" : "wrong" });
            return;
        }

        openMenu(wordIndex, waiting);
    };

    // A question that this screen just ended moves on by itself, after a moment to see the score and correct a tap. Any
    // touch in that moment stays on it.
    const [leaving, setLeaving] = React.useState<{ questionKey: string; afterInMs: number } | undefined>(undefined);
    const leaveIfOver = (isMissed: boolean): void =>
        // Longer after a miss, with the answer still to give
        setLeaving({ questionKey, afterInMs: isMissed ? 3000 : 1500 });

    const rule = (isCorrect: boolean, who: IWho | undefined = player): void => {
        if (who == undefined || cycle == undefined) {
            return;
        }

        if (editing != undefined && isSame(editing.who, who) && (editing.ruled === "right") === isCorrect) {
            const buzz: ITossupAnswerEvent | undefined = ruledAt(mark);
            if (isSame(buzz?.marker.player, who)) {
                // Already so
                closeMenu();
                return;
            }
        }

        const recorded: Player | undefined = TossupQuestionController.recordRuling(
            appState,
            who,
            mark,
            isCorrect,
            editing?.who
        );
        if (recorded == undefined) {
            closeMenu();
            return;
        }

        const points: number = TossupQuestionController.getPlayerBuzzState(appState, recorded).buzzPoints;
        const hadHostBuzz: boolean = waiting != undefined && isSame(waiting, who);
        addStep({
            kind: "rule",
            label: `${who.name} ${isCorrect ? "correct" : "wrong"}, ${signed(points)}`,
            wordIndex: mark,
            player: who,
            hadHostBuzz,
        });
        if (hadHostBuzz) {
            setDealtWith(buzzedInKey);
        }

        if (isNew) {
            setIsNew(false);
            PhoneView.markPhoneViewUsed();
        }

        setAnswerOpen(false);
        closeMenu();
        leaveIfOver(!isCorrect);
        if (isCorrect) {
            if (CycleChooserController.hasBonusStep(appState, cycleIndex)) {
                uiState.setShowingBonus(true);
            }
        } else {
            setHeard(mark);
            if (waiting != undefined && !hadHostBuzz && waiting.teamName !== who.teamName) {
                // Someone else is already at the front of the queue, as after an undo
                openMenu(mark, waiting);
            } else {
                nextInQueue.current = { wordIndex: mark, at: Date.now() };
            }
        }
    };

    const isHostBuzz: boolean = waiting != undefined && isSame(waiting, player);
    const clearHostBuzz = (wordIndex: number | undefined): void => {
        if (waiting == undefined) {
            return;
        }

        const who: IWho = waiting;
        const release = uiState.hostBuzzer?.onClear ?? uiState.hostBuzzer?.onWithdraw;
        addStep({ kind: "clear", label: `${who.name}’s buzz cleared`, wordIndex, player: who, hadHostBuzz: true });
        setDealtWith(buzzedInKey);
        closeMenu();
        if (wordIndex != undefined) {
            setHeard(wordIndex);
        }

        release?.();
    };
    const clear = (): void => {
        if (editing != undefined) {
            TossupQuestionController.removeRuling(appState, editing.who);
            addStep({
                kind: "remove",
                label: `${editing.who.name}’s ruling removed`,
                wordIndex: mark,
                player: editing.who,
            });
            closeMenu();
        } else if (isHostBuzz) {
            clearHostBuzz(mark);
        } else {
            closeMenu();
        }
    };

    const markPart = (index: number, teamName: string, points: number): void => {
        const wasMarked: boolean = isPartMarked(cycle?.bonusAnswer?.parts[index]);
        cycle?.setBonusPartAnswer(index, teamName, points);
        const receiving: string | undefined = cycle?.bonusAnswer?.receivingTeamName;
        addStep({
            kind: "part",
            label: `Part ${index + 1} ${
                teamName === ""
                    ? "cleared"
                    : points === 0
                    ? "missed"
                    : teamName === receiving
                    ? "correct"
                    : `to ${teamName}`
            }`,
        });
        if (!wasMarked) {
            scrollAfter.current = index;
        }

        leaveIfOver(points === 0);
    };

    // What's left behind when the reader moves on, so a stray tap on Next shows
    const describeQuestion = (): string => {
        if (cycle == undefined) {
            return "Moved";
        }

        if (onBonus) {
            const points: number = (cycle.bonusAnswer?.parts ?? []).reduce((sum, part) => sum + part.points, 0);
            return `Bonus ${bonusIndex + 1}: ${points} points`;
        }

        const correct: ITossupAnswerEvent | undefined = cycle.correctBuzz;
        return `Tossup ${tossupIndex + 1}: ${
            correct != undefined
                ? `${correct.marker.player.name} ${signed(game.getBuzzScore(cycle, correct))}`
                : "no score"
        }`;
    };
    const move = (action: () => void): void => {
        addStep({ kind: "move", label: describeQuestion() });
        // A buzz nobody ruled on belongs to the question it was made on
        setDealtWith(buzzedInKey);
        closeMenu();
        action();
    };

    const undo = (): void => {
        const step: IStep | undefined = steps[steps.length - 1];
        const depth: number = history?.depth ?? 0;
        if (step == undefined || depth > step.depth) {
            // Something done from the game menu
            history?.undo();
            setUndone("Undid the last change");
            return;
        }

        setSteps(steps.slice(0, -1));
        if (step.kind !== "move" && step.kind !== "clear") {
            history?.undo();
        }

        if (uiState.cycleIndex !== step.cycleIndex) {
            uiState.setCycleIndex(step.cycleIndex);
        }

        uiState.setShowingBonus(step.onBonus);
        if (step.hadHostBuzz) {
            setDealtWith("");
            uiState.hostBuzzer?.onRestore?.(step.at);
        }

        // Back to the ruling, on the same word, to rule again
        if (step.wordIndex != undefined && step.player != undefined && step.kind !== "remove") {
            openMenu(step.wordIndex, step.player);
        }

        setUndone(`Undid: ${step.label}`);
    };

    // ---- Fitting the question ---------------------------------------------------------------------------------------
    const scrollRef: React.MutableRefObject<HTMLDivElement | null> = React.useRef(null);
    const textRef: React.MutableRefObject<HTMLDivElement | null> = React.useRef(null);
    const menuRef: React.MutableRefObject<HTMLDivElement | null> = React.useRef(null);
    const answerRef: React.MutableRefObject<HTMLDivElement | null> = React.useRef(null);
    const barRef: React.MutableRefObject<HTMLDivElement | null> = React.useRef(null);
    const foldRef: React.MutableRefObject<HTMLDivElement | null> = React.useRef(null);
    const windowKey: string = useWindowKey();
    const [folds, setFolds] = React.useState(false);
    const [overflows, setOverflows] = React.useState(false);
    const isScrolled: boolean = reading.layout === "scroll" && !onBonus;
    const isPaged: boolean = reading.layout === "pages";
    const guideKey: string = getGuideKey(uiState);

    // As large as fits, once per question: the text never changes size or moves while it's being read. A bonus too long
    // for that is read at a comfortable size and scrolls, each part folding once it's ruled on.
    React.useLayoutEffect(() => {
        const scroller: HTMLDivElement | null = scrollRef.current;
        const text: HTMLDivElement | null = textRef.current;
        if (scroller == null || text == null) {
            return;
        }

        // The page covers what isn't on it, which isn't part of the question's height
        scroller.classList.add("measuring");
        // The spacing the reader chose comes on top, so that more of it doesn't mean smaller letters
        text.style.lineHeight = String(PhoneView.usualLineSpacing / 100);
        let size: number = largestText;
        const fits = (): boolean => {
            text.style.fontSize = `${size}px`;
            return scroller.scrollHeight <= scroller.clientHeight;
        };
        while (!fits() && size > smallestText && !isScrolled && !(isPaged && !onBonus)) {
            size -= 0.5;
        }

        const isLongBonus: boolean = onBonus && scroller.scrollHeight > scroller.clientHeight;
        text.style.fontSize = `${(isLongBonus ? longBonusText : size) + sizeChange}px`;
        text.style.lineHeight = String(reading.lineSpacing / 100);
        // On a page, what's been read stays where it was
        setFolds(onBonus && !isPaged && scroller.scrollHeight > scroller.clientHeight + 1);
        setOverflows(scroller.scrollHeight > scroller.clientHeight + 4);
        scroller.classList.remove("measuring");
        scroller.scrollTop = 0;
        if (!onBonus || isPaged || isLongBonus) {
            return;
        }

        // Measured as the last question left it, with its parts folded or not: once more, as this one is
        const check: number = window.requestAnimationFrame(() => {
            if (scroller.scrollHeight > scroller.clientHeight + 1) {
                text.style.fontSize = `${longBonusText + sizeChange}px`;
                setFolds(true);
                setOverflows(true);
            }
        });
        return () => window.cancelAnimationFrame(check);
        // Only these: not every render, or the question would resize as its marks and prompts come and go
    }, [
        questionKey,
        sizeChange,
        reading.lineSpacing,
        reading.answerSize,
        guideKey,
        isScrolled,
        isPaged,
        windowKey,
        uiState.fontFamily,
    ]);

    const pages: IPages = usePages({
        scrollRef,
        textRef,
        isOn: isPaged,
        // A repeated bonus part would be a second set of buttons
        repeats: reading.repeatLine && !onBonus,
        questionKey,
        isHeld: isOpen,
        // The bar grows to say who buzzed: the text stays put while the word is found
        isFrozen: waiting != undefined,
    });
    const isLastPage: boolean = pages.page >= pages.count - 1;
    React.useLayoutEffect(() => {
        armedAt.current = Date.now() + settleInMs;
    }, [pages.page]);

    // The reader's voice turns the page, on the first word of the next
    const livePosition: number = uiState.trackReaderWithMicrophone ? uiState.readerFollowerLivePosition : -1;
    React.useEffect(() => {
        if (pages.count < 2 || isOpen || onBonus || livePosition < 0 || waiting != undefined) {
            return;
        }

        const next: HTMLElement | null | undefined = textRef.current?.querySelector<HTMLElement>(
            `[data-mark="${livePosition + 1}"]`
        );
        const after: HTMLElement[] = Array.from(textRef.current?.querySelectorAll<HTMLElement>("[data-mark]") ?? []);
        // Only on, never back: the reader may have turned ahead
        const lastShown: number = after.reduce((most, word, index) => (pages.isShown(word) ? index : most), -1);
        if (next != undefined && livePosition + 1 > lastShown) {
            pages.show(next);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [livePosition]);

    const canScroll: boolean = isScrolled && overflows && isLive && !isOpen && waiting == undefined;
    const autoScroll = useAutoScroll({
        scrollRef,
        isOn: isScrolled,
        isBlocked: !canScroll || sheet || answerOpen,
        questionKey,
        pace: reading.pace,
        livePosition,
        heard,
    });

    // Whether the answer is cut short, for its More button
    const [isLongAnswer, setIsLongAnswer] = React.useState(false);
    const answer: string = tossup?.answer ?? "";
    React.useLayoutEffect(() => {
        const fold: HTMLDivElement | null = foldRef.current;
        setIsLongAnswer(fold != null && fold.scrollHeight > fold.clientHeight + 2);
    }, [answer, onBonus, windowKey, uiState.fontFamily, reading.answerSize, guideKey]);

    // All of it while a buzz is being ruled on, and folded again after
    React.useLayoutEffect(() => {
        setAnswerOpen(isOpen && isLongAnswer);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen]);

    // After a part of a long bonus is ruled on, the next one comes up, with that one folded above it
    const scrollAfter: React.MutableRefObject<number | undefined> = React.useRef(undefined);
    React.useEffect(() => {
        const index: number | undefined = scrollAfter.current;
        scrollAfter.current = undefined;
        if (index != undefined && pages.count > 1) {
            // On to the page with the next part, if it isn't this one
            const next: HTMLElement | null | undefined = textRef.current?.querySelector<HTMLElement>(
                `[data-part="${index + 1}"]`
            );
            if (next != undefined) {
                pages.show(next);
            }

            return;
        }

        if (index == undefined || !folds) {
            return;
        }

        const row: HTMLElement | null | undefined = textRef.current?.querySelector<HTMLElement>(`[data-part="${index}"]`);
        if (row != undefined) {
            scrollRef.current?.scrollTo({ top: Math.max(0, row.offsetTop - 10), behavior: "smooth" });
        }
    });

    // ---- Placing the menu -------------------------------------------------------------------------------------------
    // How far the menu has been cut down to fit: 1 has tighter rows, and 2 asks for the team first
    const [squeeze, setSqueeze] = React.useState(0);
    const [withBench, setWithBench] = React.useState(false);
    const [placement, setPlacement] = React.useState<IMenuPlacement | undefined>(undefined);
    const [answerHeight, setAnswerHeight] = React.useState(300);
    const menuKey = `${screenKey}/${mark}/${answerOpen}/${withBench}/${windowKey}`;
    const measuredKey: React.MutableRefObject<string> = React.useRef("");
    const steppedTo: React.MutableRefObject<number> = React.useRef(-1);
    React.useLayoutEffect(() => {
        const scroller: HTMLDivElement | null = scrollRef.current;
        const menu: HTMLDivElement | null = menuRef.current;
        const word: HTMLElement | null | undefined = scroller?.querySelector<HTMLElement>(`[data-mark="${mark}"]`);
        if (!isOpen || scroller == null || menu == null || word == undefined) {
            measuredKey.current = "";
            if (scroller != null) {
                scroller.style.paddingBottom = "";
            }

            if (placement != undefined) {
                setPlacement(undefined);
            }

            if (squeeze > 0) {
                setSqueeze(0);
            }

            if (withBench) {
                setWithBench(false);
            }

            return;
        }

        const isFresh: boolean = measuredKey.current !== menuKey;
        measuredKey.current = menuKey;
        if (isFresh && squeeze > 0) {
            // Start from the whole menu again
            setSqueeze(0);
            return;
        }

        // A word the reader can't see (the microphone found it, or it was undone) comes into view
        if (pages.count > 1 && isFresh && !pages.isShown(word)) {
            measuredKey.current = "";
            pages.show(word);
            return;
        }

        if (word.offsetTop < scroller.scrollTop || word.offsetTop + word.offsetHeight > scroller.scrollTop + scroller.clientHeight) {
            scroller.scrollTop = word.offsetTop - scroller.clientHeight / 2;
        }

        // The whole answer line, when it's open, takes the bar's place first, and then the bottom of the text: up to the
        // word, and with room left for the menu. A longer one scrolls.
        menu.style.maxHeight = "";
        const whole: HTMLElement | null | undefined = answerRef.current?.querySelector<HTMLElement>(".mq-ph-full");
        let covered = 0;
        if (answerOpen && whole != undefined) {
            const strip: number = answerRef.current?.offsetHeight ?? 0;
            const below: number = barRef.current?.offsetHeight ?? 0;
            const text: number = Math.min(
                scroller.scrollTop + scroller.clientHeight - word.offsetTop - word.offsetHeight - 8,
                scroller.clientHeight - menu.offsetHeight - 60
            );
            whole.style.bottom = `-${below}px`;
            whole.style.minHeight = `${strip + below}px`;
            whole.style.maxHeight = `${strip + below + Math.max(0, text)}px`;
            covered = Math.max(0, whole.offsetHeight - strip - below);
        }

        // Over the word it can cover the score bar too, but under it the answer line stays in sight
        const place = (): IMenuPlacement =>
            placeMenu({
                viewTop: scroller.scrollTop - scroller.offsetTop,
                viewBottom: scroller.scrollTop + scroller.clientHeight - covered,
                wordTop: word.offsetTop,
                wordBottom: word.offsetTop + word.offsetHeight,
                menuHeight: menu.offsetHeight,
            });
        let next: IMenuPlacement = place();
        // Where not even the teams would fit, the question has to scroll anyway (below), so it's still both teams' players
        const room: number = Math.max(word.offsetTop - scroller.scrollTop + scroller.offsetTop, scroller.scrollTop + scroller.clientHeight - covered - word.offsetTop - word.offsetHeight);
        if (!next.fits && (squeeze === 0 || (squeeze === 1 && room > 130))) {
            setSqueeze(squeeze + 1);
            return;
        }

        if (!next.fits) {
            // A phone on its side has no room either way: only then does the question scroll, to make some
            scroller.style.paddingBottom = `${scroller.clientHeight}px`;
            scroller.scrollTop = word.offsetTop - 6;
            next = place();
            if (!next.fits && squeeze < 2) {
                setSqueeze(2);
                return;
            }
        }

        // On the screen, not in the text
        next = { ...next, top: next.top - scroller.scrollTop + scroller.offsetTop };
        // Moving a word at a time, the buttons stay under the finger unless they'd be on the word
        const wordTop: number = word.offsetTop - scroller.scrollTop + scroller.offsetTop;
        if (
            steppedTo.current === mark &&
            next.fits &&
            placement?.fits === true &&
            isClearOfWord(placement.top, menu.offsetHeight, wordTop, wordTop + word.offsetHeight)
        ) {
            next = placement;
        }

        menu.style.maxHeight = next.maxHeight == undefined ? "" : `${next.maxHeight}px`;
        if (placement?.top !== next.top || placement.maxHeight !== next.maxHeight) {
            setPlacement(next);
        }
    });

    // When it does move, the next tap was meant for what was there before
    const menuTop: number | undefined = placement?.top;
    React.useLayoutEffect(() => {
        if (steppedTo.current >= 0 && menuTop != undefined) {
            armedAt.current = Date.now() + 2 * settleInMs;
        }
    }, [menuTop]);

    const toggleAnswer = (): void => {
        const scroller: HTMLDivElement | null = scrollRef.current;
        const strip: number = answerRef.current?.offsetHeight ?? 0;
        const menu: number | undefined = menuRef.current?.offsetHeight;
        const room: number = scroller?.clientHeight ?? 300;
        // Room for the menu beside it, if it's open
        setAnswerHeight(strip + (menu == undefined ? Math.round(room * 0.7) : Math.max(40, room - menu - 60)));
        setAnswerOpen(!answerOpen);
    };

    // ---- Finding the word under a finger ----------------------------------------------------------------------------
    const [aim, setAim] = React.useState(-1);
    const press: React.MutableRefObject<
        { index: number; x: number; y: number; isHeld: boolean } | undefined
    > = React.useRef(undefined);
    const hold: React.MutableRefObject<number | undefined> = React.useRef(undefined);
    const pressedAt: React.MutableRefObject<number> = React.useRef(0);
    const wordNear = (x: number, y: number): number => {
        const scroller: HTMLDivElement | null = scrollRef.current;
        if (scroller == null) {
            return -1;
        }

        const view: DOMRect = scroller.getBoundingClientRect();
        if (x < view.left || x > view.right || y < view.top || y > view.bottom) {
            return -1;
        }

        // A pronunciation guide means the word it's for
        const guide: Element | null | undefined = document.elementFromPoint(x, y)?.closest("[data-guide]");
        if (guide != undefined && scroller.contains(guide)) {
            // Above several words, the one it's over
            const under: HTMLElement[] = Array.from(
                guide.parentElement?.querySelectorAll<HTMLElement>(".mq-ph-guided-words [data-mark]") ?? []
            );
            const over: number = nearestBox(
                under.map((element) => element.getBoundingClientRect()),
                x,
                y
            );
            return Number(over < 0 ? guide.getAttribute("data-guide") : under[over].getAttribute("data-mark"));
        }

        const elements: HTMLElement[] = Array.from(scroller.querySelectorAll<HTMLElement>("[data-mark]")).filter(
            (element) => pages.isShown(element)
        );
        const boxes: IBox[] = elements.map((element) => element.getBoundingClientRect());
        const nearest: number = nearestBox(boxes, x, y);
        return nearest < 0 ? -1 : Number(elements[nearest].getAttribute("data-mark"));
    };
    const endPress = (): void => {
        window.clearTimeout(hold.current);
        press.current = undefined;
        setAim(-1);
    };
    React.useEffect(() => () => window.clearTimeout(hold.current), []);
    // Once a word is held, sliding to another isn't scrolling: the browser would take the finger over and cancel it.
    // React listens passively, so it can't say so.
    React.useEffect(() => {
        const scroller: HTMLDivElement | null = scrollRef.current;
        const onTouchMove = (event: TouchEvent): void => {
            if (press.current?.isHeld === true && event.cancelable) {
                event.preventDefault();
            }
        };
        scroller?.addEventListener("touchmove", onTouchMove, { passive: false });
        return () => scroller?.removeEventListener("touchmove", onTouchMove);
    }, []);
    const onPointerDown = (event: React.PointerEvent): void => {
        if (sheet || event.button > 0) {
            return;
        }

        if (onBonus) {
            // Only a swipe, and not one that starts on a button
            if (pages.count > 1 && (event.target as Element).closest("button") == null) {
                press.current = { index: -1, x: event.clientX, y: event.clientY, isHeld: false };
            }

            return;
        }

        // Hold still while it's being tapped
        autoScroll.stop();
        const index: number = wordNear(event.clientX, event.clientY);
        if (index < 0) {
            return;
        }

        press.current = { index, x: event.clientX, y: event.clientY, isHeld: false };
        window.clearTimeout(hold.current);
        hold.current = window.setTimeout(() => {
            if (press.current != undefined) {
                press.current.isHeld = true;
                setAim(press.current.index);
            }
        }, holdInMs);
    };
    const onPointerMove = (event: React.PointerEvent): void => {
        if (press.current == undefined) {
            return;
        }

        // Until it has been held, a finger that moves on a page is a swipe
        const isMoving: boolean =
            Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > swipeInPixels / 4;
        if (pages.count > 1 && !press.current.isHeld && (isMoving || isOpen)) {
            window.clearTimeout(hold.current);
            return;
        }

        const index: number = wordNear(event.clientX, event.clientY);
        if (index !== press.current.index) {
            press.current.index = index;
            setAim(index);
        }
    };
    const onPointerUp = (event: React.PointerEvent): void => {
        const from = press.current;
        if (from == undefined) {
            return;
        }

        const index: number = from.index;
        endPress();
        pressedAt.current = Date.now();
        const across: number = event.clientX - from.x;
        const down: number = event.clientY - from.y;
        if (pages.count > 1 && !from.isHeld && Math.hypot(across, down) > swipeInPixels / 4) {
            // Left or up for the next page, as if pushing this one away. Never a buzz.
            const by: number = Math.abs(across) >= Math.abs(down) ? across : down;
            if (reading.swipe && !isOpen && Math.abs(by) >= swipeInPixels) {
                pages.turn(by < 0 ? 1 : -1);
            }

            return;
        }

        if (index >= 0) {
            steppedTo.current = -1;
            tapWord(index);
        }
    };
    // Without a pointer (a screen reader's double tap)
    const onTextClick = (event: React.MouseEvent): void => {
        const word: Element | null = (event.target as Element).closest("[data-mark]");
        if (word != null && Date.now() - pressedAt.current > 400) {
            tapWord(Number(word.getAttribute("data-mark")));
        }
    };

    // ---- What's on screen -------------------------------------------------------------------------------------------
    const scores: number[] = game.finalScore ?? [];
    const theme = `mq-ph${uiState.useDarkMode ? " dark" : ""}`;
    const style = { "--question-font": uiState.fontFamily, "--answer-change": `${reading.answerSize}px` } as React.CSSProperties;
    const teamNames: string[] = game.teamNames;
    let headTeams: { name: string; score: number }[] = teamNames.map((name, index) => ({ name, score: scores[index] ?? 0 }));
    if (host?.hideScore) {
        headTeams = [];
    } else if (headTeams.length > 2) {
        // No room for them all: whoever is ahead
        const best: number = Math.max(...headTeams.map((entry) => entry.score));
        const leaders = headTeams.filter((entry) => entry.score === best);
        headTeams = leaders.length === 1 ? leaders : [];
    }

    const correctIndex: number =
        cycle?.correctBuzz != undefined && cycle.correctBuzz.tossupIndex === tossupIndex
            ? cycle.correctBuzz.marker.position
            : -1;
    const wrongIndexes: number[] = (cycle?.wrongBuzzes ?? [])
        .filter((buzz) => buzz.tossupIndex === tossupIndex)
        .map((buzz) => buzz.marker.position);
    const followIndex: number =
        !isOpen && uiState.trackReaderWithMicrophone && uiState.showReaderPositionWhileReading
            ? uiState.selectedWordIndex
            : -1;

    const goneTeams: number = new Set(
        (cycle?.wrongBuzzes ?? [])
            .filter((buzz) => buzz.tossupIndex === tossupIndex)
            .map((buzz) => buzz.marker.player.teamName)
    ).size;
    const parts = cycle?.bonusAnswer?.parts ?? [];
    const isBonusOver: boolean = onBonus && (bonus == undefined || parts.every((part) => isPartMarked(part)));
    const isDead: boolean = goneTeams > 0 && goneTeams >= teamNames.length;
    const nextIsBonus: boolean = CycleChooserController.nextStepIsBonus(appState);
    const isLast: boolean = CycleChooserController.isOnLastStep(appState);
    const hostSave = uiState.hostSettings.hostSavesGames;
    const nextLabel: string = isLast ? hostSave?.label ?? "Export" : nextIsBonus ? "Bonus" : "Next tossup";

    let status: string;
    if (isOpen) {
        status = player == undefined ? "Pick the player" : `${player.name}${editing != undefined ? "’s ruling" : " buzzed in"}`;
    } else if (waiting != undefined) {
        status = `${waiting.name} buzzed in`;
    } else if (onBonus) {
        const points: number = parts.reduce((sum, part) => sum + (part.teamName === cycle?.bonusAnswer?.receivingTeamName ? part.points : 0), 0);
        // Not the team's name and a number: that reads as its score
        const most: number = (bonus?.parts ?? []).reduce((sum, part) => sum + part.value, 0);
        status = most > 0 ? `Bonus: ${points} of ${most}` : `Bonus: ${points}`;
    } else if (cycle?.correctBuzz != undefined) {
        status = `${cycle.correctBuzz.marker.player.name} ${signed(game.getBuzzScore(cycle, cycle.correctBuzz))}`;
    } else if (isDead) {
        status = teamNames.length === 2 ? "Both teams missed" : "Everyone missed";
    } else if (goneTeams > 0 && teamNames.length === 2) {
        const done: string | undefined = cycle?.wrongBuzzes?.find((buzz) => buzz.tossupIndex === tossupIndex)?.marker.player.teamName;
        status = `${teamNames.find((name) => name !== done) ?? ""} can still buzz`;
    } else {
        status = "Ready to buzz";
    }

    const last: string | undefined = isOpen
        ? undefined
        : waiting != undefined
        ? "Tap the word."
        : undone ??
          // The ruling is already what the line above says
          (steps[steps.length - 1]?.label.replace(" correct, ", " ") === status ? undefined : steps[steps.length - 1]?.label) ??
          (isNew ? "Tap a word when someone buzzes. Tap the score for the rest." : undefined);
    // Turning the page is what comes next while there's more of the question to read
    const isTurning: boolean = pages.count > 1 && !isLastPage && (onBonus ? !isBonusOver : isLive && !isDead);
    // Going back to correct an earlier question doesn't lead on to the one after it
    const isFurthest = !game.playableCycles
        .slice(cycleIndex + 1)
        .some((later) => later.orderedBuzzes.length > 0);
    const isOver: boolean = onBonus ? bonus != undefined && isBonusOver : isDead || cycle?.correctBuzz != undefined;
    const isLeaving: boolean =
        leaving?.questionKey === questionKey && isOver && isFurthest && !isLast && !isOpen && !sheet && waiting == undefined;
    const leave: React.MutableRefObject<() => void> = React.useRef(() => undefined);
    leave.current = () => {
        setLeaving(undefined);
        move(() => CycleChooserController.next(appState));
    };
    React.useEffect(() => {
        if (!isLeaving || leaving == undefined) {
            return;
        }

        const timer: number = window.setTimeout(() => leave.current(), leaving.afterInMs);
        return () => window.clearTimeout(timer);
    }, [isLeaving, leaving]);
    const canUndo: boolean = steps.length > 0 || (history?.depth ?? 0) > 0;

    const head: JSX.Element = (
        <button className="mq-ph-head" aria-label="Score and game menu" onClick={() => setSheet(true)}>
            <span className={`mq-ph-head-q${headTeams.length === 0 ? " alone" : ""}`}>
                {onBonus ? `B${bonusIndex + 1}` : `T${tossup != undefined ? tossupIndex + 1 : cycleIndex + 1}`}
            </span>
            {headTeams.map((entry) => (
                <span key={entry.name} className="mq-ph-head-team">
                    <span>{entry.name}</span>
                    <b>{String(entry.score).replace("-", "−")}</b>
                </span>
            ))}
            <ReaderFollowerIndicator uiState={uiState} />
            {host?.attention != undefined && <span className="mq-ph-dot" role="img" aria-label={host.attention} />}
            <svg className="mq-ph-chev" width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                <path d="M2 5l5 5 5-5" fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>
        </button>
    );

    let guideFor = 0;
    const renderWord = (word: ITossupWord): JSX.Element => {
        if (!word.canBuzzOn) {
            const isGuide: boolean = word.word[0]?.pronunciation === true;
            return (
                <span className="mq-ph-aside" data-guide={isGuide ? guideFor : undefined}>
                    <FormattedText segments={word.word} />
                </span>
            );
        }

        const index: number = word.wordIndex;
        guideFor = index;
        const classes: string[] = ["mq-ph-w"];
        if (index === mark) {
            classes.push("on");
        } else if (index === correctIndex) {
            classes.push("right");
        } else if (wrongIndexes.includes(index)) {
            classes.push("wrong");
        }

        if (index === aim || index === followIndex) {
            classes.push("here");
        }

        if (isLive && index !== mark && (isOpen ? index > mark : index <= heard)) {
            classes.push("heard");
        }

        return (
            <span className={classes.join(" ")} data-mark={index}>
                {word.isLastWord ? <span className="mq-ph-end">■ End</span> : <FormattedText segments={word.word} />}
            </span>
        );
    };
    const isAbove: boolean = uiState.pronunciationGuidesAbove;
    const units: ReadingUnit[] | undefined = React.useMemo(
        () =>
            isAbove
                ? buildReadingLayout(
                      words,
                      gameFormat.powers.map((power) => power.marker)
                  ).units
                : undefined,
        [words, gameFormat, isAbove]
    );
    const text: JSX.Element[] = (
        units == undefined
            ? words.map((word) => renderWord(word))
            : [
                  ...units.flatMap((unit) => {
                      if (unit.kind !== "guided") {
                          return (unit.kind === "word" ? [unit.word] : unit.words).map((word) => renderWord(word));
                      }

                      const lastWord: ITossupWord = unit.words[unit.words.length - 1];
                      return [
                          <GuidedWords
                              key="guided"
                              unit={unit}
                              renderWord={renderWord}
                              guideFor={lastWord.canBuzzOn ? lastWord.wordIndex : undefined}
                          />,
                      ];
                  }),
                  ...words.filter((word) => word.canBuzzOn && word.isLastWord).map((word) => renderWord(word)),
              ]
    ).map((element, index) => <React.Fragment key={index}>{element} </React.Fragment>);

    let question: JSX.Element;
    if (onBonus) {
        question =
            bonus != undefined && cycle != undefined ? (
                <PhoneBonus appState={appState} bonus={bonus} cycle={cycle} folds={folds} onMark={markPart} />
            ) : (
                <div>No more bonuses in the packet. Read one from elsewhere and score it there.</div>
            );
    } else if (tossup != undefined) {
        question = (
            <div className="mq-ph-words" onClick={onTextClick}>
                {text}
            </div>
        );
    } else if (tiebreakers != undefined) {
        question = (
            <div>
                <p>No more tossups in the packet.</p>
                <button className="mq-ph-btn" onClick={() => tiebreakers.subInIfNeeded()}>
                    Add a tiebreaker
                </button>
            </div>
        );
    } else {
        question = <div>No more tossups in the packet. Tap the top, then Add questions.</div>;
    }

    const queued: number = Math.max(0, (uiState.hostBuzzer?.queueCount ?? 0) - 1);
    const isOut: boolean =
        player != undefined &&
        !TossupQuestionController.getOrderedPlayers(appState).some((entry) => isSame(entry, player));
    const detail: string = [
        player != undefined && player.teamName !== player.name ? player.teamName : "",
        isOut ? "joins from tossup 1" : "",
        isHostBuzz && queued > 0 ? `${queued} more waiting` : "",
    ]
        .filter((entry) => entry !== "")
        .join(", ");

    return (
        <div
            className={theme}
            style={style}
            data-phone-view="true"
            onPointerDownCapture={() => setLeaving(undefined)}
        >
            {cycle != undefined && <TossupProtestDialog appState={appState} cycle={cycle} />}
            {cycle != undefined && bonus != undefined && (
                <BonusProtestDialog appState={appState} bonus={bonus} cycle={cycle} />
            )}
            {head}
            <div
                ref={scrollRef}
                data-page={pages.count > 1 ? `${pages.page + 1}/${pages.count}` : undefined}
                className={`mq-ph-scroll${isOpen ? " held" : ""}${pages.count > 1 ? " paged" : ""}`}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={endPress}
                onContextMenu={(event) => event.preventDefault()}
            >
                <div ref={textRef} className="mq-ph-text mq-ph-q">
                    {cycle != undefined ? question : undefined}
                </div>
                {pages.bounds != undefined && (
                    // Over the lines of the other pages that would show at the edges
                    <>
                        {pages.page > 0 && (
                            <div
                                className="mq-ph-mask"
                                style={{ top: pages.bounds.top - 2 * pageMargin, height: 2 * pageMargin }}
                            />
                        )}
                        <div className="mq-ph-mask" style={{ top: pages.bounds.bottom, height: "110%" }} />
                    </>
                )}
            </div>
            {!onBonus && cycle != undefined && (
                <>
                    <div className="mq-ph-host">
                        {aboveTossup}
                        {belowTossup}
                    </div>
                    {tossup != undefined && (
                        <div ref={answerRef} className="mq-ph-answer mq-ph-q">
                            <div className="mq-ph-fold">
                                <div ref={foldRef} className="mq-ph-clamp">
                                    <span className="mq-ph-label">ANSWER: </span>
                                    <PhoneText text={answer.trimStart()} gameFormat={gameFormat} />
                                </div>
                                {isLongAnswer && (
                                    <button
                                        className="mq-ph-link"
                                        aria-label="Show the whole answer line"
                                        onClick={toggleAnswer}
                                    >
                                        More
                                    </button>
                                )}
                            </div>
                            {answerOpen && (
                                <div className="mq-ph-full" style={isOpen ? undefined : { maxHeight: answerHeight }}>
                                    {isAbove && uiState.answerBreakdown === "off" ? (
                                        <div>
                                            <span>ANSWER: </span>
                                            <PhoneText text={answer.trimStart()} gameFormat={gameFormat} />
                                        </div>
                                    ) : (
                                        <Answer text={tossup.answer} />
                                    )}
                                    <button className="mq-ph-link" aria-label="Fold the answer line" onClick={toggleAnswer}>
                                        Less
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </>
            )}
            <div ref={barRef} className={`mq-ph-bar${waiting != undefined && !isOpen ? " buzzed" : ""}`}>
                <div className="mq-ph-status" role="status">
                    <b>{status}</b>
                    {last != undefined && <span className="mq-ph-last">{last}</span>}
                </div>
                {waiting != undefined && !isOpen ? (
                    <button className="mq-ph-link" onClick={sure(() => clearHostBuzz(undefined))}>
                        Clear
                    </button>
                ) : (
                    // The next buzz in line opens over the last ruling, which may be the one to take back
                    canUndo &&
                    (!isOpen || (isHostBuzz && editing == undefined)) && (
                        <button className="mq-ph-link" onClick={sure(undo)}>
                            Undo
                        </button>
                    )
                )}
                {pages.count > 1 && pages.page > 0 && !isOpen && (
                    <button className="mq-ph-go back" aria-label="Previous page" onClick={sure(() => pages.turn(-1))}>
                        <svg width="12" height="20" viewBox="0 0 12 20" aria-hidden="true">
                            <path d="M10 2L2 10l8 8" fill="none" stroke="currentColor" strokeWidth="3" />
                        </svg>
                    </button>
                )}
                {canScroll && (
                    <button className="mq-ph-go" aria-pressed={autoScroll.isRunning} onClick={autoScroll.toggle}>
                        {autoScroll.isRunning ? "Stop" : "Start"}
                    </button>
                )}
                <button
                    // With someone waiting for a word, there's only back from the last page
                    hidden={waiting != undefined && !isOpen && pages.count > 1 && isLastPage}
                    className={`mq-ph-next${isBonusOver || isDead || cycle?.correctBuzz != undefined && !onBonus ? " up" : ""}`}
                    disabled={isOpen}
                    onClick={sure(() => {
                        if (isTurning) {
                            pages.turn(1);
                            return;
                        }

                        if (isLast) {
                            if (hostSave != undefined) {
                                hostSave.onSave();
                            } else {
                                onNextClick(appState);
                            }

                            return;
                        }

                        move(() => CycleChooserController.next(appState));
                    })}
                >
                    {isLeaving && (
                        <i aria-hidden="true" style={{ animationDuration: `${leaving?.afterInMs ?? 0}ms` }} />
                    )}
                    <span>{isTurning ? "Next page" : nextLabel}</span>
                </button>
            </div>
            {isOpen && tossup != undefined && (
                <div
                    ref={menuRef}
                    className={`mq-ph-menu ${player == undefined ? "pick" : "rule"}`}
                    role="dialog"
                    aria-label={player == undefined ? "Who buzzed?" : "Rule on the buzz"}
                    style={{ top: placement?.top ?? 0, visibility: placement == undefined ? "hidden" : "visible" }}
                >
                    {player == undefined ? (
                        <PhonePick
                            appState={appState}
                            word={wordTexts[mark] === "End" && mark === wordTexts.length - 1 ? "" : trimWord(wordTexts[mark] ?? "")}
                            tight={squeeze > 0}
                            teamFirst={squeeze > 1}
                            withBench={withBench}
                            onBench={sure(() => setWithBench(true))}
                            team={team}
                            onTeam={sure(setTeam)}
                            onPick={sure((who: IWho) => setPlayer({ name: who.name, teamName: who.teamName }))}
                            onRule={sure((who: IWho, isCorrect: boolean) =>
                                rule(isCorrect, { name: who.name, teamName: who.teamName })
                            )}
                            onCancel={closeMenu}
                        />
                    ) : (
                        <PhoneRule
                            appState={appState}
                            tossup={tossup}
                            player={player}
                            detail={detail}
                            wordIndex={mark}
                            words={wordTexts}
                            compact={squeeze > 0}
                            ruled={editing?.ruled}
                            clearLabel={editing != undefined ? "Remove" : isHostBuzz ? "Clear" : "Cancel"}
                            onChange={sure(() => setPlayer(undefined))}
                            onClear={sure(clear)}
                            onClose={closeMenu}
                            onMove={(index) => {
                                steppedTo.current = index;
                                tapWord(index);
                            }}
                            onRule={sure((isCorrect: boolean) => rule(isCorrect))}
                        />
                    )}
                </div>
            )}
            {aim >= 0 && <AimBubble scroller={scrollRef.current} words={wordTexts} wordIndex={aim} />}
            {sheet && (
                <PhoneSheet
                    appState={appState}
                    host={host}
                    metadata={onBonus ? bonus?.metadata : tossup?.metadata}
                    sizeChange={sizeChange}
                    onSizeChange={(change) => {
                        const next: number = PhoneView.clampSizeChange(change);
                        setSizeChange(next);
                        PhoneView.saveSizeChange(next);
                    }}
                    reading={reading}
                    onReadingChange={(change) => {
                        const next: PhoneView.IReadingOptions = PhoneView.cleanReadingOptions({ ...reading, ...change });
                        setReading(next);
                        PhoneView.saveReadingOptions(next);
                    }}
                    onMove={move}
                    onClose={() => setSheet(false)}
                />
            )}
        </div>
    );
});

/** The word under the finger, above it, where the finger doesn't hide it */
function AimBubble(props: { scroller: HTMLDivElement | null; words: string[]; wordIndex: number }): JSX.Element | null {
    const { scroller, words, wordIndex } = props;
    const word: HTMLElement | null | undefined = scroller?.querySelector<HTMLElement>(`[data-mark="${wordIndex}"]`);
    if (scroller == null || word == undefined) {
        return null;
    }

    const left: number = Math.max(
        8,
        Math.min(scroller.clientWidth - 292, word.offsetLeft + word.offsetWidth / 2 - 140)
    );
    const top: number = Math.max(4, scroller.offsetTop + word.offsetTop - scroller.scrollTop - 74);
    return (
        <div className="mq-ph-aim" style={{ left, top }} aria-hidden="true">
            <span>{words[wordIndex - 1] ?? ""}</span>
            <b>{words[wordIndex]}</b>
            <span>{words[wordIndex + 1] ?? ""}</span>
        </div>
    );
}

const trimWord = (word: string): string => word.replace(/[.,;:!?]+$/, "");

// The host's name for a player, as this game has it
function resolve(appState: AppState, who: IWho): IWho | undefined {
    const teamName: string | undefined = TossupQuestionController.resolveTeamName(appState, who.teamName);
    if (teamName == undefined) {
        return undefined;
    }

    const known: Player | undefined = appState.activeGame.findPlayer(who.name, teamName);
    return { name: known?.name ?? who.name.trim(), teamName };
}

// Changes when the window is really a different one: turned on its side, or resized. Not when the browser's address bar
// slides away, which would resize the question under the reader.
function useWindowKey(): string {
    const measure = (): string => `${window.innerWidth}x${Math.round(window.innerHeight / 120)}`;
    const [key, setKey] = React.useState(measure);
    React.useEffect(() => {
        const onResize = (): void => setKey(measure());
        window.addEventListener("resize", onResize);
        // The question is measured with whatever font has loaded by then
        let isGone = false;
        const fonts = (document as { fonts?: { ready: Promise<unknown> } }).fonts;
        void fonts?.ready.then(() => {
            if (!isGone) {
                setKey(`${measure()} `);
            }
        });
        return () => {
            isGone = true;
            window.removeEventListener("resize", onResize);
        };
    }, []);
    return key;
}
