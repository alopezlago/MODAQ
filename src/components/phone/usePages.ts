import * as React from "react";

/** A line of text, or a block that stays in one piece, by its top and bottom in the question */
export interface ILine {
    top: number;
    bottom: number;
}

// The screen's edge is this far above a page's first line
export const pageMargin = 10;

/** Boxes on the same line, as one. A guide in smaller letters is part of the line it's on. */
export function toLines(boxes: ILine[]): ILine[] {
    const lines: ILine[] = [];
    for (const box of boxes.filter((b) => b.bottom > b.top).sort((a, b) => a.top - b.top || a.bottom - b.bottom)) {
        const line: ILine | undefined = lines[lines.length - 1];
        // Lines set close together overlap a little
        if (line != undefined && box.top < line.bottom - Math.min(line.bottom - line.top, box.bottom - box.top) * 0.4) {
            line.bottom = Math.max(line.bottom, box.bottom);
        } else {
            lines.push({ top: box.top, bottom: box.bottom });
        }
    }

    return lines;
}

/**
 * Fills each page with as many whole lines as fit in `height`. With `repeats`, a page starts with the line the one
 * before ended on.
 */
export function paginate(lines: ILine[], height: number, repeats: boolean): ILine[] {
    const pages: ILine[] = [];
    let first = 0;
    while (first < lines.length) {
        let last: number = first;
        while (last + 1 < lines.length && lines[last + 1].bottom - lines[first].top <= height) {
            last++;
        }

        // Cut halfway between two lines, so nothing of either shows on the wrong side
        const above: number = first === 0 ? 0 : (lines[first - 1].bottom + lines[first].top) / 2;
        const below: number =
            last === lines.length - 1 ? lines[last].bottom : (lines[last].bottom + lines[last + 1].top) / 2;
        pages.push({ top: above, bottom: below });
        if (last === lines.length - 1) {
            break;
        }

        first = repeats && last > first ? last : last + 1;
    }

    return pages;
}

export interface IPagesInput {
    scrollRef: React.MutableRefObject<HTMLDivElement | null>;
    textRef: React.MutableRefObject<HTMLDivElement | null>;
    isOn: boolean;
    repeats: boolean;
    questionKey: string;

    /** A menu is open over the text, and may have moved it to make room */
    isHeld: boolean;

    /** The pages stay as they are, whatever changes size, until the next question */
    isFrozen: boolean;
}

export interface IPages {
    page: number;
    count: number;
    bounds: ILine | undefined;
    turn: (by: number) => void;

    /** Turns to the page the element is on, unless it's on this one */
    show: (element: HTMLElement) => boolean;
    isShown: (element: HTMLElement) => boolean;
}

/** The question a page at a time. The text stays one piece that's scrolled by whole pages, so its words can be tapped. */
export function usePages(input: IPagesInput): IPages {
    const { scrollRef, textRef, isOn, repeats, questionKey, isHeld, isFrozen } = input;
    const [pages, setPages] = React.useState<ILine[]>([]);
    const [page, setPage] = React.useState(0);
    const [, setResized] = React.useState(0);
    const measured: React.MutableRefObject<string> = React.useRef("");
    const shownFor: React.MutableRefObject<string> = React.useRef(questionKey);

    // The answer line and the prompts above it take room from the text
    React.useEffect(() => {
        const scroller: HTMLDivElement | null = scrollRef.current;
        if (!isOn || scroller == null || typeof ResizeObserver === "undefined") {
            return;
        }

        const observer = new ResizeObserver(() => setResized((n) => n + 1));
        observer.observe(scroller);
        return () => observer.disconnect();
    }, [isOn, scrollRef]);

    // After every render, but only measured again when something changed size
    React.useLayoutEffect(() => {
        const scroller: HTMLDivElement | null = scrollRef.current;
        const text: HTMLDivElement | null = textRef.current;
        if (scroller == null || text == null) {
            return;
        }

        if (!isOn) {
            if (pages.length > 0) {
                setPages([]);
                setPage(0);
            }

            measured.current = "";
            return;
        }

        const isNew: boolean = shownFor.current !== questionKey;
        const key: string = [
            questionKey,
            repeats,
            scroller.clientHeight,
            scroller.clientWidth,
            text.offsetHeight,
            text.style.fontSize,
            text.style.lineHeight,
        ].join("/");
        if (key !== measured.current && ((!isHeld && !isFrozen) || isNew)) {
            measured.current = key;
            shownFor.current = questionKey;
            const height: number = scroller.clientHeight - 2 * pageMargin;
            const next: ILine[] = paginate(toLines(measure(scroller, text, height)), height, repeats);
            // The same place in the question, when only the size changed
            const from: number = isNew ? 0 : pages[page]?.top ?? 0;
            let at = 0;
            next.forEach((entry, index) => {
                if (entry.top <= from + 1) {
                    at = index;
                }
            });
            setPages(next);
            setPage(at);
            return;
        }

        const top: number = page === 0 || pages[page] == undefined ? 0 : pages[page].top - pageMargin;
        if (!isHeld && Math.abs(scroller.scrollTop - top) > 1) {
            scroller.scrollTop = top;
        }
    });

    const pageOf = (element: HTMLElement): number => {
        const scroller: HTMLDivElement | null = scrollRef.current;
        if (scroller == null) {
            return page;
        }

        const rect: DOMRect = element.getBoundingClientRect();
        // By its first line: a long bonus part may go on to the next page
        const middle: number = rect.top + Math.min(rect.height / 2, 12) - scroller.getBoundingClientRect().top + scroller.scrollTop;
        const isOnPage = (entry: ILine | undefined): boolean =>
            entry != undefined && middle >= entry.top && middle <= entry.bottom;
        return isOnPage(pages[page]) ? page : pages.findIndex(isOnPage);
    };
    return {
        page,
        count: pages.length,
        bounds: pages.length > 1 ? pages[page] : undefined,
        turn: (by) => setPage(Math.max(0, Math.min(pages.length - 1, page + by))),
        show: (element) => {
            const to: number = pageOf(element);
            if (to < 0 || to === page) {
                return false;
            }

            setPage(to);
            return true;
        },
        isShown: (element) => pages.length < 2 || pageOf(element) === page,
    };
}

/** Every line of the question. A bonus part that fits on a page is one piece, so its answer is there with it. */
function measure(scroller: HTMLElement, text: HTMLElement, height: number): ILine[] {
    const offset: number = scroller.scrollTop - scroller.getBoundingClientRect().top;
    const toLine = (rect: DOMRect): ILine => ({ top: rect.top + offset, bottom: rect.bottom + offset });
    const lines: ILine[] = [];
    for (const block of Array.from(text.children)) {
        const box: DOMRect = block.getBoundingClientRect();
        if (!block.classList.contains("mq-ph-words") && box.height <= height) {
            lines.push(toLine(box));
            continue;
        }

        const range: Range = document.createRange();
        const walker: TreeWalker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
        // Words stay with the guide above them
        const guided: Element[] = Array.from(block.querySelectorAll(".mq-ph-guided"));
        lines.push(...guided.map((words) => toLine(words.getBoundingClientRect())));
        for (let node = walker.nextNode(); node != null; node = walker.nextNode()) {
            if ((node.textContent ?? "").trim() !== "" && node.parentElement?.closest(".mq-ph-guided") == null) {
                range.selectNodeContents(node);
                lines.push(...Array.from(range.getClientRects()).map(toLine));
            }
        }

        lines.push(...Array.from(block.querySelectorAll("button")).map((button) => toLine(button.getBoundingClientRect())));
    }

    return lines;
}
