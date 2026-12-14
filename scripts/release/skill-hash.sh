#!/usr/bin/env bash
# Sourced by preflight.sh and postflight.sh: the SHA-256 of a skill package
# archive, read from whichever tool the host has (GNU coreutils on Linux, the
# perl shasum on macOS).

# sha256_hex: prints the SHA-256 of stdin as lowercase hex.
sha256_hex() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum | cut -d' ' -f1
  else
    shasum -a 256 | cut -d' ' -f1
  fi
}
