import { test, expect, Page } from "@playwright/test";
import { startGame, PLAYER_ALICE } from "./game.fixture";

// A short window and big text, so the bonus starts below the fold
async function setUp(page: Page, scrollToBonus: boolean): Promise<void> {
    await page.setViewportSize({ width: 1400, height: 520 });
    await startGame(page);
    await page.evaluate(() => window.scrollTo(0, 0));

    await page.getByRole("menuitem", { name: "Options" }).click();
    await page.getByRole("menuitemcheckbox", { name: "Use buzz menu instead of player pad" }).click();
    if (scrollToBonus) {
        await page.getByRole("menuitem", { name: "View" }).click();
        await page.getByRole("menuitem", { name: "Tossup and bonus" }).click();
        await page.getByRole("menuitemcheckbox", { name: "Scroll to the bonus after a correct buzz" }).click();
    }

    // Push the bonus well down the page
    await page.addStyleTag({ content: ".tossup { padding-bottom: 900px; }" });
}

async function convertTossup(page: Page): Promise<void> {
    await page.locator("[data-index='3']").first().click();
    await page.getByRole("menuitem", { name: new RegExp(PLAYER_ALICE) }).click();
    await page.getByRole("menuitemcheckbox", { name: /Correct/ }).click();
}

const bonusTop = (page: Page) =>
    page.evaluate(() => (document.querySelector("[data-bonus='true']") as HTMLElement).getBoundingClientRect().top);

test.describe("scroll to the bonus", () => {
    test("is off by default", async ({ page }) => {
        await setUp(page, false);
        const before: number = await bonusTop(page);
        expect(before).toBeGreaterThan(520);

        await convertTossup(page);
        await page.waitForTimeout(800);
        expect(await bonusTop(page)).toBeGreaterThan(520);
    });

    test("brings the bonus into view when the tossup is marked correct", async ({ page }) => {
        await setUp(page, true);
        expect(await bonusTop(page)).toBeGreaterThan(520);

        await convertTossup(page);
        await expect.poll(() => bonusTop(page), { timeout: 3000 }).toBeLessThan(400);
    });
});
