"use strict";

const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { dialogForgeRoot } = require("../tests/dialogforge");


const productRoot = path.resolve(__dirname, "..");
const { dialogAvailability } = require("../package.json").product;
const profile = process.env.DIALOGQCA_TEST_PROFILE || "development";
if (!["development", "release"].includes(profile)) {
    throw new Error(`Unknown DialogQCA test profile: ${profile}`);
}

const readQcaExports = function() {
    const result = spawnSync("Rscript", [
        "--vanilla", "-e", 'writeLines(getNamespaceExports("QCA"))'
    ], { cwd: productRoot, encoding: "utf8" });
    if (result.error) {
        throw result.error;
    }
    if (result.status !== 0) {
        throw new Error(`Could not read installed QCA exports: ${result.stderr.trim()}`);
    }
    return new Set(result.stdout.trim().split(/\r?\n/));
};

const qcaExports = readQcaExports();
const shouldTestDialog = function(dialogId, exportName) {
    if (qcaExports.has(exportName)) {
        return true;
    }
    const message = `Installed QCA does not export ${exportName}().`;
    if (profile === "release" && dialogAvailability[dialogId].release === false) {
        console.log(`Skipping ${dialogId} behavior tests for the release profile. ${message}`);
        return false;
    }
    throw new Error(message);
};

const run = function(command, args, cwd, timeout) {
    const result = spawnSync(command, args, {
        cwd,
        env: process.env,
        stdio: "inherit",
        timeout,
        killSignal: "SIGKILL"
    });

    if (result.error) {
        if (result.error.code === "ETIMEDOUT") {
            throw new Error(`${path.basename(args[0])} did not finish within ${timeout / 1000} seconds.`);
        }
        throw result.error;
    }
    if (result.status !== 0) {
        process.exit(result.status || 1);
    }
};


const testFiss = shouldTestDialog("fiss", "fissChart");
const testInduction = shouldTestDialog("analyticInduction", "analyticInduction");
if (testFiss && process.argv.includes("--with-fiss-commands")) {
    run("R", ["--vanilla", "--slave", "--file=tests/verify-fiss-commands.R"], productRoot);
}

// Always compile and stage current sources; an old dist must not certify a fix.
run(process.execPath, [path.join(dialogForgeRoot, "scripts/build-desktop.js")], dialogForgeRoot);
const runDialogTest = function(script) {
    console.log(`Running ${script}`);
    run(process.execPath, [path.join(productRoot, script)], productRoot, 180000);
};
runDialogTest("tests/electron/verify-DialogQCA-dialog-window.js");
runDialogTest("tests/verify-minimize-dialog.js");
runDialogTest("tests/verify-incoherent-dialog.js");
if (testInduction) {
    runDialogTest("tests/verify-analytic-induction-dialog.js");
}
runDialogTest("tests/verify-venn-dialog.js");
if (testFiss) {
    runDialogTest("tests/verify-fiss-dialog.js");
}
runDialogTest("tests/verify-desktop-dialog-availability.js");
