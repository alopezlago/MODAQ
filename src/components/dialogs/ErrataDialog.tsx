import * as React from "react";
import { observer } from "mobx-react-lite";
import {
    DefaultButton,
    DialogFooter,
    IButtonStyles,
    IconButton,
    ITheme,
    Label,
    memoizeFunction,
    mergeStyleSets,
    PrimaryButton,
    Stack,
    StackItem,
    TextField,
    ThemeContext,
} from "@fluentui/react";

import * as ErrataDialogController from "./ErrataDialogController";
import * as ErratumSections from "../../state/ErratumSections";
import { AppState } from "../../state/AppState";
import { FormattedText } from "../FormattedText";
import { IErratumSection } from "../../state/ErratumSections";
import { useAppState } from "../../contexts/StateContext";
import { ErratumCategory, erratumCategories, IErratum, IErratumHighlight, QuestionType } from "../../state/IErratum";
import { ModalVisibilityStatus } from "../../state/ModalVisibilityStatus";
import { ModalDialog } from "./ModalDialog";

// The end-of-round review. During the round moderators only mark questions (R, or the question's flag); this is where
// they say what was wrong with each one before the game is exported. It goes one question at a time and shows the
// whole question, so the moderator can highlight the words that are wrong, pick what kinds of problem they are, and
// describe them.
export const ErrataDialog = observer(function ErrataDialog(): JSX.Element {
    const appState: AppState = useAppState();

    const hideHandler = React.useCallback(() => ErrataDialogController.hideDialog(appState), [appState]);

    return (
        <ModalDialog
            title="Review errata"
            visibilityStatus={ModalVisibilityStatus.Errata}
            onDismiss={hideHandler}
            // A fixed width, so the dialog doesn't change size as the moderator moves between questions
            minWidth="min(900px, 95vw)"
            maxWidth="min(900px, 95vw)"
        >
            <ErrataDialogBody appState={appState} onHide={hideHandler} />
        </ModalDialog>
    );
});

const ErrataDialogBody = observer(function ErrataDialogBody(props: IErrataDialogBodyProps): JSX.Element {
    const appState: AppState = props.appState;
    const classes: IErrataDialogClassNames = getClassNames();
    const errata: IErratum[] = appState.errata.getSortedErrata();

    // The dialog's contents are unmounted when it closes, so each review starts at the first question
    const [currentIndex, setCurrentIndex] = React.useState<number>(0);
    const index: number = Math.min(currentIndex, Math.max(errata.length - 1, 0));

    const continueHandler = React.useCallback(() => ErrataDialogController.continueToExport(appState), [appState]);

    if (errata.length === 0) {
        return (
            <>
                <span>No questions are marked as having errata.</span>
                <DialogFooter>
                    <PrimaryButton text="Continue to export" onClick={continueHandler} />
                    <DefaultButton text="Back to game" onClick={props.onHide} />
                </DialogFooter>
            </>
        );
    }

    const erratum: IErratum = errata[index];
    const isLast: boolean = index === errata.length - 1;
    const goToNext = (): void => (isLast ? continueHandler() : setCurrentIndex(index + 1));

    // Ctrl+Enter moves on from anywhere in the review, including while typing. What's typed is already saved.
    const onKeyDown = (event: React.KeyboardEvent): void => {
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            goToNext();
        }
    };

    return (
        <div onKeyDown={onKeyDown}>
            <div className={classes.intro}>
                Describe the errata you marked for each question, or erase any mistakes.{" "}
                <span className={classes.hint}>Ctrl+Enter goes to the {isLast ? "export" : "next question"}.</span>
            </div>
            <ErratumEditor
                // A new editor for each question, so a selection in one isn't carried over to the next
                key={`${erratum.questionType}-${erratum.questionNumber}`}
                appState={appState}
                erratum={erratum}
                position={index + 1}
                total={errata.length}
            />
            <DialogFooter>
                {!isLast && (
                    // For when there's no time to write details: the marks are exported as they are
                    <DefaultButton
                        text="Skip to export"
                        title="Export now, without describing the rest of the errata"
                        onClick={continueHandler}
                    />
                )}
                <DefaultButton text="Previous" disabled={index === 0} onClick={() => setCurrentIndex(index - 1)} />
                <PrimaryButton
                    text={isLast ? "Continue to export" : "Next"}
                    title={isLast ? "Continue to export (Ctrl+Enter)" : "Next question (Ctrl+Enter)"}
                    onClick={goToNext}
                />
                <DefaultButton text="Back to game" onClick={props.onHide} />
            </DialogFooter>
        </div>
    );
});

