import path from "path";
import fs from "fs";
import os from "os";
import { test, expect, Page, Locator } from "@playwright/test";
import { openNewGameDialog, PLAYER_ALICE, PLAYER_BOB, TEAM_ALPHA, TEAM_BETA } from "./game.fixture";

// The phone view: the question alone on a small screen, buzzes ruled in a menu beside the word
const packetPath = path.join(os.tmpdir(), "modaq-phone-packet.json");
const screenshotDir: string | undefined = process.env.PHONE_SCREENSHOTS;

const question =
    "<b>Three volumes of photos of this author were published by Takashi Okamura (“oh-kah-MOO-rah”) as part of a rights deal with Nippon TV. James Beck opposed the removal of carbon black from this author during a project that began with the “Ancestors” lunettes. </b>(*) Daniele da Volterra got the nickname “breeches-maker” for censoring figures by this author in a chapel. For 10 points, name this author of <em>East of Eden</em>, who described discovering fifty species in his log with Ed Ricketts.";
const longPart =
    "This author described a fight over a motor called the Sea-Cow in a book about a voyage that also discusses non-teleological thinking, the moral order of tide pools, and the qualities of a good beer milkshake. Name this author, whose friend ran a laboratory on Cannery Row.";
const longAnswer =
    "John <b><u>Steinbeck</u></b> [or John Ernst <b><u>Steinbeck</u></b> Jr.; prompt on “the author of <em>Cannery Row</em>” by asking “what is that author’s name?”; do not accept or prompt on “Ed Ricketts” or “Doc” alone]";

test.beforeAll(() => {
    fs.writeFileSync(
        packetPath,
        JSON.stringify({
            name: "Phone Packet",
            tossups: [
                { question, answer: longAnswer },
                { question, answer: "John <b><u>Steinbeck</u></b>" },
                { question, answer: "John <b><u>Steinbeck</u></b>" },
            ],
            bonuses: [
                {
                    leadin: "Answer the following about marine biology in American fiction, for 10 points each.",
                    parts: [longPart, `Lope de Vega (“LOH-pay day VAY-guh”) wrote plays. ${longPart}`, longPart],
                    answers: [longAnswer, "Edward <b><u>Ricketts</u></b>", longAnswer],
                    values: [10, 10, 10],
                },
                { leadin: "For 10 points each:", parts: ["Name this city.", "This river.", "This king."], answers: ["Madrid", "<b><u>Manzanares</u></b>", "Philip II"], values: [10, 10, 10] },
            ],
        })
    );
});

async function startOnPhone(
    page: Page,
    size = { width: 390, height: 664 },
    beforeStart?: () => Promise<void>
): Promise<Locator> {
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.goto("/");
    await openNewGameDialog(page);
    await page.getByLabel("First team").fill(TEAM_ALPHA);
    await page.getByLabel("Name").nth(0).fill(PLAYER_ALICE);
    await page.getByLabel("Name").nth(1).fill("Amy");
    await page.getByLabel("Second team").fill(TEAM_BETA);
    await page.getByLabel("Name").nth(4).fill(PLAYER_BOB);
    await page.locator('input[type="file"][accept*="application/json"]').setInputFiles(packetPath);
    await page.getByText('Packet "Phone Packet" loaded.').waitFor({ state: "visible" });
    await beforeStart?.();
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByText(TEAM_ALPHA).first().waitFor({ state: "visible" });
    await expect(page.locator("[data-phone-view]")).toHaveCount(0);
    await page.setViewportSize(size);
    const phone = page.locator("[data-phone-view]");
    await expect(phone).toBeVisible();
    // Taps right after the screen changes are ignored
    await page.waitForTimeout(400);
    return phone;
}

const shot = async (page: Page, name: string): Promise<void> => {
    if (screenshotDir) {
        await page.screenshot({ path: path.join(screenshotDir, `${name}.png`) });
    }
};
const word = (page: Page, index: number): Locator => page.locator(`[data-mark="${index}"]`);
const press = async (page: Page, name: string | RegExp): Promise<void> => {
    await page.waitForTimeout(350);
    await page.locator("[data-phone-view]").getByRole("button", { name }).first().click();
};

