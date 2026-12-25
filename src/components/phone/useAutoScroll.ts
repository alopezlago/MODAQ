import * as React from "react";

// Where on the screen the word being read is kept: high enough to see what's coming
const readingLine = 0.35;

// How gently the text catches up with the word being read, in milliseconds
const easeInMs = 700;

/** The word being read after `elapsedInMs` more: the reader's voice if it's followed, else a steady pace */
export function advance(at: number, elapsedInMs: number, pace: number, livePosition: number, lastWord: number): number {
    const next: number = livePosition >= 0 ? livePosition : at + (elapsedInMs / 60000) * pace;
    return Math.max(0, Math.min(lastWord, next));
}

export interface IAutoScrollInput {
    scrollRef: React.MutableRefObject<HTMLDivElement | null>;
    isOn: boolean;

    /** Something else has the screen: a buzz, a menu, the bonus */
    isBlocked: boolean;
    questionKey: string;
    pace: number;

    /** The word the microphone last heard, or -1 */
    livePosition: number;

    /** The word the last buzz was on, or -1: reading resumes there */
    heard: number;
}

/** Moves the tossup along as it's read. It stops for a buzz, at a touch, and at the end. */
export function useAutoScroll(input: IAutoScrollInput): { isRunning: boolean; toggle: () => void; stop: () => void } {
    const { scrollRef, isOn, isBlocked, questionKey, livePosition } = input;
    const [isRunning, setIsRunning] = React.useState(false);
    const latest: React.MutableRefObject<IAutoScrollInput> = React.useRef(input);
    latest.current = input;

    // Stopped by hand, so the reader's voice doesn't start it again before the next question
    const isStopped: React.MutableRefObject<boolean> = React.useRef(false);
    React.useEffect(() => {
        isStopped.current = false;
        setIsRunning(false);
    }, [questionKey]);

    React.useEffect(() => {
        if (!isOn || isBlocked) {
            setIsRunning(false);
        } else if (livePosition >= 0 && !isStopped.current) {
            setIsRunning(true);
        }
    }, [isOn, isBlocked, livePosition]);

    React.useEffect(() => {
        const scroller: HTMLDivElement | null = scrollRef.current;
        if (!isRunning || scroller == null) {
            return;
        }

        const words: HTMLElement[] = Array.from(scroller.querySelectorAll<HTMLElement>("[data-mark]"));
        if (words.length === 0) {
            return;
        }

        let at: number = latest.current.heard;
        if (at < 0) {
            const line: number = scroller.scrollTop + scroller.clientHeight * readingLine;
            at = scroller.scrollTop < 4 ? 0 : Math.max(0, words.findIndex((word) => word.offsetTop >= line));
        }

        // Kept here: what the browser gives back is rounded, and a slow scroll would never get going
        let top: number = scroller.scrollTop;
        let before: number = performance.now();
        let frame = 0;
        const step = (now: number): void => {
            const elapsed: number = Math.min(200, now - before);
            before = now;
            at = advance(at, elapsed, latest.current.pace, latest.current.livePosition, words.length - 1);
            const furthest: number = scroller.scrollHeight - scroller.clientHeight;
            const target: number = words[Math.floor(at)].offsetTop - scroller.clientHeight * readingLine;
            // Never back up: the reader has read that
            top = Math.min(furthest, top + Math.max(0, target - top) * (1 - Math.exp(-elapsed / easeInMs)));
            scroller.scrollTop = top;
            if (furthest - top < 1 || at >= words.length - 1) {
                setIsRunning(false);
                return;
            }

            frame = window.requestAnimationFrame(step);
        };
        frame = window.requestAnimationFrame(step);
        return () => window.cancelAnimationFrame(frame);
    }, [isRunning, scrollRef]);

    const stop = (): void => {
        if (isRunning) {
            isStopped.current = true;
            setIsRunning(false);
        }
    };
    const toggle = (): void => {
        if (isRunning) {
            stop();
        } else {
            isStopped.current = false;
            setIsRunning(true);
        }
    };
    return { isRunning, toggle, stop };
}