interface IErrataDialogBodyProps {
    appState: AppState;
    onHide: () => void;
}

const ErratumEditor = observer(function ErratumEditor(props: IErratumEditorProps): JSX.Element {
    const { appState, erratum } = props;
    const { questionNumber, questionType } = erratum;
    const classes: IErrataDialogClassNames = getClassNames();
    const questionName: string = getQuestionName(questionNumber, questionType);
    const highlights: IErratumHighlight[] = erratum.highlights ?? [];
    const categories: ErratumCategory[] = erratum.categories ?? [];

    const sections: IErratumSection[] = ErratumSections.getErratumSections(
        appState.game.packet,
        appState.game.gameFormat,
        questionNumber,
        questionType
    );

    const highlightSelection = (selection: ISelection): void => {
        const highlight: IErratumHighlight | undefined = getHighlight(sections, selection);
        if (highlight != undefined) {
            ErrataDialogController.addHighlight(appState, questionNumber, questionType, highlight);
        }
    };

    return (
        <Stack tokens={{ childrenGap: 8 }}>
            <Stack horizontal verticalAlign="center" tokens={{ childrenGap: 8 }}>
                <StackItem grow>
                    <strong className={classes.questionName}>{questionName}</strong>
                    <span className={classes.position}>
                        {props.position} of {props.total}
                    </span>
                </StackItem>
                <StackItem>
                    <DefaultButton
                        text="Erase erratum"
                        ariaLabel={`Erase the erratum for ${questionName}`}
                        iconProps={{ iconName: "Delete" }}
                        styles={compactButtonStyles}
                        onClick={() => ErrataDialogController.removeErratum(appState, questionNumber, questionType)}
                    />
                </StackItem>
            </Stack>
            <Stack tokens={{ childrenGap: 8 }}>
                {sections.length > 0 ? (
                    <>
                        <QuestionText
                            highlights={highlights}
                            sections={sections}
                            questionName={questionName}
                            onSelect={highlightSelection}
                        />
                        {highlights.length > 0 ? (
                            <HighlightList appState={appState} erratum={erratum} highlights={highlights} />
                        ) : (
                            <span className={classes.hint}>
                                Select words in the question to highlight what&apos;s wrong.
                            </span>
                        )}
                    </>
                ) : (
                    <span className={classes.hint}>This question isn&apos;t in the packet.</span>
                )}
                <StackItem>
                    <Label>What&apos;s wrong?</Label>
                    <Stack horizontal wrap tokens={{ childrenGap: 8 }}>
                        {erratumCategories.map((category) => (
                            <CategoryToggle
                                key={category.key}
                                label={category.label}
                                isSelected={categories.includes(category.key)}
                                onClick={() =>
                                    ErrataDialogController.toggleCategory(
                                        appState,
                                        questionNumber,
                                        questionType,
                                        category.key
                                    )
                                }
                            />
                        ))}
                    </Stack>
                </StackItem>
                <StackItem>
                    {/* A separate label, so the field's own name can say which question it's for */}
                    <Label>Details</Label>
                    <TextField
                        // The details are what the moderator types most, so the cursor starts there
                        autoFocus={true}
                        ariaLabel={`Details for ${questionName}`}
                        multiline
                        autoAdjustHeight
                        rows={2}
                        value={erratum.text}
                        placeholder='e.g. The answer line should also accept "hertz".'
                        onChange={(ev, newValue) =>
                            ErrataDialogController.changeText(appState, questionNumber, questionType, newValue ?? "")
                        }
                    />
                </StackItem>
            </Stack>
        </Stack>
    );
});

interface IErratumEditorProps {
    appState: AppState;
    erratum: IErratum;
    position: number;
    total: number;
}

