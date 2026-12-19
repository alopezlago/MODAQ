import * as React from "react";
import { observer } from "mobx-react-lite";
import {
    Layer,
    memoizeFunction,
    mergeStyleSets,
    Rectangle,
    Theme,
    ThemeContext,
} from "@fluentui/react";

import * as TossupQuestionController from "./TossupQuestionController";
import { choosePadPosition, IPadPosition, IPadRect } from "./PlayerPadPlacement";
import { AppState } from "../state/AppState";
import { ITossupWord, Tossup } from "../state/PacketState";
import { Player } from "../state/TeamState";
import { keyLabel, resolveShortcuts, ShortcutAction } from "../state/ModeratorShortcuts";

/**
 * The floating pad for recording a tossup buzz. Players are laid out left to right, the way they sit. It opens on a buzz -- Space, a click on a word, or Shift+E -- with the
 * buzz point on a word, and floats over the page so the question and bonus text don't move: next to the word when
 * it was clicked (a short mouse move to the buttons), otherwise at the bottom of the window. Each player has a correct (✓) and wrong (✗) button and a protest button; the first eight
 * players also have shortcuts (1-8 for correct, Shift+1-8 for wrong, or each team's own keys when the moderator
 * remapped them). The arrow keys move the buzz point and
 * Escape closes the pad.
 */
