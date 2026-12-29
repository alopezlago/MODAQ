import path from "path";
import fs from "fs";
import os from "os";
import { test, expect, Page } from "@playwright/test";
import { openNewGameDialog, PLAYER_ALICE, PLAYER_BOB, TEAM_ALPHA, TEAM_BETA } from "./game.fixture";

const packetPath = path.join(os.tmpdir(), "modaq-repeat-guides-packet.json");
const screenshotDir: string | undefined = process.env.REPEAT_GUIDES_SCREENSHOTS;

test.beforeAll(() => {
    fs.writeFileSync(
        packetPath,
        JSON.stringify({
            name: "Repeat Guides Packet",
            tossups: [
                {
                    question:
                        "Xenakis (“zeh-NOCK-iss”) designed this building. When Xenakis left, (*) Varèse filled it. For 10 points, name it.",
                    answer: "<b><u>Philips Pavilion</u></b>",
                },
            ],
            bonuses: [
                {
                    leadin:
                        "Answer these about Johann Wolfgang von Goethe (“YO-hahn VOLF-gahng fun GUR-tuh”), for 10 points each:",
                    parts: ["Goethe wrote this play.", "Goethe’s hero in this novel loves Lotte."],
                    answers: ["<b><u>Faust</u></b>", "<b><u>Werther</u></b>"],
                    values: [10, 10],
                },
            ],
        })
    );
});

async function startGame(page: Page): Promise<void> {
    await page.setViewportSize({ width: 1400, height: 900 });
    await page.goto("/");
    await openNewGameDialog(page);
    await page.getByLabel("First team").fill(TEAM_ALPHA);
    await page.getByLabel("Name").nth(0).fill(PLAYER_ALICE);
    await page.getByLabel("Second team").fill(TEAM_BETA);
    await page.getByLabel("Name").nth(4).fill(PLAYER_BOB);
    await page.locator('input[type="file"][accept*="application/json"]').setInputFiles(packetPath);
    await page.getByText('Packet "Repeat Guides Packet" loaded.').waitFor({ state: "visible" });
    await page.getByRole("button", { name: "Start" }).click();
    await page.locator(".tossup").first().waitFor({ state: "visible" });
}

const textOf = async (page: Page, selector: string): Promise<string> =>
    ((await page.locator(selector).first().textContent()) ?? "").replace(/\s+/g, " ");

test("A guide shows on every mention, and the View menu turns that off", async ({ page }) => {
    await startGame(page);
    expect(await textOf(page, ".bonus-part-1")).toContain("Goethe (“GUR-tuh”) wrote this play.");
    expect(await textOf(page, ".bonus-part-2")).toContain("Goethe’s (“GUR-tuh”) hero");
    expect(await textOf(page, ".tossup")).toContain("When Xenakis (“zeh-NOCK-iss”) left,");
    // Word numbers, where buzzes go, don't count the guide: Xenakis designed this building. When Xenakis left,
    await expect(page.locator('.tossup [data-index="6"]')).toHaveText("left,");
    if (screenshotDir) {
        await page.screenshot({ path: path.join(screenshotDir, "desktop.png") });
    }

    await page.getByRole("menuitem", { name: "View" }).click();
    await page.getByRole("menuitem", { name: "Pronunciation guides" }).click();
    await page.getByRole("menuitemcheckbox", { name: "Repeat guides on every mention" }).click();
    await expect(page.locator(".bonus-part-1")).not.toContainText("GUR-tuh");
    expect(await textOf(page, ".bonus-part-1")).toContain("Goethe wrote this play.");
    expect(await textOf(page, ".tossup")).toContain("When Xenakis left,");
    await expect(page.locator('.tossup [data-index="6"]')).toHaveText("left,");
});

test("The phone view repeats them too, above the words, and has its own switch", async ({ page }) => {
    await startGame(page);
    await page.setViewportSize({ width: 390, height: 664 });
    const phone = page.locator("[data-phone-view]");
    await expect(phone).toBeVisible();
    // Taps right after the screen changes are ignored
    await page.waitForTimeout(400);
    expect(await textOf(page, ".mq-ph-words")).toContain("When Xenakis (“zeh-NOCK-iss”) left,");

    await phone.getByRole("button", { name: "Score and game menu" }).click();
    await page.getByRole("radio", { name: "Above" }).click();
    await page.keyboard.press("Escape");
    await expect(page.locator(".mq-ph-words .mq-ph-guide")).toHaveCount(2);

    await phone.getByRole("button", { name: "Score and game menu" }).click();
    await page.getByRole("switch", { name: /Repeat guides/ }).click();
    await page.keyboard.press("Escape");
    await expect(page.locator(".mq-ph-words .mq-ph-guide")).toHaveCount(1);
    await phone.getByRole("button", { name: "Score and game menu" }).click();
    await page.getByRole("switch", { name: /Repeat guides/ }).click();
    if (screenshotDir) {
        await page.screenshot({ path: path.join(screenshotDir, "phone-menu.png") });
    }
    await page.keyboard.press("Escape");

    await page.locator('[data-mark="3"]').click();
    await page.waitForTimeout(400);
    await phone.getByRole("button", { name: PLAYER_ALICE }).first().click();
    await page.waitForTimeout(400);
    await phone
        .getByRole("button", { name: /^Correct/ })
        .first()
        .click();
    await expect(page.locator('[data-part="0"] .mq-ph-guide')).toHaveText("GUR·tuh");
    await expect(page.locator('[data-part="1"] .mq-ph-guide')).toHaveText("GUR·tuh");
    if (screenshotDir) {
        await page.screenshot({ path: path.join(screenshotDir, "phone-bonus.png") });
    }
});
