"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const {
    readDcf,
    writeRPackageManifest
} = require("./generate-r-package-manifest");

const packages = ["admisc", "declared", "DDIwR", "QCA", "statistics", "venn"];

const fetchDescription = async function(name) {
    const sourceRoot = process.env.DIALOGQCA_R_SOURCE_ROOT
        || path.join(os.homedir(), "Lucru", "_R");
    const localPath = path.join(sourceRoot, name, "DESCRIPTION");
    if (fs.existsSync(localPath)) {
        return fs.readFileSync(localPath, "utf8");
    }
    const url = `https://raw.githubusercontent.com/dusadrian/${name}/HEAD/DESCRIPTION`;
    const response = await fetch(url, {
        signal: AbortSignal.timeout(15000)
    });

    if (!response.ok) {
        throw new Error(`${url}: HTTP ${response.status}`);
    }

    return response.text();
};

const checkVersions = async function(manifest, getDescription = fetchDescription) {
    const results = await Promise.all(packages.map(async (name) => {
        let description;
        try {
            description = readDcf(await getDescription(name));
        }
        catch (error) {
            throw new Error(
                `Could not check the development version of ${name}: ${error.message}`
            );
        }

        if (description.Package !== name || !description.Version
            || !/^\d+(?:[.-]\d+)*$/.test(description.Version)) {
            throw new Error(`Invalid development DESCRIPTION for ${name}: expected Package and Version.`);
        }

        const installed = manifest.packages?.[name]?.version;
        if (installed !== description.Version) {
            return `${name}: WebR ${installed || "(missing)"}, development ${description.Version}`;
        }
        return null;
    }));
    const mismatches = results.filter(Boolean);

    if (mismatches.length) {
        throw new Error(
            "WebR package versions do not match the development versions:\n"
            + mismatches.join("\n")
            + "\nUpdate the WebR library assets before building."
        );
    }
};

const main = async function() {
    let result;
    try {
        result = writeRPackageManifest();
    }
    catch (error) {
        throw new Error(
            `Could not regenerate the WebR package manifest: ${error.message}\n`
            + "Ensure library/R contains the WebR data and metadata pair; "
            + "run npm run webr:library to download the release assets."
        );
    }
    await checkVersions(result.manifest);
    console.log("WebR package versions match the development versions (local sources where available).");
};

if (require.main === module) {
    main().catch((error) => {
        console.error(error.message);
        process.exitCode = 1;
    });
}

module.exports = { checkVersions, fetchDescription };