async function expectMenuClearOfWord(page: Page, index: number): Promise<void> {
    const menu = page.locator(".mq-ph-menu");
    await expect(menu).toBeVisible();
    const box = (await menu.boundingBox())!;
    const at = (await word(page, index).boundingBox())!;
    expect(box.y >= at.y + at.height || box.y + box.height <= at.y).toBe(true);
    const view = (await page.locator(".mq-ph-scroll").boundingBox())!;
    // It may cover the score bar, never the answer
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(view.y + view.height + 1);
}

test.describe("Phone view", () => {
    test("A correct buzz: tap the word, the player, Correct; the bonus follows", async ({ page }) => {
        const phone = await startOnPhone(page);
        await expect(phone).toContainText("Tap a word when someone buzzes");
        await shot(page, "1-read");
        const before = await word(page, 30).boundingBox();
        await word(page, 30).click();
        await expectMenuClearOfWord(page, 30);
        await shot(page, "2-pick");
        // The question hasn't moved
        expect(await word(page, 30).boundingBox()).toEqual(before);
        await press(page, PLAYER_ALICE);
        await expectMenuClearOfWord(page, 30);
        await shot(page, "3-rule");
        expect(await word(page, 30).boundingBox()).toEqual(before);
        await press(page, "Correct +15");
        await expect(phone.getByRole("button", { name: "Score and game menu" })).toContainText("B1");
        await shot(page, "4-bonus");

        // A long bonus folds each part as it's ruled on
        await press(page, "Part 1 correct");
        await expect(phone.getByRole("button", { name: "Show part 1 again" })).toBeVisible();
        await press(page, "Part 2 missed");
        await page.waitForTimeout(600);
        await shot(page, "5-bonus-folded");
        await expect(phone.getByRole("button", { name: "Score and game menu" })).toContainText("25");
        await press(page, "Undo");
        await expect(phone.getByRole("status")).toContainText("Undid: Part 2 missed");
        await press(page, "Part 2 correct");
        await press(page, "Part 3 correct");
        await expect(phone.getByRole("status")).toContainText("30");
        await press(page, "Next tossup");
        await expect(phone.getByRole("button", { name: "Score and game menu" })).toContainText("T2");
        await expect(phone.getByRole("button", { name: "Score and game menu" })).toContainText("45");
    });

    test("Wrong, then the other team; Undo goes back to the ruling", async ({ page }) => {
        const phone = await startOnPhone(page);
        await word(page, 20).click();
        await press(page, PLAYER_BOB);
        await press(page, "Wrong −5");
        await expect(phone.getByRole("status")).toContainText("Team Alpha can still buzz");
        await expect(phone.getByRole("status")).toContainText("Bob wrong, −5");
        // Only the team that can still buzz is offered
        await word(page, 40).click();
        await expect(phone.getByRole("dialog")).toContainText("Who from Team Alpha?");
        await expect(phone.getByRole("button", { name: PLAYER_BOB })).toHaveCount(0);
        await press(page, "Cancel");
        await press(page, "Undo");
        await expect(phone.getByRole("dialog", { name: "Rule on the buzz" })).toContainText(PLAYER_BOB);
        await expect(word(page, 20)).toHaveClass(/on/);
        await expect(phone.getByRole("button", { name: "Score and game menu" })).toContainText("Team Beta0");
        await press(page, "Correct +15");
        await expect(phone.getByRole("button", { name: "Score and game menu" })).toContainText("Team Beta15");
    });

    test("A ruling can be changed from its word", async ({ page }) => {
        const phone = await startOnPhone(page);
        await word(page, 20).click();
        await press(page, PLAYER_ALICE);
        await press(page, "Wrong −5");
        await page.waitForTimeout(350);
        await word(page, 20).click();
        const menu = phone.getByRole("dialog", { name: "Rule on the buzz" });
        await expect(menu).toContainText(PLAYER_ALICE);
        // Someone else's buzz after all
        await press(page, "Alice, change the player");
        await press(page, "Every team");
        await press(page, PLAYER_BOB);
        await press(page, /^Wrong/);
        await expect(phone.getByRole("button", { name: "Score and game menu" })).toContainText("Team Alpha0");
        await expect(phone.getByRole("button", { name: "Score and game menu" })).toContainText("Team Beta−5");
        await page.waitForTimeout(350);
        await word(page, 20).click();
        await press(page, "Remove");
        await expect(phone.getByRole("status")).toContainText("Ready to buzz");
        await expect(phone.getByRole("button", { name: "Score and game menu" })).toContainText("Team Beta0");
    });

    test("Three teams", async ({ page }) => {
        const phone = await startOnPhone(page, undefined, async () => {
            await page.getByRole("button", { name: "Add another team to this game" }).click();
            await page.getByLabel("Name").nth(8).fill("Cleo");
        });
        await word(page, 20).click();
        await expectMenuClearOfWord(page, 20);
        await shot(page, "14-three");
        const team = page.locator(".mq-ph-team").nth(2);
        await page.waitForTimeout(350);
        if (await team.isVisible()) {
            await team.click();
        }
        await press(page, "Cleo");
        await press(page, /^Wrong/);
        await expect(phone.getByRole("status")).toContainText("Cleo wrong");
        await shot(page, "15-three");
    });

    test("Two taps rule on a buzz, and the teams' players line up", async ({ page }) => {
        const phone = await startOnPhone(page, undefined, async () => {
            await page.getByLabel("First team").fill(`${TEAM_ALPHA} and a Lamb on a Table by Someone`);
            await page.getByLabel("Name").nth(0).fill("Michał Gerasimiuk-Vasquez");
        });
        await word(page, 3).click();
        const tops = await page
            .locator(".mq-ph-col")
            .evaluateAll((cols) =>
                cols.map((col) => Array.from(col.querySelectorAll(".mq-ph-cell")).map((c) => c.getBoundingClientRect().top))
            );
        expect(tops[0][0]).toBe(tops[1][0]);
        await press(page, "Bob wrong");
        await expect(phone.getByRole("status")).toContainText("Bob wrong, −5");
        await word(page, 20).click();
        await press(page, "Amy correct");
        await expect(phone.getByRole("button", { name: "Score and game menu" })).toContainText("B1");
        await expect(phone.getByRole("status")).toContainText("Bonus: 0 of 30");
        // From the score, a player's name opens what can be done with them
        await press(page, "Score and game menu");
        await phone.getByRole("button", { name: /^Amy, 1\d/ }).click();
        await expect(phone.getByRole("button", { name: "Leave" })).toBeVisible();
    });

    test("Line spacing and auto-scroll", async ({ page }) => {
        const phone = await startOnPhone(page);
        const height = async (): Promise<number> =>
            page.locator(".mq-ph-text").evaluate((element) => parseFloat(getComputedStyle(element).lineHeight));
        const before = await height();
        await expect(phone.getByRole("button", { name: "Start" })).toHaveCount(0);
        await press(page, "Score and game menu");
        await phone.getByRole("button", { name: "Lines further apart" }).click();
        expect(await height()).toBeGreaterThan(before);
        await phone.getByRole("radio", { name: "Scroll" }).click();
        await phone.getByRole("button", { name: "Close the game menu" }).click({ position: { x: 100, y: 10 } });
        await press(page, "Start");
        const top = async (): Promise<number> => page.locator(".mq-ph-scroll").evaluate((element) => element.scrollTop);
        await expect.poll(top, { timeout: 15000 }).toBeGreaterThan(20);
        await expect(phone.getByRole("button", { name: "Stop" })).toBeVisible();
        // A tap stops it, on the word that was tapped
        await page.mouse.click(150, 300);
        await expect(page.locator(".mq-ph-menu")).toBeVisible();
        const held = await top();
        await page.waitForTimeout(500);
        expect(await top()).toBe(held);
    });

    test("A long tossup a page at a time", async ({ page }) => {
        const phone = await startOnPhone(page, { width: 390, height: 480 });
        await press(page, "Score and game menu");
        await phone.getByRole("radio", { name: "Pages" }).click();
        await phone.getByRole("button", { name: "Close the game menu" }).click({ position: { x: 100, y: 10 } });
        const status = phone.getByRole("status");
        const scroller = page.locator(".mq-ph-scroll");
        await expect(scroller).toHaveAttribute("data-page", /^1\//);
        // Every word is on a page, whole, and a tap finds it there
        const shown = async (): Promise<number[]> =>
            page.evaluate(() => {
                const view = document.querySelector(".mq-ph-scroll")!.getBoundingClientRect();
                const masks = Array.from(document.querySelectorAll(".mq-ph-mask")).map((m) => m.getBoundingClientRect());
                return Array.from(document.querySelectorAll("[data-mark]"))
                    .filter((w) => {
                        const r = w.getBoundingClientRect();
                        const middle = (r.top + r.bottom) / 2;
                        return (
                            middle > view.top && middle < view.bottom && !masks.some((m) => middle > m.top && middle < m.bottom)
                        );
                    })
                    .map((w) => Number(w.getAttribute("data-mark")));
            });
        const first = await shown();
        await press(page, "Next page");
        await expect(scroller).toHaveAttribute("data-page", /^2\//);
        const second = await shown();
        expect(second[0]).toBe(first[first.length - 1] + 1);
        await word(page, second[1]).click();
        await expectMenuClearOfWord(page, second[1]);
        await press(page, "Cancel");
        // A swipe turns the page, and is never a buzz
        const swipe = async (from: number, to: number): Promise<void> => {
            await page.waitForTimeout(350);
            await page.mouse.move(from, 150);
            await page.mouse.down();
            await page.mouse.move(to, 152, { steps: 3 });
            await page.mouse.up();
        };
        await swipe(80, 300);
        await expect(scroller).toHaveAttribute("data-page", /^1\//);
        await expect(page.locator(".mq-ph-menu")).toHaveCount(0);
        await swipe(300, 80);
        await expect(scroller).toHaveAttribute("data-page", /^2\//);
        for (let i = 0; i < 8 && (await phone.getByRole("button", { name: "Next page" }).count()) > 0; i++) {
            await press(page, "Next page");
        }
        await expect(phone.getByRole("button", { name: "Next tossup" })).toBeVisible();
        const words = await page.locator("[data-mark]").count();
        expect(await shown()).toContain(words - 1);
        // The bonus too: ruling on a part brings up the next
        await word(page, words - 1).click();
        await press(page, `${PLAYER_ALICE} correct`);
        await expect(scroller).toHaveAttribute("data-page", /^1\//);
        for (const part of [1, 2, 3]) {
            const correct = phone.getByRole("button", { name: `Part ${part} correct` });
            for (let i = 0; i < 6; i++) {
                // Not under the edge of the page
                const isOnPage = await correct.evaluate((element) => {
                    const box = element.getBoundingClientRect();
                    return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
                });
                if (isOnPage) {
                    break;
                }
                await press(page, "Next page");
            }
            await page.waitForTimeout(350);
            await correct.click();
        }
        await expect(status).toContainText("Bonus: 30 of 30");
        await expect(phone.getByRole("button", { name: "Next tossup" })).toBeVisible();
    });

    test("Holding and sliding down the page with a real touch", async ({ page }) => {
        await startOnPhone(page);
        const from = (await word(page, 3).boundingBox())!;
        const to = (await word(page, 20).boundingBox())!;
        const touch = await page.context().newCDPSession(page);
        const send = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
            touch.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
        await send("touchStart", from.x + 4, from.y + 8);
        await page.waitForTimeout(250);
        for (let i = 1; i <= 8; i++) {
            await send("touchMove", from.x + 4 + ((to.x - from.x) * i) / 8, from.y + 8 + ((to.y - from.y) * i) / 8);
            await page.waitForTimeout(20);
        }
        await expect(page.locator(".mq-ph-aim")).toBeVisible();
        await send("touchEnd");
        await expect(word(page, 20)).toHaveClass(/on/);
    });

    test("The arrows move the buzz a word at a time, and keep going when held", async ({ page }) => {
        const phone = await startOnPhone(page);
        await word(page, 8).click();
        await press(page, PLAYER_ALICE);
        const top = async (): Promise<number> => (await page.locator(".mq-ph-menu").boundingBox())!.y;
        const back = phone.getByRole("button", { name: "Back a word" });
        const on = phone.getByRole("button", { name: "On a word" });
        await expect(on).toBeVisible();
        const before = await top();
        await back.click();
        await expect(word(page, 7)).toHaveClass(/on/);
        await back.click();
        await expect(word(page, 6)).toHaveClass(/on/);
        // Going back never brings the word under it
        expect(await top()).toBe(before);
        await on.click();
        await expect(word(page, 7)).toHaveClass(/on/);
        // Held, it runs on, and the click at the end isn't one more
        const box = (await on.boundingBox())!;
        await page.mouse.move(box.x + 20, box.y + 20);
        await page.mouse.down();
        await expect
            .poll(async () => Number(await page.locator("[data-mark].on").first().getAttribute("data-mark")))
            .toBeGreaterThan(14);
        await page.mouse.up();
        const at = await page.locator("[data-mark].on").first().getAttribute("data-mark");
        await page.waitForTimeout(400);
        expect(await page.locator("[data-mark].on").first().getAttribute("data-mark")).toBe(at);
        await expectMenuClearOfWord(page, Number(at));
    });

    test("The buzz menu opens the whole answer line, and folds it after", async ({ page }) => {
        await startOnPhone(page);
        await expect(page.locator(".mq-ph-full")).toHaveCount(0);
        await word(page, 12).click();
        const full = page.locator(".mq-ph-full");
        await expect(full).toContainText("do not accept or prompt on");
        // All of it, clear of the word and the menu
        expect(await full.evaluate((element) => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);
        const top = (await full.boundingBox())!.y;
        const marked = (await word(page, 12).boundingBox())!;
        const menu = (await page.locator(".mq-ph-menu").boundingBox())!;
        expect(marked.y + marked.height).toBeLessThanOrEqual(top);
        expect(menu.y + menu.height).toBeLessThanOrEqual(top + 1);
        await press(page, "Cancel");
        await expect(full).toHaveCount(0);
    });

    test("A finished bonus moves on by itself, unless it's touched", async ({ page }) => {
        const phone = await startOnPhone(page);
        const head = phone.getByRole("button", { name: "Score and game menu" });
        await word(page, 12).click();
        await press(page, `${PLAYER_ALICE} correct`);
        await expect(head).toContainText("B1");
        for (const part of [1, 2, 3]) {
            await press(page, `Part ${part} correct`);
        }
        // A touch keeps it here
        await phone.getByRole("status").click();
        await page.waitForTimeout(2200);
        await expect(head).toContainText("B1");
        await press(page, "Part 3 correct");
        await press(page, "Part 3 correct");
        await expect(head).toContainText("T2", { timeout: 4000 });
        // Undo comes back, and stays
        await press(page, "Undo");
        await expect(head).toContainText("B1");
        await page.waitForTimeout(2200);
        await expect(head).toContainText("B1");
    });

    test("Holding and sliding picks the word under the finger", async ({ page }) => {
        const phone = await startOnPhone(page);
        const from = (await word(page, 10).boundingBox())!;
        const to = (await word(page, 13).boundingBox())!;
        await page.mouse.move(from.x + 4, from.y + 8);
        await page.mouse.down();
        await page.waitForTimeout(200);
        await expect(page.locator(".mq-ph-aim")).toBeVisible();
        await shot(page, "6-aim");
        await page.mouse.move(to.x + 4, to.y + 8, { steps: 4 });
        await page.mouse.up();
        await expect(page.locator(".mq-ph-aim")).toHaveCount(0);
        await expect(word(page, 13)).toHaveClass(/on/);
        await expect(phone.getByRole("dialog")).toBeVisible();
    });

    test("A pronunciation guide means its word", async ({ page }) => {
        await startOnPhone(page);
        const guide = page.locator("[data-guide]").first();
        const index = Number(await guide.getAttribute("data-guide"));
        await expect(word(page, index)).toHaveText("Okamura");
        await guide.click();
        await expect(word(page, index)).toHaveClass(/on/);
    });

    test("Guides above their words, in tossups and bonuses, and on the right page", async ({ page }) => {
        const phone = await startOnPhone(page, { width: 390, height: 480 });
        await press(page, "Score and game menu");
        await phone.getByRole("radio", { name: "Above" }).click();
        await phone.getByRole("radio", { name: "Pages" }).click();
        await phone.getByRole("button", { name: "Close the game menu" }).click({ position: { x: 100, y: 10 } });
        const guided = page.locator(".mq-ph-guided").first();
        await expect(guided).toHaveText("oh·kah·MOO·rahOkamura");
        const guide = (await guided.locator(".mq-ph-guide").boundingBox())!;
        const under = (await guided.locator("[data-mark]").boundingBox())!;
        expect(guide.y + guide.height).toBeLessThanOrEqual(under.y + 4);
        await expect(phone).not.toContainText("(“oh");
        await shot(page, "15-guide-above");
        await page.waitForTimeout(350);
        await guided.locator(".mq-ph-guide").click();
        await expect(guided.locator("[data-mark]")).toHaveClass(/on/);
        // This short, the menu asks for the team first
        await press(page, TEAM_ALPHA);
        await press(page, `${PLAYER_ALICE} correct`);
        await expect(phone.getByRole("button", { name: "Score and game menu" })).toContainText("B1");
        await expect(page.locator(".mq-ph-part .mq-ph-guided")).toHaveCount(1);
    });

    test("The bonus part being read has its whole answer line, and a size of its own", async ({ page }) => {
        const phone = await startOnPhone(page);
        await word(page, 30).click();
        await press(page, `${PLAYER_ALICE} correct`);
        const isCut = (part: number): Promise<boolean> =>
            page
                .locator(`[data-part="${part}"]`)
                .evaluate((element) =>
                    Array.from(element.querySelectorAll(".mq-ph-clamp")).some((e) => e.scrollHeight > e.clientHeight + 2)
                );
        await expect.poll(() => isCut(2)).toBe(true);
        expect(await isCut(0)).toBe(false);
        await press(page, "Part 1 correct");
        await press(page, "Part 2 missed");
        await expect.poll(() => isCut(2)).toBe(false);
        const size = (): Promise<number> =>
            page.locator(".mq-ph-part-answer").last().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
        const before = await size();
        await press(page, "Score and game menu");
        await phone.getByRole("button", { name: "Larger answer" }).click();
        await phone.getByRole("button", { name: "Larger answer" }).click();
        await phone.getByRole("button", { name: "Close the game menu" }).click({ position: { x: 100, y: 10 } });
        expect(await size()).toBe(before + 4);
        await press(page, "Part 3 correct");
        await expect(phone.getByRole("button", { name: "Score and game menu" })).toContainText("T2", { timeout: 6000 });
        expect(
            await page.locator(".mq-ph-answer").evaluate((element) => parseFloat(getComputedStyle(element).fontSize))
        ).toBe(23);
    });

    test("The scoresheet is one tap from the score", async ({ page }) => {
        const phone = await startOnPhone(page);
        await word(page, 5).click();
        await press(page, PLAYER_BOB);
        await press(page, "Wrong −5");
        await word(page, 30).click();
        await press(page, `${PLAYER_ALICE} correct`);
        await press(page, "Part 1 correct");
        await press(page, "Part 2 missed");
        await press(page, "Part 3 correct");
        await expect(phone.getByRole("button", { name: "Score and game menu" })).toContainText("T2", { timeout: 6000 });
        await press(page, "Score and game menu");
        await phone.getByRole("button", { name: "Scoresheet" }).click();
        const sheet = phone.getByRole("dialog", { name: "Score and game menu" });
        const row = sheet.locator(".mq-ph-ss tbody tr").first();
        await expect(row).toContainText(`+15 ${PLAYER_ALICE}`);
        await expect(row).toContainText(`−5 ${PLAYER_BOB}`);
        await expect(row).toContainText("+20 ✓✗✓");
        await expect(sheet).toContainText("Bonuses: 1 heard, 20.0 points each");
        await shot(page, "16-scoresheet");
        expect(await sheet.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
        await page.waitForTimeout(350);
        await sheet.getByRole("button", { name: "Go to question 1" }).click();
        await expect(phone.getByRole("button", { name: "Score and game menu" })).toContainText("1");
        await expect(sheet).toHaveCount(0);
    });

    test("The answer opens over the question and leaves the menu room", async ({ page }) => {
        const phone = await startOnPhone(page);
        await press(page, "Show the whole answer line");
        await expect(phone).toContainText("do not accept or prompt on");
        await shot(page, "7-answer");
        await word(page, 12).click();
        await expectMenuClearOfWord(page, 12);
        const menu = (await page.locator(".mq-ph-menu").boundingBox())!;
        const full = (await page.locator(".mq-ph-full").boundingBox())!;
        await shot(page, "8-answer-menu");
        expect(menu.y + menu.height).toBeLessThanOrEqual(full.y + 1);
        await press(page, "Fold the answer line");
        await expect(page.locator(".mq-ph-full")).toHaveCount(0);
    });

    test("The game menu: throw out, protest, players, size, and back to the page", async ({ page }) => {
        const phone = await startOnPhone(page);
        await word(page, 20).click();
        await press(page, PLAYER_ALICE);
        await press(page, "Wrong −5");
        await press(page, "Score and game menu");
        const sheet = phone.getByRole("dialog", { name: "Score and game menu" });
        await expect(sheet).toContainText("Amy");
        await shot(page, "9-sheet");
        const size = async (): Promise<number> =>
            page.locator(".mq-ph-text").evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
        const before = await size();
        await sheet.getByRole("button", { name: "Larger question" }).click();
        expect(await size()).toBe(before + 1);
        await sheet.getByRole("button", { name: "Smaller question" }).click();

        await sheet.getByRole("button", { name: "Protest tossup" }).click();
        await sheet.getByRole("button", { name: "Alice (Team Alpha)" }).click();
        const protest = page.locator(".ms-Dialog-main").filter({ hasText: "Protest" });
        await expect(protest).toBeVisible();
        await shot(page, "10-protest");
        const box = (await page.locator(".ms-Dialog-main").boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(390);
        await page.getByRole("button", { name: "Cancel" }).click();

        await press(page, "Score and game menu");
        await sheet.getByRole("button", { name: "Player", exact: true }).click();
        await sheet.getByRole("button", { name: "Bob" }).click();
        await expect(sheet.getByRole("button", { name: "Leave" })).toBeVisible();
        await shot(page, "11-player");
        await sheet.getByRole("button", { name: "Bob" }).click();
        await sheet.getByRole("button", { name: "Player", exact: true }).click();

        await sheet.getByRole("button", { name: "Flag this question" }).click();
        await expect(page.getByRole("dialog", { name: "Note an erratum" })).toBeVisible();
        await shot(page, "12-errata");
        await page.getByRole("dialog", { name: "Note an erratum" }).getByRole("button", { name: "Close" }).click();

        await press(page, "Score and game menu");
        await sheet.getByRole("button", { name: "Full page" }).click();
        await expect(phone).toHaveCount(0);
        await page.reload();
        await expect(page.getByRole("button", { name: "Phone view" })).toBeVisible();
        await expect(phone).toHaveCount(0);
        await page.getByRole("button", { name: "Phone view" }).click();
        await expect(phone).toBeVisible();
        await expect(phone).toContainText("T1");
    });

    for (const [width, height] of [
        [390, 844],
        [360, 640],
        [320, 568],
        [740, 360],
    ]) {
        test(`Every word can be ruled on at ${width}×${height}`, async ({ page }) => {
            if (height < 480) {
                // A phone on its side is told from a short window by its touch screen, which this browser lacks
                await page.addInitScript(() => {
                    const real = window.matchMedia.bind(window);
                    window.matchMedia = (query: string) => real(query.replace(" and (pointer: coarse)", ""));
                });
            }
            await startOnPhone(page, { width, height });
            const count = await page.locator("[data-mark]").count();
            for (let index = 0; index < count; index += 9) {
                await word(page, index).scrollIntoViewIfNeeded();
                await word(page, index).click();
                await expectMenuClearOfWord(page, index);
                await page.waitForTimeout(350);
                const team = page.locator(".mq-ph-team").first();
                if (await team.isVisible()) {
                    if (index === 18) await shot(page, `team-${width}x${height}`);
                    await team.click();
                    await expectMenuClearOfWord(page, index);
                    await page.waitForTimeout(350);
                }
                await page.locator(".mq-ph-name").first().click();
                await expectMenuClearOfWord(page, index);
                const correct = (await page.getByRole("button", { name: /^Correct/ }).boundingBox())!;
                const view = (await page.locator(".mq-ph-scroll").boundingBox())!;
                expect(correct.y + correct.height).toBeLessThanOrEqual(view.y + view.height);
                if (index === 18) await shot(page, `rule-${width}x${height}`);
                await press(page, "Cancel");
            }
        });
    }
});
