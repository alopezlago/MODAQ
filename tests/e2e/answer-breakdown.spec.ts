import path from "path";
import fs from "fs";
import os from "os";
import { test, expect, Page } from "@playwright/test";
import { openNewGameDialog, PLAYER_ALICE, PLAYER_BOB, TEAM_ALPHA, TEAM_BETA } from "./game.fixture";

const packetPath = path.join(os.tmpdir(), "modaq-answer-breakdown-packet.json");
const screenshotDir: string | undefined = process.env.CLUE_LINES_SCREENSHOTS;

test.beforeAll(() => {
    fs.writeFileSync(
        packetPath,
        JSON.stringify({
            name: "Answer Breakdown Packet",
            tossups: [
                {
                    question: "This action was performed on Christian monks by removing most of the hair on the scalp.",
                    answer:
                        "<b><u>tonsuring</u></b> [or word forms like <b><u>tonsure</u></b>; accept Celtic <b><u>tonsure</u></b> " +
                        "or Roman <b><u>tonsure</u></b>; prompt on <u>shaving</u> or <u>cutting</u> hair; prompt on " +
                        "<u>deposing</u> or forcing the <u>resignation</u> of a <u>king</u> or <u>monarch</u>; prompt on " +
                        "<u>haircut</u>s until read] (In the Celtic tonsure, the front of the head back to the ears was shaved.)",
                },
            ],
            bonuses: [
                {
                    leadin: "A bonus, for 10 points each.",
                    parts: ["Name this city."],
                    answers: ["<b><u>Madrid</u></b> [accept <b><u>Villa de Madrid</u></b>; prompt on <u>Spain</u>]"],
                    values: [10],
                },
            ],
        })
    );
});

async function startGame(page: Page): Promise<void> {
    await page.setViewportSize({ width: 1500, height: 1100 });
    await page.goto("/");
    await openNewGameDialog(page);
    await page.getByLabel("First team").fill(TEAM_ALPHA);
    await page.getByLabel("Name").nth(0).fill(PLAYER_ALICE);
    await page.getByLabel("Second team").fill(TEAM_BETA);
    await page.getByLabel("Name").nth(4).fill(PLAYER_BOB);
    await page.locator('input[type="file"][accept*="application/json"]').setInputFiles(packetPath);
    await page.getByText('Packet "Answer Breakdown Packet" loaded.').waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Start" }).click();
    await page.getByText(TEAM_ALPHA).first().waitFor({ state: "visible" });
}

async function setMode(page: Page, name: string): Promise<void> {
    await page.getByRole("menuitem", { name: "View" }).click();
    await page.getByRole("menuitem", { name: "Experimental View Options" }).click();
    // Last: clue lines, above it in the same submenu, has an "Off" too
    await page.getByRole("menuitemcheckbox", { name, exact: true }).last().click();
}

// [label, items] for each row of the first breakdown on the page
const rows = (page: Page, which = 0) =>
    page.evaluate((index) => {
        const grid = document.querySelectorAll("[data-answer-breakdown='true']")[index] as HTMLElement | undefined;
        if (grid == undefined) {
            return undefined;
        }
        const cells = Array.from(grid.children).filter(
            (child) => (child as HTMLElement).style.gridColumn === "" && !/note/.test(child.className)
        ) as HTMLElement[];
        const out: [string, string[]][] = [];
        for (let i = 0; i + 1 < cells.length; i += 2) {
            out.push([
                cells[i].innerText.trim(),
                Array.from(cells[i + 1].children).map((item) =>
                    (item as HTMLElement).innerText.replace(/\s+/g, " ").trim()
                ),
            ]);
        }
        return out;
    }, which);

test.describe("answer line breakdown", () => {
    test("is off by default", async ({ page }) => {
        await startGame(page);
        await expect(page.getByRole("button", { name: "▸" })).toHaveCount(0);
        expect(await rows(page)).toBeUndefined();
    });

    test("opens from the arrow and lists each answer under its label", async ({ page }) => {
        await startGame(page);
        await setMode(page, "Behind an arrow (click ▸ to open)");

        // Closed until the arrow is clicked; tossup and bonus part each get one
        expect(await rows(page)).toBeUndefined();
        await expect(page.locator("button[title='Show the answer line as a list']")).toHaveCount(2);
        await page.locator("button[title='Show the answer line as a list']").first().click();

        expect(await rows(page)).toEqual([
            ["ANSWER:", ["tonsuring"]],
            ["or:", ["word forms like tonsure"]],
            ["accept:", ["Celtic tonsure", "Roman tonsure"]],
            [
                "prompt on:",
                [
                    "shaving",
                    "cutting hair",
                    "deposing",
                    "forcing the resignation of a king or monarch",
                    "haircuts until read",
                ],
            ],
        ]);
        await expect(page.locator("[data-answer-breakdown='true']").first()).toContainText("In the Celtic tonsure");
        if (screenshotDir) {
            await page
                .locator(".tossup")
                .first()
                .screenshot({ path: path.join(screenshotDir, "6-answer-breakdown.png") });
        }

        // The arrow closes it again
        await page.locator("button[title='Hide the answer line breakdown']").first().click();
        expect(await rows(page)).toBeUndefined();
    });

    test("can always be open, for bonus parts too", async ({ page }) => {
        await startGame(page);
        await setMode(page, "Always open");
        await expect(page.locator("[data-answer-breakdown='true']")).toHaveCount(2);
        expect(await rows(page, 1)).toEqual([
            ["ANSWER:", ["Madrid"]],
            ["accept:", ["Villa de Madrid"]],
            ["prompt on:", ["Spain"]],
        ]);
        if (screenshotDir) {
            await page.screenshot({ path: path.join(screenshotDir, "7-answer-breakdown-open.png"), fullPage: true });
        }
    });
});