// One of the categories, which the moderator can pick any number of
const CategoryToggle = observer(function CategoryToggle(props: ICategoryToggleProps): JSX.Element {
    return (
        <ThemeContext.Consumer>
            {(theme) => (
                <DefaultButton
                    text={props.label}
                    toggle
                    checked={props.isSelected}
                    iconProps={props.isSelected ? { iconName: "CheckMark" } : undefined}
                    styles={getCategoryToggleStyles(theme, props.isSelected)}
                    onClick={props.onClick}
                />
            )}
        </ThemeContext.Consumer>
    );
});

interface ICategoryToggleProps {
    label: string;
    isSelected: boolean;
    onClick: () => void;
}

const HighlightList = observer(function HighlightList(props: IHighlightListProps): JSX.Element {
    const { appState, erratum } = props;
    const classes: IErrataDialogClassNames = getClassNames();

    return (
        <Stack tokens={{ childrenGap: 4 }}>
            {props.highlights.map((highlight, highlightIndex) => (
                <Stack
                    key={`${highlight.section}-${highlight.startWord}-${highlight.endWord}`}
                    horizontal
                    verticalAlign="center"
                    tokens={{ childrenGap: 4 }}
                >
                    <span className={`${classes.highlight} ${classes.highlightListItem}`} title={highlight.text}>
                        {highlight.text}
                    </span>
                    <IconButton
                        ariaLabel={`Remove the highlight "${highlight.text}"`}
                        title="Remove this highlight"
                        iconProps={{ iconName: "Cancel" }}
                        onClick={() =>
                            ErrataDialogController.removeHighlight(
                                appState,
                                erratum.questionNumber,
                                erratum.questionType,
                                highlightIndex
                            )
                        }
                    />
                </Stack>
            ))}
        </Stack>
    );
});

interface IHighlightListProps {
    appState: AppState;
    erratum: IErratum;
    highlights: IErratumHighlight[];
}

// The whole question, word by word. The moderator selects words the usual way (dragging, double-clicking a word, or
// triple-clicking a line), and when they let go, the selected words are highlighted, stretched to whole words. Words
// that are already highlighted are shaded.
const QuestionText = observer(function QuestionText(props: IQuestionTextProps): JSX.Element {
    const classes: IErrataDialogClassNames = getClassNames();
    const container: React.RefObject<HTMLDivElement> = React.useRef<HTMLDivElement>(null);

    // The handler changes with each render, so keep the latest one rather than re-adding the listener
    const onSelect: React.MutableRefObject<(selection: ISelection) => void> = React.useRef(props.onSelect);
    onSelect.current = props.onSelect;

    React.useEffect(() => {
        // Wait until the browser has finished updating the selection for the mouse-up before reading it
        let timeoutId: number | undefined;
        const onMouseUp = (): void => {
            window.clearTimeout(timeoutId);
            timeoutId = window.setTimeout(() => {
                const selection: ISelection | undefined = readSelection(container.current);
                if (selection != undefined) {
                    window.getSelection()?.removeAllRanges();
                    onSelect.current(selection);
                }
            }, 0);
        };

        // Listen as the event comes in (capture), since the dialog stops mouse-ups from bubbling up to the document
        document.addEventListener("mouseup", onMouseUp, /* useCapture */ true);
        return () => {
            document.removeEventListener("mouseup", onMouseUp, /* useCapture */ true);
            window.clearTimeout(timeoutId);
        };
    }, []);

    return (
        <div ref={container} className={classes.questionText} aria-label={`The text of ${props.questionName}`}>
            {props.sections.map((section) => {
                const isHighlighted: boolean[] = section.words.map((word, wordIndex) =>
                    props.highlights.some(
                        (highlight) =>
                            highlight.section === section.id &&
                            wordIndex >= highlight.startWord &&
                            wordIndex <= highlight.endWord
                    )
                );

                return (
                    <div
                        key={section.id}
                        className={section.isAnswer ? classes.answer : classes.section}
                        data-section={section.id}
                        data-word-count={section.words.length}
                    >
                        {section.isAnswer && <span className={classes.label}>ANSWER: </span>}
                        {section.value != undefined && <span className={classes.label}>[{section.value}] </span>}
                        {section.words.map((word, wordIndex) => (
                            <React.Fragment key={wordIndex}>
                                {wordIndex > 0 && (
                                    // Shade the space too when the words on both sides are highlighted, so a
                                    // highlight reads as one run
                                    <span
                                        data-gap={wordIndex}
                                        className={
                                            isHighlighted[wordIndex - 1] && isHighlighted[wordIndex]
                                                ? classes.highlight
                                                : undefined
                                        }
                                    >
                                        {" "}
                                    </span>
                                )}
                                <span
                                    data-word={wordIndex}
                                    className={isHighlighted[wordIndex] ? classes.highlight : undefined}
                                >
                                    <FormattedText segments={word} />
                                </span>
                            </React.Fragment>
                        ))}
                    </div>
                );
            })}
        </div>
    );
});