export const PlayerPad = observer(function PlayerPad(props: IPlayerPadProps): JSX.Element | null {
    const appState: AppState = props.appState;
    const uiState = appState.uiState;

    // The compact pad opened on a word is as wide as the question column it is kept over. Re-measured when the
    // window changes size, since the column does too.
    const [, setWindowWidth] = React.useState<number>(typeof window !== "undefined" ? window.innerWidth : 0);
    React.useEffect(() => {
        const onResize = (): void => setWindowWidth(window.innerWidth);
        window.addEventListener("resize", onResize);
        return () => window.removeEventListener("resize", onResize);
    }, []);

    // Dereference the observables in the component body so mobx tracks them; reads inside the ThemeContext.Consumer
    // callback aren't tracked
    const wordIndex: number = uiState.selectedWordIndex;
    const isOpen: boolean = uiState.buzzPointPlacement != undefined && wordIndex >= 0 && !uiState.useBuzzMenu;

    // A click anywhere else closes the pad, as Escape does. Listening starts only once it is open, so the click that
    // opened it has already gone by. Left alone: the pad itself, a word of the question (that click moves the buzz
    // point, and the pad with it), and any other layer or dialog, which the pad may have opened.
    React.useEffect(() => {
        if (!isOpen) {
            return;
        }

        const onPointerDown = (event: MouseEvent): void => {
            const target: Element | null = event.target instanceof Element ? event.target : null;
            if (
                target == null ||
                target.closest(".ms-Layer, [role='dialog'], .tossup span[data-index]") != null
            ) {
                return;
            }

            TossupQuestionController.cancelBuzzPointPlacement(appState);
        };
        document.addEventListener("mousedown", onPointerDown, true);
        return () => document.removeEventListener("mousedown", onPointerDown, true);
    }, [isOpen, appState]);

    // A buzz for someone not in the game puts them in from tossup 1 unless the reader picks another, every time
    React.useEffect(() => {
        if (isOpen) {
            uiState.setBuzzMenuEntryCycle(0);
        }
    }, [isOpen, uiState]);

    if (!isOpen || uiState.buzzPointPlacement == undefined) {
        return null;
    }

    const anchoredToWord: boolean = uiState.buzzPointPlacement.anchoredToWord;

    const words: ITossupWord[] = props.tossup.getWords(appState.activeGame.gameFormat).filter((word) => word.canBuzzOn);
    const word: string = words[wordIndex]?.word.map((segment) => segment.text).join("") ?? "";
    const teamNames: string[] = appState.activeGame.teamNames;
    const players: Player[] = TossupQuestionController.getOrderedPlayers(appState);
    const keys: (string | undefined)[] = TossupQuestionController.getPlayerPadKeys(appState);
    const actions: Record<ShortcutAction, string> = resolveShortcuts(uiState.moderatorShortcuts).actions;
    const buzzedInKeys: IBuzzedInKeys = {
        correct: keyLabel(actions.buzzedInCorrect),
        wrong: keyLabel(actions.buzzedInWrong),
    };
    const rows: IPlayerPadRow[] = players.map((player, index) => ({
        player,
        index,
        shortcut: keys[index] != undefined ? keyLabel(keys[index]) : undefined,
        ...TossupQuestionController.getPlayerBuzzState(appState, player),
    }));
    // Klaxon's buzz queue says who buzzed in; their seat is marked, and C/W act on them
    const buzzedInIndex: number = TossupQuestionController.getBuzzedInPlayerIndex(appState);
    const buzzedInName: string | undefined = buzzedInIndex >= 0 ? players[buzzedInIndex].name : undefined;
    // Everyone is their own team (a shootout): a team name over each seat would only repeat it
    const isIndividualGame: boolean = appState.activeGame.isIndividualGame;
    const teamsWithWrongBuzz: Set<string> = new Set(
        rows.filter((row) => row.isWrong).map((row) => row.player.teamName)
    );
    // A room of twenty (a shootout), or more players than the number keys reach: a seat card each made the pad as
    // wide as the window, over the question and the host's panel. Instead the player with the buzzer gets a row of
    // their own on top, and everyone else a compact grid of name, correct and wrong.
    const compact: boolean =
        isIndividualGame ||
        (players.length > TossupQuestionController.maximumPlayerPadShortcuts && keys.some((key) => key == undefined));
    const buzzedInRow: IPlayerPadRow | undefined = buzzedInIndex >= 0 ? rows[buzzedInIndex] : undefined;
    // Players who could be given the buzz but aren't in the game at this tossup (the bench, or whoever has the
    // buzzer when MODAQ doesn't have them). Giving one of them the buzz puts them in the game.
    const outOfGame: TossupQuestionController.IOutOfGamePlayer[] = TossupQuestionController.getOutOfGamePlayers(appState);
    const outBuzzedIn: TossupQuestionController.IOutOfGamePlayer | undefined = outOfGame.find((p) => p.hasBuzzer);
    const entryCycle: number = Math.min(uiState.buzzMenuState.entryCycle, uiState.cycleIndex);
    // Whoever buzzed in has C and W on their buttons already, when they have a card of their own
    const hintName: string | undefined = compact || outBuzzedIn != undefined ? undefined : buzzedInName;
    const otherCount: number = rows.length - (buzzedInRow != undefined ? 1 : 0);

    return (
        <ThemeContext.Consumer>
            {(theme) => {
                const classes: IPlayerPadClassNames = getClassNames(theme);
                const pad: JSX.Element = (
                    <div
                        className={
                            (anchoredToWord ? classes.pad : `${classes.pad} ${classes.floatingPad}`) +
                            (compact ? ` ${classes.compactPad}` : "")
                        }
                        role="dialog"
                        aria-label="Record buzz"
                        style={compact ? { width: compactWidth(otherCount, anchoredToWord) } : undefined}
                    >
                        <div className={classes.header}>
                            <span className={classes.title}>
                                Buzz on <strong>{word}</strong>
                            </span>
                            <span className={compact ? `${classes.hint} ${classes.compactHint}` : classes.hint}>
                                {hintName != undefined
                                    ? `${buzzedInKeys.correct} / ${buzzedInKeys.wrong} for ${hintName} · `
                                    : ""}← → ↑ ↓ move · Esc
                                closes
                            </span>
                            <button
                                className={classes.closeButton}
                                title="Close (Esc)"
                                aria-label="Close"
                                onMouseDown={preventFocus}
                                onClick={() => TossupQuestionController.cancelBuzzPointPlacement(appState)}
                            >
                                ✕
                            </button>
                        </div>
                        {outBuzzedIn != undefined && (
                            <OutOfGameLine
                                appState={appState}
                                classes={classes}
                                player={outBuzzedIn}
                                entryCycle={entryCycle}
                                buzzedInKeys={buzzedInKeys}
                            />
                        )}
                        {compact ? (
                            <>
                                {buzzedInRow != undefined && (
                                    <PlayerPadLine
                                        appState={appState}
                                        classes={classes}
                                        row={buzzedInRow}
                                        isTeamOut={false}
                                        hasBuzzer={true}
                                        buzzedInKeys={buzzedInKeys}
                                    />
                                )}
                                {(buzzedInRow != undefined || outBuzzedIn != undefined) && otherCount > 0 && (
                                    <div className={classes.othersHeader}>Someone else</div>
                                )}
                                <div className={classes.grid}>
                                    {rows
                                        .filter((row) => row.index !== buzzedInIndex)
                                        .map((row) => (
                                            <PlayerPadLine
                                                key={`${row.player.teamName}_${row.index}`}
                                                appState={appState}
                                                classes={classes}
                                                row={row}
                                                isTeamOut={teamsWithWrongBuzz.has(row.player.teamName)}
                                                hasBuzzer={false}
                                                buzzedInKeys={buzzedInKeys}
                                            />
                                        ))}
                                </div>
                            </>
                        ) : (
                            <div className={classes.teams}>
                                {teamNames.map((teamName) => (
                                    <div key={teamName} className={classes.team}>
                                        {!isIndividualGame && (
                                            <div className={classes.teamName} title={teamName}>
                                                {teamName}
                                            </div>
                                        )}
                                        <div className={classes.seats}>
                                            {rows
                                                .filter((row) => row.player.teamName === teamName)
                                                .map((row) => (
                                                    <PlayerPadSeat
                                                        key={`${teamName}_${row.index}`}
                                                        appState={appState}
                                                        classes={classes}
                                                        row={row}
                                                        isTeamOut={teamsWithWrongBuzz.has(teamName)}
                                                        hasBuzzer={row.index === buzzedInIndex}
                                                        buzzedInKeys={buzzedInKeys}
                                                    />
                                                ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                        {(outOfGame.some((p) => !p.hasBuzzer) || (outBuzzedIn != undefined && uiState.cycleIndex > 0)) && (
                            <div className={classes.outOfGame}>
                                <div className={classes.outHeader}>
                                    {outOfGame.some((p) => !p.hasBuzzer) ? (
                                        <span title="Giving one of them the buzz puts them in the game">Not in the game</span>
                                    ) : (
                                        <span>{outBuzzedIn?.name} goes in the game</span>
                                    )}
                                    {uiState.cycleIndex > 0 && (
                                        <label className={classes.outSince}>
                                            in from{" "}
                                            <select
                                                aria-label="Put them in the game from"
                                                title="When they started playing. Nearly always tossup 1: they were there all along."
                                                value={entryCycle}
                                                onChange={(e) => {
                                                    uiState.setBuzzMenuEntryCycle(Number(e.target.value));
                                                    e.target.blur();
                                                }}
                                            >
                                                {Array.from({ length: uiState.cycleIndex + 1 }, (_, i) => (
                                                    <option key={i} value={i}>
                                                        {i === 0
                                                            ? "tossup 1 (the whole game)"
                                                            : i === uiState.cycleIndex
                                                            ? `this tossup (${i + 1})`
                                                            : `tossup ${i + 1}`}
                                                    </option>
                                                ))}
                                            </select>
                                        </label>
                                    )}
                                </div>
                                <div className={classes.outGrid}>
                                    {outOfGame
                                        .filter((p) => !p.hasBuzzer)
                                        .map((p) => (
                                            <OutOfGameLine
                                                key={`${p.teamName}_${p.name}`}
                                                appState={appState}
                                                classes={classes}
                                                player={p}
                                                entryCycle={entryCycle}
                                                buzzedInKeys={buzzedInKeys}
                                                showTeam={!isIndividualGame}
                                            />
                                        ))}
                                </div>
                            </div>
                        )}
                    </div>
                );

                // Next to the word, following it as the arrow keys move the buzz point, but never over the answer
                // (see PlayerPadPlacement). The pad closes itself (a recorded buzz, Escape, the close button, a click
                // outside it, another question).
                return anchoredToWord ? (
                    <AnchoredPad wordIndex={wordIndex} compact={compact} className={classes.anchoredPad}>
                        {pad}
                    </AnchoredPad>
                ) : (
                    <Layer>{pad}</Layer>
                );
            }}
        </ThemeContext.Consumer>
    );
});

// The pad opened on a word, placed by choosePadPosition and re-placed whenever the word, the page's scroll, the
// window or the pad's own size changes. It stays hidden until it has been measured once, so it never flashes over
// the answer on its way to its spot.
function AnchoredPad(props: {
    wordIndex: number;
    compact: boolean;
    className: string;
    children: React.ReactNode;
}): JSX.Element {
    // The element as state, not a ref: Fluent's Layer mounts its contents a moment after the first render, so a ref
    // was still empty when the first placement ran, nothing rendered again, and the pad stayed hidden for good.
    // Arriving in the page is what triggers the first placement (and the observers).
    const [element, setElement] = React.useState<HTMLDivElement | null>(null);
    const [position, setPosition] = React.useState<IPadPosition | undefined>(undefined);
    const { wordIndex, compact } = props;

    const place = React.useCallback((): void => {
        const word: Element | null = document.querySelector(`.tossup span[data-index="${wordIndex}"]`);
        if (element == null || word == null) {
            return;
        }

        const answer: Element | null = document.querySelector(".tossup [data-tossup-answer]");
        const column: Rectangle | undefined = compact ? questionColumnBounds() : undefined;
        const next: IPadPosition = choosePadPosition({
            word: toRect(word.getBoundingClientRect()),
            answer: answer != null ? toRect(answer.getBoundingClientRect()) : undefined,
            pad: { width: element.offsetWidth, height: element.offsetHeight },
            viewport: { width: window.innerWidth, height: window.innerHeight },
            horizontalBounds: column != undefined ? { left: column.left, right: column.right } : undefined,
        });
        setPosition((previous) =>
            previous != undefined &&
            previous.left === next.left &&
            previous.top === next.top &&
            previous.placement === next.placement
                ? previous
                : next
        );
    }, [wordIndex, compact, element]);

    // After every render: the word may have moved, and the pad's contents (who buzzed in) its size
    React.useLayoutEffect(place);

    React.useEffect(() => {
        // Capture, so a scrolling container around the question counts as well as the page
        window.addEventListener("scroll", place, true);
        window.addEventListener("resize", place);
        const observer: ResizeObserver | undefined =
            typeof ResizeObserver !== "undefined" && element != null ? new ResizeObserver(() => place()) : undefined;
        if (observer != undefined && element != null) {
            observer.observe(element);
        }

        return () => {
            window.removeEventListener("scroll", place, true);
            window.removeEventListener("resize", place);
            observer?.disconnect();
        };
    }, [place, element]);

    return (
        <Layer>
            <div
                ref={setElement}
                className={props.className}
                data-placement={position?.placement}
                style={{
                    left: position?.left ?? 0,
                    top: position?.top ?? 0,
                    visibility: position == undefined ? "hidden" : "visible",
                }}
            >
                {props.children}
            </div>
        </Layer>
    );
}

function toRect(rect: DOMRect): IPadRect {
    return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
}

// The question's column, from the top of the window to the bottom: where a compact pad opened on a word may go.
function questionColumnBounds(): Rectangle | undefined {
    const tossup: Element | null = document.querySelector(".tossup");
    if (tossup == null) {
        return undefined;
    }

    const rect: DOMRect = tossup.getBoundingClientRect();
    // Fluent places the callout using right and bottom too, so a plain {left, top, width, height} won't do
    return new Rectangle(rect.left, rect.right, 0, window.innerHeight);
}

// The compact pad is only as wide as its players need: one column for a few, two for a dozen, three for more. At a
// fixed 720px the ✓ and ✗ sat far from the name they belonged to and near someone else's. Opened on a word, it also
// stays within the question column, whose bounds would cut it (and its buttons) off.
function compactWidth(otherCount: number, anchoredToWord: boolean): number {
    const wanted: number = otherCount <= 5 ? 300 : otherCount <= 14 ? 460 : 660;
    const column: number = (anchoredToWord ? questionColumnBounds()?.width : undefined) ?? wanted;
    return Math.max(240, Math.min(wanted, Math.floor(column)));
}

// Don't let the pad's buttons take focus on click: a focused button would also be pressed by Space, the buzz
// shortcut, and focus would leave the question
function preventFocus(event: React.MouseEvent<HTMLButtonElement>): void {
    event.preventDefault();
}

// The Shift key symbol, drawn rather than typed: the ⇧ character sits off-center from the digit in most fonts
function ShiftIcon(): JSX.Element {
    return (
        <svg width="9" height="10" viewBox="0 0 9 10" aria-hidden="true">
            <path
                d="M4.5 1L1 5h2v3.5h3V5h2z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1"
                strokeLinejoin="round"
            />
        </svg>
    );
}

// One player's column: their name over their correct, wrong, and protest buttons. Players are laid out left to right
// in the order they were entered in the New Game dialog, which is meant to mirror how they sit.
function PlayerPadSeat(props: IPlayerPadSeatProps): JSX.Element {
    const { appState, classes, row } = props;
    const shortcut: string | undefined = row.shortcut;
    const hasBuzz: boolean = row.buzzPosition >= 0;

    return (
        <div
            className={
                (props.isTeamOut && !hasBuzz ? `${classes.seat} ${classes.seatOut}` : classes.seat) +
                (props.hasBuzzer ? ` ${classes.seatHasBuzzer}` : "")
            }
            title={props.hasBuzzer ? `${row.player.name} buzzed in` : undefined}
        >
            <span className={classes.playerName} title={row.player.name}>
                {row.player.name}
            </span>
            <button
                className={`${classes.button} ${classes.correctButton} ${row.isCorrect ? classes.correctChecked : ""}`}
                title={`${row.isCorrect ? "Remove correct buzz" : "Correct"}${
                    shortcut != undefined ? ` (${shortcut})` : ""
                }`}
                aria-pressed={row.isCorrect}
                onMouseDown={preventFocus}
                onClick={() => TossupQuestionController.recordPlayerPadBuzz(appState, row.index, /* isCorrect */ true)}
            >
                <span>✓</span>
                {shortcut != undefined ? <span className={classes.shortcut}>{shortcut}</span> : undefined}
            </button>
            <button
                className={`${classes.button} ${classes.wrongButton} ${row.isWrong ? classes.wrongChecked : ""}`}
                title={`${row.isWrong ? "Remove wrong buzz" : "Wrong"}${
                    shortcut != undefined ? ` (Shift+${shortcut})` : ""
                }`}
                aria-pressed={row.isWrong}
                onMouseDown={preventFocus}
                onClick={() => TossupQuestionController.recordPlayerPadBuzz(appState, row.index, /* isCorrect */ false)}
            >
                <span>✗</span>
                {shortcut != undefined ? (
                    <span className={classes.shortcut}>
                        <ShiftIcon />
                        {shortcut}
                    </span>
                ) : undefined}
            </button>
            <button
                className={`${classes.button} ${classes.protestButton} ${
                    hasBuzz && row.hasProtest ? classes.protestChecked : ""
                }`}
                title={
                    hasBuzz
                        ? row.hasProtest
                            ? "Remove protest"
                            : "Protest this buzz"
                        : "Only a player who buzzed can protest"
                }
                aria-pressed={hasBuzz && row.hasProtest}
                disabled={!hasBuzz}
                onMouseDown={preventFocus}
                onClick={() => TossupQuestionController.togglePlayerPadProtest(appState, row.index)}
            >
                Protest
            </button>
        </div>
    );
}

// What the big buttons of whoever buzzed in say, after their ✓ or ✗
function BuzzedInLabel(props: { classes: IPlayerPadClassNames; text: string; shortcut: string }): JSX.Element {
    return (
        <>
            <span>{props.text}</span>
            {props.shortcut !== "" && <span className={props.classes.shortcut}>{props.shortcut}</span>}
        </>
    );
}

// One player in the compact pad: their name, then correct and wrong, on one line. Whoever buzzed in gets a card with
// their name over two big buttons, so they can't be mistaken for anyone else's, and
// the C and W keys; the first eight keep their number keys. Protest shows only once the player has buzzed.
function PlayerPadLine(props: IPlayerPadSeatProps): JSX.Element {
    const { appState, classes, row } = props;
    const number: string | undefined = row.shortcut;
    const correctKey: string | undefined = props.hasBuzzer ? props.buzzedInKeys.correct : number;
    const wrongKey: string | undefined = props.hasBuzzer
        ? props.buzzedInKeys.wrong
        : number != undefined
        ? `Shift+${number}`
        : undefined;
    const hasBuzz: boolean = row.buzzPosition >= 0;

    return (
        <div
            className={
                classes.line +
                (props.hasBuzzer ? ` ${classes.lineHasBuzzer}` : "") +
                (props.isTeamOut && !hasBuzz ? ` ${classes.seatOut}` : "")
            }
        >
            <span className={classes.lineName} title={row.player.name}>
                {row.player.name}
                {props.hasBuzzer && <span className={classes.lineTag}> buzzed in</span>}
            </span>
            <button
                className={`${classes.lineButton} ${classes.correctButton} ${
                    row.isCorrect ? classes.correctChecked : ""
                }`}
                title={`${row.isCorrect ? "Remove correct buzz" : "Correct"}${
                    correctKey != undefined ? ` (${correctKey})` : ""
                }`}
                aria-label={`${row.player.name}: ${row.isCorrect ? "remove correct buzz" : "correct"}`}
                aria-pressed={row.isCorrect}
                onMouseDown={preventFocus}
                onClick={() => TossupQuestionController.recordPlayerPadBuzz(appState, row.index, /* isCorrect */ true)}
            >
                ✓{props.hasBuzzer && <BuzzedInLabel classes={classes} text="Correct" shortcut={props.buzzedInKeys.correct} />}
            </button>
            <button
                className={`${classes.lineButton} ${classes.wrongButton} ${row.isWrong ? classes.wrongChecked : ""}`}
                title={`${row.isWrong ? "Remove wrong buzz" : "Wrong"}${wrongKey != undefined ? ` (${wrongKey})` : ""}`}
                aria-label={`${row.player.name}: ${row.isWrong ? "remove wrong buzz" : "wrong"}`}
                aria-pressed={row.isWrong}
                onMouseDown={preventFocus}
                onClick={() => TossupQuestionController.recordPlayerPadBuzz(appState, row.index, /* isCorrect */ false)}
            >
                ✗{props.hasBuzzer && <BuzzedInLabel classes={classes} text="Wrong" shortcut={props.buzzedInKeys.wrong} />}
            </button>
            {hasBuzz && (
                <button
                    className={`${classes.lineButton} ${classes.protestButton} ${
                        row.hasProtest ? classes.protestChecked : ""
                    }`}
                    title={row.hasProtest ? "Remove protest" : "Protest this buzz"}
                    aria-label={`${row.player.name}: ${row.hasProtest ? "remove protest" : "protest"}`}
                    aria-pressed={row.hasProtest}
                    onMouseDown={preventFocus}
                    onClick={() => TossupQuestionController.togglePlayerPadProtest(appState, row.index)}
                >
                    ⚑
                </button>
            )}
        </div>
    );
}

// Someone who isn't in the game at this tossup. ✓ and ✗ put them in (from the tossup chosen under "in from", tossup
// 1 unless the reader picked another) and record the buzz. Whoever buzzed in gets the C and W keys.
function OutOfGameLine(props: {
    appState: AppState;
    classes: IPlayerPadClassNames;
    player: TossupQuestionController.IOutOfGamePlayer;
    entryCycle: number;
    buzzedInKeys: IBuzzedInKeys;
    showTeam?: boolean;
}): JSX.Element {
    const { appState, classes, player } = props;
    const since: string = props.entryCycle === 0 ? "tossup 1" : `tossup ${props.entryCycle + 1}`;
    const record = (isCorrect: boolean): void => {
        TossupQuestionController.recordOutOfGameBuzz(appState, player, isCorrect, props.entryCycle);
    };
    const keys = (key: string): string => (player.hasBuzzer ? ` (${key})` : "");

    return (
        <div className={classes.line + (player.hasBuzzer ? ` ${classes.lineHasBuzzer}` : ` ${classes.lineOut}`)}>
            <span className={classes.lineName} title={`${player.name} (${player.teamName})`}>
                {player.name}
                {props.showTeam && <span className={classes.lineTag}> {player.teamName}</span>}
                {player.hasBuzzer && <span className={classes.lineTag}> buzzed in · not in the game</span>}
            </span>
            <button
                className={`${classes.lineButton} ${classes.correctButton}`}
                title={`Correct${keys(props.buzzedInKeys.correct)}. Puts ${player.name} in the game from ${since}.`}
                aria-label={`${player.name}: correct, and put them in the game from ${since}`}
                onMouseDown={preventFocus}
                onClick={() => record(true)}
            >
                ✓{player.hasBuzzer && <BuzzedInLabel classes={classes} text="Correct" shortcut={props.buzzedInKeys.correct} />}
            </button>
            <button
                className={`${classes.lineButton} ${classes.wrongButton}`}
                title={`Wrong${keys(props.buzzedInKeys.wrong)}. Puts ${player.name} in the game from ${since}.`}
                aria-label={`${player.name}: wrong, and put them in the game from ${since}`}
                onMouseDown={preventFocus}
                onClick={() => record(false)}
            >
                ✗{player.hasBuzzer && <BuzzedInLabel classes={classes} text="Wrong" shortcut={props.buzzedInKeys.wrong} />}
            </button>
        </div>
    );
}

export interface IPlayerPadProps {
    appState: AppState;
    tossup: Tossup;
}

interface IPlayerPadRow extends TossupQuestionController.IPlayerBuzzState {
    player: Player;

    /** Index in the pad's order, which the shortcuts use */
    index: number;

    /** The player's key as shown ("1", "Q"), if they have one */
    shortcut: string | undefined;
}

interface IBuzzedInKeys {
    correct: string;
    wrong: string;
}

interface IPlayerPadSeatProps {
    appState: AppState;
    classes: IPlayerPadClassNames;
    row: IPlayerPadRow;

    /** The player's team already buzzed wrong on this tossup */
    isTeamOut: boolean;

    /** The host (Klaxon) says this player buzzed in */
    hasBuzzer: boolean;

    /** The keys that mark whoever buzzed in */
    buzzedInKeys: IBuzzedInKeys;
}

interface IPlayerPadClassNames {
    pad: string;
    floatingPad: string;
    anchoredPad: string;
    header: string;
    title: string;
    hint: string;
    closeButton: string;
    teams: string;
    team: string;
    teamName: string;
    seats: string;
    seat: string;
    seatOut: string;
    seatHasBuzzer: string;
    playerName: string;
    button: string;
    correctButton: string;
    correctChecked: string;
    wrongButton: string;
    wrongChecked: string;
    protestButton: string;
    protestChecked: string;
    shortcut: string;
    compactPad: string;
    compactHint: string;
    othersHeader: string;
    grid: string;
    line: string;
    lineHasBuzzer: string;
    lineName: string;
    lineTag: string;
    lineButton: string;
    lineOut: string;
    outOfGame: string;
    outHeader: string;
    outSince: string;
    outGrid: string;
}

const getClassNames = memoizeFunction(
    (theme: Theme | undefined): IPlayerPadClassNames => {
        const correctColor: string = theme ? theme.palette.green : "rgb(16, 124, 16)";
        const wrongColor: string = theme ? theme.palette.red : "rgb(232, 17, 35)";
        const quietColor: string = theme ? theme.palette.neutralSecondary : "gray";
        return mergeStyleSets({
            pad: {
                boxSizing: "border-box",
                maxWidth: "calc(100vw - 32px)",
                padding: "10px 14px 12px",
            },
            // Floats at the bottom of the window, over the page, so the question and bonus don't reflow
            // (left: 50% alone would size the pad to the right half of the window, wrapping it, so it sizes itself to
            // its content instead)
            floatingPad: {
                position: "fixed",
                // Clear of any strip the host keeps beside the full-screen question (Klaxon's chat)
                left: "calc((100% - var(--modaq-focus-right, 0px)) / 2)",
                bottom: "calc(16px + var(--modaq-focus-bottom, 0px))",
                transform: "translateX(-50%)",
                width: "max-content",
                maxWidth: "calc(100vw - 32px)",
                borderRadius: "8px",
                background: theme ? theme.palette.white : "white",
                border: "1px solid " + (theme ? theme.palette.neutralLight : "lightgray"),
                boxShadow: theme ? theme.effects.elevation16 : "0 6px 16px rgba(0, 0, 0, 0.2)",
                zIndex: 1000,
            },
            // Opened on a word: placed in window coordinates by AnchoredPad, looking like the callout it replaced
            anchoredPad: {
                position: "fixed",
                width: "max-content",
                maxWidth: "calc(100vw - 16px)",
                borderRadius: "4px",
                background: theme ? theme.palette.white : "white",
                boxShadow: theme ? theme.effects.elevation16 : "0 6px 16px rgba(0, 0, 0, 0.2)",
                zIndex: 1000,
            },
            // Wraps: in a narrow column the hint goes under the title rather than past the edge
            header: {
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                columnGap: "12px",
                rowGap: "2px",
                marginBottom: "8px",
            },
            title: {
                flexGrow: 1,
            },
            hint: {
                fontSize: "12px",
                color: quietColor,
            },
            closeButton: {
                border: "none",
                background: "transparent",
                cursor: "pointer",
                color: quietColor,
                fontSize: "14px",
            },
            // Team 1 on the left, Team 2 on the right, with a rule between them, always on one line (eight players
            // fit in about 700px); on a narrower window the seats shrink rather than wrap
            // Wraps, so a room of twenty one-player teams (a shootout) stays on screen
            teams: {
                display: "flex",
                flexWrap: "wrap",
                rowGap: "8px",
            },
            team: {
                display: "flex",
                flexDirection: "column",
                flex: "0 1 auto",
                minWidth: 0,
                gap: "6px",
                padding: "0 12px",
                selectors: {
                    ":first-child": { paddingLeft: 0 },
                    ":not(:first-child)": {
                        borderLeft: "1px solid " + (theme ? theme.palette.neutralLight : "lightgray"),
                    },
                },
            },
            // A long team name wraps to a second line and is cut there (the full
            // name is in the tooltip), so it can't stretch the panel.
            teamName: {
                fontWeight: 600,
                color: theme ? theme.palette.themePrimary : "rgb(0, 120, 212)",
                maxWidth: "15em",
                lineHeight: "1.25",
                overflowWrap: "anywhere",
                display: "-webkit-box",
                WebkitLineClamp: 2,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
            },
            seats: {
                display: "flex",
                flexWrap: "nowrap",
                gap: "6px",
                minWidth: 0,
            },
            seat: {
                display: "flex",
                flexDirection: "column",
                alignItems: "stretch",
                gap: "5px",
                flex: "0 1 76px",
                minWidth: "56px",
                boxSizing: "border-box",
                padding: "6px",
                borderRadius: "8px",
                border: "1px solid " + (theme ? theme.palette.neutralLight : "lightgray"),
            },
            seatOut: {
                opacity: 0.45,
            },
            seatHasBuzzer: {
                outline: "2px solid " + (theme ? theme.palette.themePrimary : "rgb(0, 120, 212)"),
                outlineOffset: "2px",
                borderRadius: "4px",
            },
            playerName: {
                fontSize: "13px",
                fontWeight: 600,
                textAlign: "center",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
            },
            button: {
                width: "100%",
                height: "26px",
                padding: "0 6px",
                borderRadius: "6px",
                borderWidth: "1px",
                borderStyle: "solid",
                background: "transparent",
                cursor: "pointer",
                fontSize: "13px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "4px",
                selectors: { ":disabled": { cursor: "default", opacity: 0.4 } },
            },
            correctButton: {
                borderColor: correctColor,
                color: correctColor,
                selectors: { ":hover:enabled": { background: correctColor + "20" } },
            },
            correctChecked: {
                background: correctColor + "30",
            },
            wrongButton: {
                borderColor: wrongColor,
                color: wrongColor,
                selectors: { ":hover:enabled": { background: wrongColor + "20" } },
            },
            wrongChecked: {
                background: wrongColor + "30",
            },
            protestButton: {
                justifyContent: "center",
                height: "22px",
                fontSize: "11px",
                borderColor: quietColor,
                color: theme ? theme.palette.neutralPrimary : "black",
                selectors: { ":hover:enabled": { background: quietColor + "20" } },
            },
            protestChecked: {
                background: quietColor + "30",
            },
            // Big rooms: as wide as compactWidth says, scrolling past half the window's height
            compactPad: {
                maxHeight: "50vh",
                overflowY: "auto",
            },
            // On a line of its own under the title: the pad is too narrow for both
            compactHint: {
                order: 1,
                flexBasis: "100%",
            },
            othersHeader: {
                margin: "12px 0 4px",
                paddingTop: "8px",
                borderTop: "1px solid " + (theme ? theme.palette.neutralLight : "lightgray"),
                fontSize: "12px",
                color: quietColor,
            },
            grid: {
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(180px, 1fr))",
                gap: "2px 20px",
            },
            line: {
                display: "flex",
                alignItems: "center",
                gap: "4px",
                minWidth: 0,
                padding: "2px 4px",
                borderRadius: "4px",
                // The whole row lights up with the pointer, so it's plain whose buttons these are
                selectors: { ":hover": { background: quietColor + "20" } },
            },
            lineHasBuzzer: {
                flexWrap: "wrap",
                gap: "8px",
                maxWidth: "420px",
                boxSizing: "border-box",
                marginBottom: "8px",
                padding: "8px 10px 10px",
                border: "2px solid " + (theme ? theme.palette.themePrimary : "rgb(0, 120, 212)"),
                selectors: {
                    ":hover": { background: "transparent" },
                    "> span:first-child": { flexBasis: "100%", fontSize: "16px" },
                    "> button": { flex: "1 1 0", height: "36px", fontSize: "14px", fontWeight: 600 },
                },
            },
            lineName: {
                flex: "1 1 auto",
                minWidth: 0,
                fontSize: "13px",
                fontWeight: 600,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
            },
            lineTag: {
                fontWeight: 400,
                fontSize: "12px",
                color: quietColor,
            },
            lineButton: {
                flex: "none",
                minWidth: "30px",
                height: "24px",
                padding: "0 6px",
                borderRadius: "6px",
                borderWidth: "1px",
                borderStyle: "solid",
                background: "transparent",
                cursor: "pointer",
                fontSize: "13px",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "4px",
            },
            lineOut: {
                fontStyle: "italic",
            },
            // Under the lineup, set apart: these players aren't in the game yet
            outOfGame: {
                marginTop: "10px",
                paddingTop: "8px",
                borderTop: "1px dashed " + (theme ? theme.palette.neutralTertiaryAlt : "lightgray"),
                minWidth: "260px",
            },
            outHeader: {
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "4px 12px",
                marginBottom: "4px",
                fontSize: "12px",
                color: quietColor,
            },
            // Name and buttons kept together: a wide grid cell put the buttons far from whose they are
            outGrid: {
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(160px, 220px))",
                gap: "2px 14px",
            },
            outSince: {
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                selectors: { select: { fontSize: "12px" } },
            },
            shortcut: {
                display: "inline-flex",
                alignItems: "center",
                gap: "1px",
                fontSize: "11px",
                lineHeight: "11px",
                color: quietColor,
            },
        });
    }
);
