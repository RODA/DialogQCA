#!/usr/bin/env bash
set -euo pipefail

r_version=4.6.1
r_package="$RUNNER_TEMP/R-${r_version}-x86_64.pkg"
r_bin=/Library/Frameworks/R.framework/Resources/bin
r_library="$RUNNER_TEMP/Library"

# The packaged tests use the signed R framework and binary R packages.
curl --fail --silent --show-error --location --retry 3 --connect-timeout 15 --max-time 90 \
  "https://cran.r-project.org/bin/macosx/big-sur-x86_64/base/R-${r_version}-x86_64.pkg" \
  --output "$r_package"
pkgutil --check-signature "$r_package"
sudo installer -pkg "$r_package" -target /

"$r_bin/Rscript" --vanilla -e 'stopifnot(as.character(getRversion()) == commandArgs(TRUE)[1], R.version$arch == "x86_64")' "$r_version"
mkdir -p "$r_library"
printf '%s\n' "$r_bin" >> "$GITHUB_PATH"
printf 'DIALOGFORGE_R_BINARY=%s/R\nR_LIBS_USER=%s\n' "$r_bin" "$r_library" >> "$GITHUB_ENV"
