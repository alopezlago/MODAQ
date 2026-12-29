import * as React from "react";
import { observer } from "mobx-react-lite";
import { ContextualMenuItemType, IContextualMenuItem } from "@fluentui/react";

import * as CycleChooserController from "../CycleChooserController";
import * as ErrataPadController from "../ErrataPadController";
import { useGameMenuItems } from "../GameBar";
import { IPhoneHost } from "../../contexts/PhoneHostContext";
import { AppState } from "../../state/AppState";
import { GameState } from "../../state/GameState";
import * as PhoneView from "../../state/PhoneView";
import { largestSizeChange, smallestSizeChange } from "../../state/PhoneView";
import { UIState } from "../../state/UIState";
import { getPlayerPoints, plain } from "./PhoneScores";
import { PhoneScoresheet } from "./PhoneScoresheet";

// On the desktop page only: the phone view draws the question its own way, and there are no keys to set
const desktopOnly: ReadonlySet<string> = new Set([
    "tossupAndBonus",
    "experimentalViewOptions",
    "layout",
    "darkMode",
    "phoneView",
    "keyboardShortcuts",
    "useBuzzMenu",
    "trackReaderDebug",
]);

/** Everything that isn't the question: the score, the size of the text, and the game's menus a level at a time. */
export const PhoneSheet = observer(function PhoneSheet(props: IPhoneSheetProps): JSX.Element {
    const { appState, host, reading } = props;
    const game: GameState = appState.activeGame;
    const uiState: UIState = appState.uiState;
    const menus: IContextualMenuItem[] = useGameMenuItems();
    const [path, setPath] = React.useState<string[]>([]);
    // A player opened from their name in the score goes back there
    const [fromScore, setFromScore] = React.useState(false);
    const [openedAt] = React.useState(() => Date.now());
    const sheetRef: React.MutableRefObject<HTMLDivElement | null> = React.useRef(null);
    const [isScoresheet, setIsScoresheet] = React.useState(false);
    const depth: number = path.length;
    React.useEffect(() => {
        sheetRef.current?.scrollTo(0, 0);
    }, [depth, isScoresheet]);

    React.useEffect(() => {
        const onKeyDown = (event: KeyboardEvent): void => {
            if (event.key === "Escape") {
                props.onClose();
            }
        };
        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    });

    // The game's own actions first, spelled out; the other menus as rows that open
    const top: IContextualMenuItem[] = [
        ...menus.filter((menu) => menu.key === "actions").flatMap((menu) => menu.subMenuProps?.items ?? []),
        { key: "moreHeader", text: "More", itemType: ContextualMenuItemType.Header },
        ...menus
            .filter((menu) => menu.key === "view")
            .flatMap((menu) => menu.subMenuProps?.items ?? [])
            // It has its own button, under the score
            .filter((item) => item.itemType == undefined && (item.key !== "scoresheet" || host?.hideScore === true)),
        ...menus.filter((menu) => menu.key !== "actions" && menu.key !== "view"),
    ];

    // The menus are rebuilt as the game changes, so the way in is kept as keys
    let rows: IContextualMenuItem[] = flatten(top);
    let title: string | undefined;
    for (const key of path) {
        const item: IContextualMenuItem | undefined = rows.find((row) => row.key === key);
        if (item?.subMenuProps == undefined) {
            break;
        }

        title = item.text;
        rows = flatten(item.subMenuProps.items);
        // Nothing to choose between ("Enter", for someone on the bench): what's in it, at once
        while (rows.length === 1 && rows[0].subMenuProps != undefined) {
            rows = [
                { key: `${rows[0].key}Header`, text: rows[0].text, itemType: ContextualMenuItemType.Header },
                ...flatten(rows[0].subMenuProps.items),
            ];
        }
    }

    const rowList: JSX.Element = (
        <div className="mq-ph-rows">
            {rows.map((item) =>
                item.itemType === ContextualMenuItemType.Header ? (
                    <h4 key={item.key}>{item.text}</h4>
                ) : (
                    <button
                        key={item.key}
                        className="mq-ph-row"
                        disabled={item.disabled}
                        aria-pressed={item.canCheck ? item.checked === true : undefined}
                        onClick={(event) => {
                            if (item.subMenuProps != undefined) {
                                if (path.length === 0) {
                                    setFromScore(false);
                                }

                                setPath([...path, item.key]);
                                return;
                            }

                            if (item.key === "scoresheet") {
                                setIsScoresheet(true);
                                return;
                            }

                            // Its dialog, if it has one, comes up over the question
                            if (!item.canCheck || item.key.startsWith("protest")) {
                                props.onClose();
                            }

                            item.onClick?.(event, item);
                        }}
                    >
                        <span>{(item.text ?? "").replace(/(\.\.\.|…)$/, "")}</span>
                        {item.canCheck && <b>{item.checked ? "On" : ""}</b>}
                        {item.subMenuProps != undefined && <Arrow />}
                    </button>
                )
            )}
        </div>
    );

    const goTo = (action: () => void) => (): void => {
        props.onMove(action);
        props.onClose();
    };
    let body: JSX.Element;
    if (isScoresheet) {
        body = (
            <>
                <Back title="Scoresheet" onClick={() => setIsScoresheet(false)} />
                <PhoneScoresheet
                    appState={appState}
                    onGoTo={(index) => goTo(() => uiState.setCycleIndex(index))()}
                />
            </>
        );
    } else if (title != undefined) {
        body = (
            <>
                <Back
                    title={title}
                    onClick={() =>
                        setPath(path.length === 2 && path[0] === "player" && fromScore ? [] : path.slice(0, -1))
                    }
                />
                {rowList}
            </>
        );
    } else {
        const pointsOf = getPlayerPoints(game);
        const scores: number[] = game.finalScore ?? [];
        const onBonus: boolean = CycleChooserController.isOnBonus(appState);
        body = (
            <>
                {host?.links != undefined && host.links.length > 0 && (
                    <nav className="mq-ph-out" aria-label="Leave the game">
                        {host.links.map((link) => (
                            <a
                                key={link.href}
                                href={link.href}
                                onClick={(event) => {
                                    // A second tap on the score, just as this came up under it
                                    if (Date.now() - openedAt < 400) {
                                        event.preventDefault();
                                    }
                                }}
                            >
                                <svg width="9" height="14" viewBox="0 0 9 14" aria-hidden="true">
                                    <path d="M7 2L2 7l5 5" fill="none" stroke="currentColor" strokeWidth="2.5" />
                                </svg>
                                <span>{link.label}</span>
                            </a>
                        ))}
                    </nav>
                )}
                {host?.hideScore !== true && (
                    <div className="mq-ph-teams">
                        {game.isIndividualGame
                            ? game.teamNames.map((name, index) => (
                                  <p key={name}>
                                      <span>{name}</span>
                                      <b className="mq-ph-num">{plain(scores[index] ?? 0)}</b>
                                  </p>
                              ))
                            : game.teamNames.map((name, index) => {
                                  const active = game.getActivePlayers(name, uiState.cycleIndex);
                                  return (
                                      <div key={name}>
                                          <h3>
                                              <span>{name}</span>
                                              <span className="mq-ph-num">{plain(scores[index] ?? 0)}</span>
                                          </h3>
                                          {game.getPlayers(name).map((player) => (
                                              <button
                                                  key={player.name}
                                                  className={`mq-ph-person${active.has(player) ? "" : " out"}`}
                                                  aria-label={`${player.name}, ${plain(pointsOf(player))}: substitute or leave`}
                                                  onClick={() => {
                                                      setFromScore(true);
                                                      setPath(["player", `active_${name}_${player.name}`]);
                                                  }}
                                              >
                                                  <span>{player.name}</span>
                                                  <span className="mq-ph-num">{plain(pointsOf(player))}</span>
                                              </button>
                                          ))}
                                      </div>
                                  );
                              })}
                    </div>
                )}
                {host?.hideScore !== true && (
                    <button className="mq-ph-btn" onClick={() => setIsScoresheet(true)}>
                        Scoresheet
                    </button>
                )}
                {game.protestsMatter && <div>A protest could change who wins.</div>}
                <div className="mq-ph-set">
                    <button
                        className="mq-ph-btn"
                        aria-label="Previous question"
                        disabled={!CycleChooserController.canGoPrevious(appState)}
                        onClick={goTo(() => CycleChooserController.previous(appState))}
                    >
                        ‹
                    </button>
                    <select
                        aria-label="Go to a question"
                        value={uiState.cycleIndex}
                        onChange={(event) => {
                            const index = Number(event.target.value);
                            goTo(() => uiState.setCycleIndex(index))();
                        }}
                    >
                        {game.playableCycles.map((_, index) => (
                            <option key={index} value={index}>
                                {`Question ${index + 1} of ${game.playableCycles.length}`}
                            </option>
                        ))}
                    </select>
                    {CycleChooserController.hasBonusStep(appState, uiState.cycleIndex) && (
                        <button className="mq-ph-btn" onClick={goTo(() => uiState.setShowingBonus(!onBonus))}>
                            {onBonus ? "Tossup" : "Bonus"}
                        </button>
                    )}
                </div>
                <div className="mq-ph-set">
                    <span>Question size</span>
                    <button
                        className="mq-ph-btn"
                        aria-label="Smaller question"
                        disabled={props.sizeChange <= smallestSizeChange}
                        onClick={() => props.onSizeChange(props.sizeChange - 1)}
                    >
                        −
                    </button>
                    <button
                        className="mq-ph-btn"
                        aria-label="Larger question"
                        disabled={props.sizeChange >= largestSizeChange}
                        onClick={() => props.onSizeChange(props.sizeChange + 1)}
                    >
                        +
                    </button>
                </div>
                <div className="mq-ph-set">
                    <span>Answer size</span>
                    <button
                        className="mq-ph-btn"
                        aria-label="Smaller answer"
                        disabled={reading.answerSize <= PhoneView.smallestAnswerSize}
                        onClick={() => props.onReadingChange({ answerSize: reading.answerSize - PhoneView.answerSizeStep })}
                    >
                        −
                    </button>
                    <button
                        className="mq-ph-btn"
                        aria-label="Larger answer"
                        disabled={reading.answerSize >= PhoneView.largestAnswerSize}
                        onClick={() => props.onReadingChange({ answerSize: reading.answerSize + PhoneView.answerSizeStep })}
                    >
                        +
                    </button>
                </div>
                <div className="mq-ph-set">
                    <span>Line spacing</span>
                    <button
                        className="mq-ph-btn"
                        aria-label="Lines closer together"
                        disabled={reading.lineSpacing <= PhoneView.smallestLineSpacing}
                        onClick={() => props.onReadingChange({ lineSpacing: reading.lineSpacing - PhoneView.lineSpacingStep })}
                    >
                        −
                    </button>
                    <button
                        className="mq-ph-btn"
                        aria-label="Lines further apart"
                        disabled={reading.lineSpacing >= PhoneView.largestLineSpacing}
                        onClick={() => props.onReadingChange({ lineSpacing: reading.lineSpacing + PhoneView.lineSpacingStep })}
                    >
                        +
                    </button>
                </div>
                <div className="mq-ph-set">
                    <span>Pronunciation guides</span>
                    <div className="mq-ph-seg" role="radiogroup" aria-label="Pronunciation guides">
                        {[false, true].map((isAbove) => (
                            <button
                                key={String(isAbove)}
                                className={uiState.pronunciationGuidesAbove === isAbove ? "on" : undefined}
                                role="radio"
                                aria-checked={uiState.pronunciationGuidesAbove === isAbove}
                                onClick={() => {
                                    if (uiState.pronunciationGuidesAbove !== isAbove) {
                                        uiState.togglePronunciationGuidesAbove();
                                    }
                                }}
                            >
                                {isAbove ? "Above" : "After"}
                            </button>
                        ))}
                    </div>
                </div>
                <Switch
                    label="Repeat guides"
                    detail="On every mention, not only the first."
                    isOn={uiState.repeatPronunciationGuides}
                    onChange={() => uiState.toggleRepeatPronunciationGuides()}
                />
                <div className="mq-ph-set">
                    <span>
                        Long questions
                        <small>
                            {reading.layout === "fit"
                                ? "Smaller text, to fit the screen."
                                : reading.layout === "pages"
                                ? uiState.trackReaderWithMicrophone
                                    ? "Larger text. Pages turn with your voice."
                                    : "Larger text, a page at a time."
                                : uiState.trackReaderWithMicrophone
                                ? "Larger text that follows your voice."
                                : "Larger text. Start sets it moving."}
                        </small>
                    </span>
                    <div className="mq-ph-seg" role="radiogroup" aria-label="Long questions">
                        {layouts.map(({ value, label }) => (
                            <button
                                key={value}
                                className={reading.layout === value ? "on" : undefined}
                                role="radio"
                                aria-checked={reading.layout === value}
                                onClick={() => props.onReadingChange({ layout: value })}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </div>
                {reading.layout === "pages" && (
                    <>
                        <Switch
                            label="Repeat the last line"
                            detail="At the top of the next page."
                            isOn={reading.repeatLine}
                            onChange={(repeatLine) => props.onReadingChange({ repeatLine })}
                        />
                        <Switch
                            label="Swipe to turn pages"
                            isOn={reading.swipe}
                            onChange={(swipe) => props.onReadingChange({ swipe })}
                        />
                    </>
                )}
                {reading.layout === "scroll" && (
                    <div className="mq-ph-set">
                        <span>
                            Scroll speed
                            <small>{reading.pace} words a minute</small>
                        </span>
                        <button
                            className="mq-ph-btn"
                            aria-label="Slower"
                            disabled={reading.pace <= PhoneView.slowestPace}
                            onClick={() => props.onReadingChange({ pace: reading.pace - PhoneView.paceStep })}
                        >
                            −
                        </button>
                        <button
                            className="mq-ph-btn"
                            aria-label="Faster"
                            disabled={reading.pace >= PhoneView.fastestPace}
                            onClick={() => props.onReadingChange({ pace: reading.pace + PhoneView.paceStep })}
                        >
                            +
                        </button>
                    </div>
                )}
                <div className="mq-ph-rows">
                    {host != undefined && (
                        <button
                            className="mq-ph-row"
                            onClick={() => {
                                props.onClose();
                                host.onOpen();
                            }}
                        >
                            <span>
                                {host.label}
                                {host.attention != undefined && <small>{host.attention}</small>}
                            </span>
                            <Arrow />
                        </button>
                    )}
                    <button
                        className="mq-ph-row"
                        onClick={() => {
                            props.onClose();
                            ErrataPadController.showPad(appState);
                        }}
                    >
                        <span>Flag this question</span>
                    </button>
                    <button className="mq-ph-row" onClick={() => uiState.toggleDarkMode()}>
                        <span>{uiState.useDarkMode ? "Light screen" : "Dark screen"}</span>
                    </button>
                    <button className="mq-ph-row" onClick={() => uiState.setPhoneViewChoice("off")}>
                        <span>Full page</span>
                    </button>
                </div>
                {rowList}
                {props.metadata != undefined && props.metadata !== "" && (
                    <div className="mq-ph-label">{props.metadata}</div>
                )}
            </>
        );
    }

    return (
        <>
            <button className="mq-ph-shade" aria-label="Close the game menu" onClick={props.onClose} />
            <div ref={sheetRef} className="mq-ph-sheet" role="dialog" aria-label="Score and game menu">
                {body}
            </div>
        </>
    );
});

export interface IPhoneSheetProps {
    appState: AppState;
    host: IPhoneHost | undefined;
    metadata: string | undefined;
    sizeChange: number;
    onSizeChange: (change: number) => void;
    reading: PhoneView.IReadingOptions;
    onReadingChange: (change: Partial<PhoneView.IReadingOptions>) => void;

    /** Goes to another question, so that it can be undone */
    onMove: (action: () => void) => void;
    onClose: () => void;
}

/** One list of rows: a section becomes its title and what's in it */
export function flatten(items: IContextualMenuItem[]): IContextualMenuItem[] {
    return items.flatMap((item): IContextualMenuItem[] => {
        if (desktopOnly.has(item.key) || item.itemType === ContextualMenuItemType.Divider) {
            return [];
        }

        if (item.itemType === ContextualMenuItemType.Section && item.sectionProps != undefined) {
            const inside: IContextualMenuItem[] = flatten(item.sectionProps.items);
            const title: unknown = item.sectionProps.title;
            return inside.length === 0
                ? []
                : [
                      {
                          key: `${item.key}Header`,
                          text: typeof title === "string" ? title : "",
                          itemType: ContextualMenuItemType.Header,
                      },
                      ...inside,
                  ];
        }

        return [item];
    });
}

function Back(props: { title: string; onClick: () => void }): JSX.Element {
    return (
        <button className="mq-ph-row mq-ph-back" style={{ borderTop: 0 }} onClick={props.onClick}>
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                <path d="M9 2L4 7l5 5" fill="none" stroke="currentColor" strokeWidth="2.5" />
            </svg>
            <span>{props.title}</span>
        </button>
    );
}

function Arrow(): JSX.Element {
    return (
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d="M5 2l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2.5" />
        </svg>
    );
}

const layouts: { value: PhoneView.ReadingLayout; label: string }[] = [
    { value: "fit", label: "Fit" },
    { value: "scroll", label: "Scroll" },
    { value: "pages", label: "Pages" },
];

function Switch(props: { label: string; detail?: string; isOn: boolean; onChange: (isOn: boolean) => void }): JSX.Element {
    return (
        <div className="mq-ph-set">
            <span>
                {props.label}
                {props.detail != undefined && <small>{props.detail}</small>}
            </span>
            <button
                className={`mq-ph-btn${props.isOn ? " on" : ""}`}
                role="switch"
                aria-checked={props.isOn}
                aria-label={props.label}
                onClick={() => props.onChange(!props.isOn)}
            >
                {props.isOn ? "On" : "Off"}
            </button>
        </div>
    );
}
