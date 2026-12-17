import fs from "fs";
import { test, expect, Download, Page } from "@playwright/test";
import { startGame } from "./game.fixture";

const errataText = "The answer line should also accept 'Georgian'.";

// The sample packet has two tossups, so the second one is the last question of the round
async function goToLastQuestion(page: Page): Promise<void> {
    await page.getByRole("button", { name: /Next/ }).click();
    await expect(page.getByRole("button", { name: "Export..." })).toBeVisible();
}

test.describe("errata", () => {
    test("R marks the current question, and the details are added at the end of the round", async ({ page }) => {
        await startGame(page);

        // R only marks the question; nothing opens while the moderator is reading
        await page.keyboard.press("r");
        await expect(page.getByRole("button", { name: /Erratum marked for tossup 1/ })).toBeVisible();
        await expect(page.getByRole("dialog")).toHaveCount(0);

        await goToLastQuestion(page);

        // Finishing the round brings up the review before the export
        await page.getByRole("button", { name: "Export..." }).click();
        await expect(page.getByRole("heading", { name: "Review errata" })).toBeVisible();
        await page.getByLabel("Details for Tossup 1").fill(errataText);
        await page.getByRole("button", { name: "Continue to export" }).click();

        const exportButton = page.getByRole("link", { name: "Export QBJ" });
        await expect(exportButton).toBeVisible();
        await expect(page.getByText(/The 1 errata you noted/)).toBeVisible();

        const downloads: Download[] = [];
        page.on("download", (download) => downloads.push(download));
        await exportButton.click();
        await expect.poll(() => downloads.length).toEqual(2);

        const filenames: string[] = downloads.map((download) => download.suggestedFilename());
        expect(filenames.filter((name) => name.endsWith(".qbj"))).toHaveLength(1);

        const errataDownload = downloads.find((download) => download.suggestedFilename().endsWith("_Errata.json"));
        if (errataDownload == undefined) {
            throw new Error(`No errata file was downloaded; got ${filenames.join(", ")}`);
        }

        const contents = JSON.parse(fs.readFileSync(await errataDownload.path(), "utf-8"));
        expect(contents.type).toEqual("modaq-errata");
        expect(contents.teams).toEqual(["Team Alpha", "Team Beta"]);
        expect(contents.errata).toHaveLength(1);

        const erratum = contents.errata[0];
        expect(erratum.question).toEqual("Tossup 1");
        expect(erratum.questionNumber).toEqual(1);
        expect(erratum.questionType).toEqual("tossup");
        expect(erratum.errata).toEqual(errataText);
        expect(erratum.questionText).toContain("His farewell address");
    });

    test("the flag toggles the mark, and errata can be removed in the review", async ({ page }) => {
        await startGame(page);

        // Clicking the flag twice unmarks the question
        await page.getByRole("button", { name: /Mark an erratum for tossup 1/ }).click();
        await page.getByRole("button", { name: /Erratum marked for tossup 1/ }).click();
        await expect(page.getByRole("button", { name: /Mark an erratum for tossup 1/ })).toBeVisible();

        await page.getByRole("button", { name: /Mark an erratum for bonus 1/ }).click();
        await expect(page.getByRole("button", { name: /Erratum marked for bonus 1/ })).toBeVisible();

        await goToLastQuestion(page);
        await page.getByRole("button", { name: "Export..." }).click();
        await expect(page.getByLabel("Details for Bonus 1")).toBeVisible();
        await expect(page.getByLabel("Details for Tossup 1")).toHaveCount(0);

        await page.getByRole("button", { name: "Erase the erratum for Bonus 1" }).click();
        await expect(page.getByText("No questions are marked as having errata.")).toBeVisible();
        await page.getByRole("button", { name: "Continue to export" }).click();

        // With no errata left, the export is just the QBJ
        await expect(page.getByRole("link", { name: "Export QBJ" })).toBeVisible();
        await expect(page.getByText(/errata you noted/)).toHaveCount(0);
    });

    test("the review goes one question at a time, with highlights, categories, and details", async ({ page }) => {
        await startGame(page);
        await page.getByRole("button", { name: /Mark an erratum for tossup 1/ }).click();
        await goToLastQuestion(page);
        await page.getByRole("button", { name: /Mark an erratum for tossup 2/ }).click();
        await page.getByRole("button", { name: "Export..." }).click();

        // Only the first question is shown, with its full text, and the cursor starts in the details
        await expect(page.getByText("1 of 2")).toBeVisible();
        const firstQuestion = page.getByLabel("The text of Tossup 1");
        await expect(firstQuestion).toContainText("His farewell address warned against the dangers");
        await expect(page.getByLabel("The text of Tossup 2")).toHaveCount(0);
        await expect(page.getByLabel("Details for Tossup 1")).toBeFocused();

        // Selecting from the middle of one word to the middle of another highlights both whole words
        await firstQuestion.getByText("farewell", { exact: true }).hover();
        await page.mouse.down();
        await firstQuestion.getByText("address", { exact: true }).hover();
        await page.mouse.up();
        await expect(page.getByRole("button", { name: 'Remove the highlight "farewell address"' })).toBeVisible();

        // Categories can be combined, and picking one again unpicks it
        await page.getByRole("button", { name: "Factual error" }).click();
        await page.getByRole("button", { name: "Feng shui" }).click();
        await page.getByRole("button", { name: "Grammar" }).click();
        await page.getByRole("button", { name: "Grammar" }).click();
        await expect(page.getByRole("button", { name: "Factual error" })).toHaveAttribute("aria-pressed", "true");
        await expect(page.getByRole("button", { name: "Grammar" })).toHaveAttribute("aria-pressed", "false");

        // Ctrl+Enter moves on while typing the details
        await page.getByLabel("Details for Tossup 1").fill("It was printed in a newspaper.");
        await page.keyboard.press("Control+Enter");
        await expect(page.getByText("2 of 2")).toBeVisible();

        // Double-clicking a word highlights it
        await page.getByLabel("The text of Tossup 2").getByText("structurs", { exact: true }).dblclick();
        await expect(page.getByRole("button", { name: 'Remove the highlight "structurs"' })).toBeVisible();
        await page.getByRole("button", { name: "Grammar" }).click();

        // On the last question, Ctrl+Enter goes on to the export
        await page.getByLabel("Details for Tossup 2").press("Control+Enter");
        const exportButton = page.getByRole("link", { name: "Export QBJ" });
        await expect(exportButton).toBeVisible();

        const downloads: Download[] = [];
        page.on("download", (download) => downloads.push(download));
        await exportButton.click();
        await expect.poll(() => downloads.length).toEqual(2);

        const errataDownload = downloads.find((download) => download.suggestedFilename().endsWith("_Errata.json"));
        if (errataDownload == undefined) {
            throw new Error("No errata file was downloaded");
        }

        const contents = JSON.parse(fs.readFileSync(await errataDownload.path(), "utf-8"));
        expect(contents.errata[0].errata).toEqual("It was printed in a newspaper.");
        expect(contents.errata[0].categories).toEqual(["Factual error", "Feng shui"]);
        expect(contents.errata[0].highlights).toEqual([{ section: "Question", text: "farewell address" }]);
        expect(contents.errata[1].categories).toEqual(["Grammar"]);
        expect(contents.errata[1].highlights).toEqual([{ section: "Question", text: "structurs" }]);
    });

    test("Skip to export goes straight to the export, keeping the marks", async ({ page }) => {
        await startGame(page);
        await page.getByRole("button", { name: /Mark an erratum for tossup 1/ }).click();
        await goToLastQuestion(page);
        await page.getByRole("button", { name: /Mark an erratum for tossup 2/ }).click();
        await page.getByRole("button", { name: "Export..." }).click();

        await expect(page.getByText("1 of 2")).toBeVisible();
        await page.getByRole("button", { name: "Skip to export" }).click();

        await expect(page.getByRole("link", { name: "Export QBJ" })).toBeVisible();
        await expect(page.getByText(/The 2 errata you noted/)).toBeVisible();
    });

    test("without errata, finishing the round goes straight to the export", async ({ page }) => {
        await startGame(page);
        await goToLastQuestion(page);

        await page.getByRole("button", { name: "Export..." }).click();

        await expect(page.getByRole("link", { name: "Export QBJ" })).toBeVisible();
        await expect(page.getByRole("heading", { name: "Review errata" })).toHaveCount(0);
    });
});
