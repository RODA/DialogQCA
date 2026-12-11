"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { dialogForgeRoot: forge } = require("./dialogforge");
const { chromium, _electron } = require(path.join(forge, "node_modules/playwright"));
const { expect } = require(path.join(forge, "node_modules/playwright/test"));
const { runConsoleCommand } = require(path.join(forge, "tests/support/console-interactions"));
const { openMenuItem } = require(path.join(forge, "tests/support/menu-interactions"));
const { productLaunchArgs, findMainWindowPage, closeTestApplication } = require(path.join(forge, "tests/electron/product-launch"));
const product = path.resolve(__dirname, "..");

async function verify(page, openDialog) {
    await page.getByText("To cite package QCA in publications, please use:", { exact: false }).waitFor();
    await runConsoleCommand(page, "data(LF)");
    await runConsoleCommand(page, 'ttLF <- truthTable(LF, SURV, incl.cut = 0.8, show.cases = TRUE, sort.by = "incl")');
    console.log("Opening Minimize with the original truth table.");
    let dialog = await openDialog();
    const field = name => dialog.locator(`[data-control-name="${name}"] textarea`);
    const checkbox = name => dialog.locator(`[data-control-name="${name}"] [role="checkbox"]`);
    const control = name => dialog.locator(`[data-control-name="${name}"]`);
    const items = name => control(name).locator(".container-item");
    const syntax = expected => expect.poll(async () => {
        const actual = await page.locator("#command").getAttribute("data-console-syntax-value");
        return actual?.replace(/\s+/g, " ").trim();
    }).toBe(expected);
    async function verifyOptions(cuts, flags, outcome, conditions) {
        for (const [index, name] of ["incl_1", "incl_0", "pri_cut", "n_cut"].entries()) {
            assert.equal(await field(name).inputValue(), cuts[index], name);
            assert(await field(name).isDisabled() || await field(name).getAttribute("readonly") !== null, name);
        }
        for (const [index, name] of ["neg_out", "show_cases", "checkbox1"].entries()) {
            assert.equal(await checkbox(name).getAttribute("aria-checked"), String(flags[index]), name);
        }
        assert.deepEqual(await items("c_outcome").allTextContents(), outcome);
        assert.deepEqual(await items("c_conditions").allTextContents(), conditions);
    }

    const allConditions = ["DEV", "URB", "LIT", "IND", "STB"];
    await syntax("minimize( ttLF )");
    await verifyOptions(["0.8", "", "0", "1"], [false, true, false], ["SURV"], allConditions);

    const remainder = control("choice1").getByText("?", { exact: true });
    const expectations = field("input4");
    async function checkDepths(piEnabled, solEnabled, piValue, solValue) {
        for (const [name, enabled, value] of [
            ["pi_depth", piEnabled, piValue], ["sol_depth", solEnabled, solValue]
        ]) {
            assert.equal(await control(name).getAttribute("data-is-enabled"), String(enabled), name);
            assert.equal(await control(name).locator(".counter-value").innerText(), String(value), name);
        }
    }
    await checkDepths(false, false, 0, 0);
    await remainder.click();
    await syntax('minimize( ttLF, include = "?" )');
    await checkDepths(true, false, 0, 0);
    assert(await expectations.isVisible() && await expectations.isEditable());
    await expectations.fill("DEV");
    await expectations.press("Tab");
    await syntax('minimize( ttLF, include = "?", dir.exp = "DEV" )');
    await control("pi_depth").locator(".counter-arrow.up").click();
    await syntax('minimize( ttLF, include = "?", dir.exp = "DEV", pi.depth = 1 )');
    const solConsistency = field("input2");
    await solConsistency.fill("0.8");
    await solConsistency.press("Tab");
    await checkDepths(true, true, 1, 0);
    await control("sol_depth").locator(".counter-arrow.up").click();
    await syntax('minimize( ttLF, include = "?", dir.exp = "DEV", pi.depth = 1, sol.cons = 0.8, sol.depth = 1 )');
    await solConsistency.fill("0");
    await solConsistency.press("Tab");
    await syntax('minimize( ttLF, include = "?", dir.exp = "DEV", pi.depth = 1 )');
    await checkDepths(true, false, 1, 1);
    await solConsistency.fill("1");
    await solConsistency.press("Tab");
    await syntax('minimize( ttLF, include = "?", dir.exp = "DEV", pi.depth = 1, sol.cons = 1, sol.depth = 1 )');
    await remainder.click();
    await syntax("minimize( ttLF, sol.cons = 1 )");
    await checkDepths(false, false, 1, 1);
    await solConsistency.fill("");
    await solConsistency.press("Tab");
    await syntax("minimize( ttLF )");
    assert.equal(await expectations.isEditable(), false);

    if (!process.argv.includes("--web")) {
        // The native console can replace the object while its dialog stays open.
        console.log("Replacing the truth table while Minimize is open.");
        await runConsoleCommand(page, 'ttLF <- truthTable(LF, "~SURV", incl.cut = 0.85)');
        await items("c_outcome").filter({ hasText: "~SURV" }).waitFor();
        await verifyOptions(["0.85", "", "0", "1"], [false, false, false], ["~SURV"], allConditions);
        await runConsoleCommand(page, 'ttLF <- truthTable(LF, SURV, incl.cut = 0.8, show.cases = TRUE, sort.by = "incl")');
        await items("c_outcome").filter({ hasText: /^SURV$/ }).waitFor();
        await verifyOptions(["0.8", "", "0", "1"], [false, true, false], ["SURV"], allConditions);
    }
    await control("b_run").click();

    // A different table has two inclusion thresholds, fewer conditions and opposite flags.
    await runConsoleCommand(page, 'ttOther <- truthTable(LF, SURV, conditions = "IND, DEV", neg.out = TRUE, incl.cut = c(0.9, 0.6), pri.cut = 0.2, n.cut = 2, use.letters = 1)');
    dialog = await openDialog();
    await control("b_reset").click();
    await items("c_datasets").filter({ hasText: "ttOther" }).waitFor();
    await syntax("minimize( <tt> )");
    await checkDepths(false, false, 0, 0);
    await verifyOptions(["", "", "", ""], [false, false, false], [], []);
    await items("c_datasets").filter({ hasText: "ttOther" }).locator(".container-text").click();
    await syntax("minimize( ttOther )");
    await verifyOptions(["0.9", "0.6", "0.2", "2"], [true, false, true], ["SURV"], ["IND", "DEV"]);

    await control("r_dataset").locator('[role="radio"]').click();
    await items("c_datasets").filter({ hasText: /^LF$/ }).waitFor();
    await field("incl_0").fill("0.5");
    await checkbox("show_cases").click();
    await control("r_truthtable").locator('[role="radio"]').click();
    await items("c_datasets").filter({ hasText: "ttLF" }).locator(".container-text").click();
    await syntax("minimize( ttLF )");
    await verifyOptions(["0.8", "", "0", "1"], [false, true, false], ["SURV"], allConditions);
    await control("r_dataset").locator('[role="radio"]').click();
    assert.equal(await field("incl_0").inputValue(), "0.5");
    assert.equal(await checkbox("show_cases").getAttribute("aria-checked"), "true");
    await page.waitForFunction(() => {
        const command = document.querySelector("#command")?.dataset.consoleSyntaxValue || "";
        return command.includes("LF,") && command.includes('incl.cut = "1, 0.5"')
            && command.includes("show.cases = TRUE");
    });

    await control("r_truthtable").locator('[role="radio"]').click();
    await items("c_datasets").filter({ hasText: "ttLF" }).locator(".container-text").click();
    await checkbox("assign").click();
    await field("object_name").fill("dialogSolution");
    await field("object_name").press("Tab");
    await syntax("dialogSolution <- minimize( ttLF )");
    await control("b_run").click();
    await runConsoleCommand(page, 'stopifnot(identical(dialogSolution$solution, minimize(ttLF)$solution), identical(dialogSolution$tt$options, ttLF$options)); cat("MINIMIZE_VERIFIED", "\\n")');
    await page.getByText("MINIMIZE_VERIFIED", { exact: true }).waitFor();
}