interface IQuestionTextProps {
    highlights: IErratumHighlight[];
    questionName: string;
    sections: IErratumSection[];
    onSelect: (selection: ISelection) => void;
}

// Selected words, all in one section
interface ISelection {
    sectionId: string;
    startWord: number;
    endWord: number;
}

// Reads the browser's selection as whole words. A selection that starts in one section and ends in another is cut
// off at the end of the first section, since a highlight is in one section.
function readSelection(container: HTMLElement | null): ISelection | undefined {
    const selection: Selection | null = window.getSelection();
    if (container == undefined || selection == undefined || selection.rangeCount === 0 || selection.isCollapsed) {
        return undefined;
    }

    const range: Range = selection.getRangeAt(0);
    const startSection: HTMLElement | undefined = getSectionElement(container, range.startContainer);
    if (startSection == undefined) {
        return undefined;
    }

    const sectionId: string = startSection.dataset.section ?? "";
    const wordCount = Number(startSection.dataset.wordCount ?? 0);
    const startWord: number = getWordIndex(range.startContainer, range.startOffset, "start");
    const endWord: number =
        getSectionElement(container, range.endContainer) === startSection
            ? getWordIndex(range.endContainer, range.endOffset, "end")
            : wordCount - 1;

    if (startWord > endWord || startWord >= wordCount || endWord < 0) {
        return undefined;
    }

    return { sectionId, startWord, endWord: Math.min(endWord, wordCount - 1) };
}

function getSectionElement(container: HTMLElement, node: Node): HTMLElement | undefined {
    const element: Element | null = node instanceof Element ? node : node.parentElement;
    const section: HTMLElement | null | undefined = element?.closest<HTMLElement>("[data-section]");
    return section != undefined && container.contains(section) ? section : undefined;
}

// Which word a selection boundary is in. A boundary in the space between two words belongs to the word after it if
// it's the start, and the word before it if it's the end. A boundary in a label ("ANSWER:" or a part's value) is
// before the section's first word.
function getWordIndex(node: Node, offset: number, boundary: "start" | "end"): number {
    const element: Element | null = node instanceof Element ? node : node.parentElement;
    const word: HTMLElement | null | undefined = element?.closest<HTMLElement>("[data-word]");
    if (word != undefined) {
        const index = Number(word.dataset.word);

        // A selection that ends at the very start of a word (e.g. dragging up to a word) doesn't include it; one that
        // starts at the very end of a word doesn't either
        if (boundary === "end" && offset === 0 && node === getFirstTextNode(word)) {
            return index - 1;
        }

        if (boundary === "start" && node === getLastTextNode(word) && offset === (node.textContent ?? "").length) {
            return index + 1;
        }

        return index;
    }

    const gap: HTMLElement | null | undefined = element?.closest<HTMLElement>("[data-gap]");
    if (gap != undefined) {
        const index = Number(gap.dataset.gap);
        return boundary === "start" ? index : index - 1;
    }

    return boundary === "start" ? 0 : -1;
}

function getFirstTextNode(element: Node): Node | undefined {
    const walker: TreeWalker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    return walker.nextNode() ?? undefined;
}

