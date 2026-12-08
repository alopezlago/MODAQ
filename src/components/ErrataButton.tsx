import * as React from "react";
import { observer } from "mobx-react-lite";
import { IButtonStyles, IIconProps, ITheme, keyframes, memoizeFunction, ThemeContext } from "@fluentui/react";
import { IconButton } from "@fluentui/react/lib/Button";

import * as ErrataDialogController from "./dialogs/ErrataDialogController";
import { AppState } from "../state/AppState";
import { useAppState } from "../contexts/StateContext";
import { getErratumCategoryLabel, hasErratumDetails, IErratum, QuestionType } from "../state/IErratum";

const errataIconProps: IIconProps = { iconName: "Flag" };

// Lets the moderator mark an error in the question they're reading (R does the same for the current question). It
// sits in the question's top-right corner (next to the throw-out button). A marked question's flag sits on a solid
// badge, so it's easy to tell apart at a glance, and pops briefly when it's marked. Details are added in the errata
// review at the end of the round.
export const ErrataButton = observer(function ErrataButton(props: IErrataButtonProps): JSX.Element {
    const appState: AppState = useAppState();

    const erratum: IErratum | undefined = appState.errata.getErratum(props.questionNumber, props.questionType);
    const hasErratum: boolean = erratum != undefined;
    const questionName = `${props.questionType === "bonus" ? "bonus" : "tossup"} ${props.questionNumber}`;
    const tooltip: string = getTooltip(questionName, erratum);

    // Only animate when the question goes from unmarked to marked while it's shown, not when a question that's
    // already marked is first shown (e.g. moving to it, or reloading the page)
    const [isJustMarked, setIsJustMarked] = React.useState<boolean>(false);
    const wasMarked: React.MutableRefObject<boolean> = React.useRef<boolean>(hasErratum);
    React.useEffect(() => {
        const isNewlyMarked: boolean = hasErratum && !wasMarked.current;
        wasMarked.current = hasErratum;
        setIsJustMarked(isNewlyMarked);
        if (!isNewlyMarked) {
            return;
        }

        // IconButton doesn't pass onAnimationEnd through, so stop animating once the animation has had time to finish
        const timeoutId: number = window.setTimeout(() => setIsJustMarked(false), markedAnimationMs);
        return () => window.clearTimeout(timeoutId);
    }, [hasErratum]);

    // Only marks the question; the moderator adds details at the end of the round
    const onClick: () => void = () =>
        ErrataDialogController.toggleMark(appState, props.questionNumber, props.questionType);

    return (
        <ThemeContext.Consumer>
            {(theme) => (
                <IconButton
                    ariaLabel={tooltip}
                    aria-pressed={hasErratum}
                    iconProps={errataIconProps}
                    styles={getButtonStyles(theme, hasErratum, isJustMarked)}
                    title={tooltip}
                    onClick={onClick}
                />
            )}
        </ThemeContext.Consumer>
    );
});

function getTooltip(questionName: string, erratum: IErratum | undefined): string {
    if (erratum == undefined) {
        return `Mark an erratum for ${questionName} (R)`;
    }

    if (!hasErratumDetails(erratum)) {
        return `Erratum marked for ${questionName}. Add details at the end of the round, or click to unmark.`;
    }

    const details: string[] = (erratum.categories ?? [])
        .map(getErratumCategoryLabel)
        .concat([erratum.text.trim()])
        .filter((detail) => detail.length > 0);
    return details.length > 0
        ? `Erratum for ${questionName}: ${details.join("; ")}`
        : `Erratum for ${questionName}, with highlighted words`;
}

export interface IErrataButtonProps {
    questionNumber: number;
    questionType: QuestionType;
}

const markedAnimationMs = 350;

// A quick pop with a little overshoot, and a ring that fades out as it grows
const markedAnimation: string = keyframes({
    "0%": { transform: "scale(0.7)", boxShadow: "0 0 0 0 rgba(0, 120, 212, 0.6)" },
    "45%": { transform: "scale(1.15)" },
    "100%": { transform: "scale(1)", boxShadow: "0 0 0 8px rgba(0, 120, 212, 0)" },
});

// The marked badge is themePrimary in both the light and dark palettes, so white stays readable on it
const markedIconColor = "#ffffff";

const getButtonStyles = memoizeFunction(
    (theme: ITheme | undefined, hasErratum: boolean, isJustMarked: boolean): IButtonStyles => {
        const primary: string = theme ? theme.palette.themePrimary : "#0078d4";
        const primaryHovered: string = theme ? theme.palette.themeDarkAlt : "#106ebe";
        const primaryPressed: string = theme ? theme.palette.themeDark : "#005a9e";

        if (!hasErratum) {
            return {
                root: { display: "inline", opacity: 0.6, borderRadius: 4 },
                rootHovered: { opacity: 1 },
                rootPressed: { opacity: 1 },
            };
        }

        return {
            root: [
                {
                    display: "inline",
                    borderRadius: 4,
                    backgroundColor: primary,
                },
                isJustMarked && {
                    animation: `${markedAnimation} ${markedAnimationMs}ms ease-out`,
                    selectors: {
                        "@media (prefers-reduced-motion: reduce)": { animation: "none" },
                    },
                },
            ],
            rootHovered: { backgroundColor: primaryHovered },
            rootPressed: { backgroundColor: primaryPressed },
            icon: { color: markedIconColor },
            iconHovered: { color: markedIconColor },
            iconPressed: { color: markedIconColor },
        };
    }
);