async function main() {
    let app, browser, server;
    try {
        if (process.argv.includes("--web")) {
            process.env.DIALOGFORGE_DIST_DIR = path.join(product, "dist/web");
            process.env.DIALOGFORGE_SOURCE_ROOT = forge;
            server = require(path.join(product, "dist/web/scripts/web-product-dev-server.js"))
                .createWebProductDevServer({ productPath: product });
            await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
            browser = await chromium.launch();
            const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
            await page.goto(`http://127.0.0.1:${server.address().port}/`);
            await page.waitForFunction(() => window.dialogForgeWebConsole?.session?.getSessionPhase?.() === "ready", null, { timeout: 90000 });
            await verify(page, async () => {
                await openMenuItem(page, "Minimize");
                return page.frameLocator('.dialogforge-web-dialog-layer[data-dialog-id="minimize"] iframe');
            });
        } else {
            process.chdir(forge);
            process.env.DIALOGFORGE_ELECTRON_PRODUCT_PATH = product;
            app = await _electron.launch({
                executablePath: require(path.join(forge, "node_modules/electron")),
                args: productLaunchArgs(path.join(forge, "dist/scripts/electron-main.js")),
                cwd: forge,
                env: { ...process.env, DIALOGFORGE_TEST_USER_DATA_PATH: fs.mkdtempSync(path.join(os.tmpdir(), "minimize-")) }
            });
            const page = await findMainWindowPage(app);
            await verify(page, async () => {
                const opened = app.waitForEvent("window", { timeout: 30000 });
                await app.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById("QcaMinimize").click());
                return await opened;
            });
        }
        console.log("PASS Minimize displays the selected truth table options and runs the matching R command.");
    } finally {
        if (browser) await browser.close();
        if (app) await closeTestApplication(app, 10000);
        if (server) await new Promise(resolve => server.close(resolve));
    }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