function getLastTextNode(element: Node): Node | undefined {
    const walker: TreeWalker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let last: Node | undefined = undefined;
    for (let node: Node | null = walker.nextNode(); node != null; node = walker.nextNode()) {
        last = node;
    }

    return last;
}

function getHighlight(sections: IErratumSection[], selection: ISelection | undefined): IErratumHighlight | undefined {
    if (selection == undefined) {
        return undefined;
    }

    const section: IErratumSection | undefined = sections.find((candidate) => candidate.id === selection.sectionId);
    if (section == undefined) {
        return undefined;
    }

    return {
        section: section.id,
        startWord: selection.startWord,
        endWord: selection.endWord,
        text: ErratumSections.getHighlightedText(section, selection.startWord, selection.endWord),
    };
}

function getQuestionName(questionNumber: number, questionType: QuestionType): string {
    return `${questionType === "bonus" ? "Bonus" : "Tossup"} ${questionNumber}`;
}

// Picked categories are filled in, like a pressed button, and have a check mark, so they stand out from the rest
const getCategoryToggleStyles = memoizeFunction(
    (theme: ITheme | undefined, isSelected: boolean): IButtonStyles => {
        const primary: string = theme ? theme.palette.themePrimary : "#0078d4";
        const primaryHovered: string = theme ? theme.palette.themeDarkAlt : "#106ebe";
        const shape = { minWidth: 0, height: 28, padding: "0 12px", borderRadius: 14 };

        if (!isSelected) {
            return { root: shape, label: { fontWeight: 400 } };
        }

        // The selected fill is themePrimary in both the light and dark palettes, so white stays readable on it
        const selected = { backgroundColor: primary, borderColor: primary, color: "#ffffff" };
        return {
            root: { ...shape, ...selected },
            rootChecked: selected,
            rootHovered: { ...selected, backgroundColor: primaryHovered, borderColor: primaryHovered },
            rootCheckedHovered: { ...selected, backgroundColor: primaryHovered, borderColor: primaryHovered },
            rootPressed: selected,
            rootCheckedPressed: selected,
            icon: { color: "#ffffff", fontSize: 12 },
            iconChecked: { color: "#ffffff" },
            iconHovered: { color: "#ffffff" },
            label: { fontWeight: 400 },
        };
    }
);

const compactButtonStyles: IButtonStyles = { root: { height: 28, padding: "0 10px" } };

interface IErrataDialogClassNames {
    answer: string;
    highlight: string;
    highlightListItem: string;
    hint: string;
    intro: string;
    label: string;
    position: string;
    questionName: string;
    questionText: string;
    section: string;
}

const getClassNames = memoizeFunction(
    (): IErrataDialogClassNames =>
        mergeStyleSets({
            answer: {
                marginBottom: "0.5em",
            },
            // Translucent, so it works on both the light and dark themes
            highlight: {
                backgroundColor: "rgba(255, 185, 0, 0.4)",
                boxShadow: "inset 0 -2px 0 rgb(196, 140, 0)",
            },
            highlightListItem: {
                maxWidth: "calc(100% - 40px)",
                padding: "2px 6px",
                borderRadius: 2,
                fontStyle: "italic",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
            },
            hint: {
                opacity: 0.8,
            },
            intro: {
                marginBottom: 8,
            },
            // "ANSWER:" and a part's value aren't part of the question's words, so they can't be selected
            label: {
                fontWeight: 600,
                userSelect: "none",
            },
            position: {
                marginLeft: 8,
                opacity: 0.7,
            },
            questionName: {
                fontSize: "1.1em",
            },
            // The question is the thing being reviewed, so it's set like the question on screen. Only a question too
            // long for the window scrolls; the room left is for the title, the instructions, the categories, the
            // details, and the buttons, so those always stay on screen.
            questionText: {
                fontFamily: "Times New Roman, serif",
                fontSize: "1.05em",
                // A string, since mergeStyleSets would turn the number into pixels
                lineHeight: "1.4",
                padding: "6px 10px",
                border: "1px solid rgba(128, 128, 128, 0.4)",
                borderRadius: 4,
                maxHeight: "max(150px, calc(100vh - 460px))",
                overflowY: "auto",
            },
            section: {
                marginBottom: "0.35em",
            },
        })
);
