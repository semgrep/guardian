#!/bin/sh
# Binary-only mfw install: download the pinned version for this platform, check it
# against the pinned SHA-256, install it to ~/.local/bin/mfw, and STOP — it does
# NOT run `mfw fixup`; the skill asks first and drives fixup itself.
#
# Pinned rather than resolved from the dist host's version and checksum files:
# those are served by the same host as the binary, so they cannot vouch for it.
set -eu

DIST_URL=https://semgrep.dev/dist/mfw
VERSION=0.10.2
INSTALL_DIR="${MFW_INSTALL_DIR:-$HOME/.local/bin}"

tmp=""
cleanup() { if [ -n "$tmp" ]; then rm -rf "$tmp"; fi; }
trap cleanup EXIT

err() {
	echo "mfw-install: $*" >&2
	exit 1
}

os="$(uname -s)"
arch="$(uname -m)"
case "$os" in
Linux)
	case "$arch" in
	x86_64 | amd64)
		platform_tag="linux_x86_64"
		sha256=4db0fe3b80ace3b7db161dca7549dad3fedab5dc7060483f1243ab887963f2a6
		;;
	aarch64 | arm64)
		platform_tag="linux_aarch64"
		sha256=07a5f4145a5aec771cadbdca207c16e8073d3ade15949da0b765b3fa7460a5f1
		;;
	*) err "unsupported Linux architecture: $arch" ;;
	esac
	;;
Darwin)
	case "$arch" in
	arm64 | aarch64)
		platform_tag="macosx_11_0_arm64"
		sha256=a7584bd4784525a5b08176aa5deb14f6fc4169ae58050e0b6aad756b34bcd564
		;;
	x86_64) err "no x86_64 macOS build is published; mfw requires Apple silicon" ;;
	*) err "unsupported macOS architecture: $arch" ;;
	esac
	;;
*) err "unsupported OS: $os (the installer supports Linux x86_64/aarch64 and Apple-silicon macOS)" ;;
esac

if command -v curl >/dev/null 2>&1; then
	download() { curl -qfsSL --max-redirs 0 "$1" -o "$2"; }
elif command -v wget >/dev/null 2>&1; then
	download() { wget --max-redirect=0 -qO "$2" "$1"; }
else
	err "need curl or wget to download mfw"
fi

asset="mfw-$VERSION-$platform_tag"

sha256_of() {
	if [ "$os" = "Darwin" ]; then
		shasum -a 256 "$1" | awk '{print $1}'
	else
		sha256sum "$1" | awk '{print $1}'
	fi
}

if [ -e "$INSTALL_DIR/mfw" ]; then
	if [ "$(sha256_of "$INSTALL_DIR/mfw")" = "$sha256" ]; then
		echo "mfw $VERSION already installed at $INSTALL_DIR/mfw and matches the pinned SHA-256 (no fixup run)"
		exit 0
	fi
	if [ "${1:-}" != "--replace" ]; then
		echo "$INSTALL_DIR/mfw is not the pinned mfw $VERSION (SHA-256 differs); rerun with --replace to replace it" >&2
		exit 3
	fi
fi

tmp="$(mktemp -d)"
download "$DIST_URL/$asset" "$tmp/$asset"
printf '%s  %s\n' "$sha256" "$asset" >"$tmp/expected.sha256"
(
	cd "$tmp"
	if [ "$os" = "Darwin" ]; then
		shasum -a 256 -c expected.sha256
	else
		sha256sum -c expected.sha256
	fi
) || err "checksum verification failed for $asset"

mkdir -p "$INSTALL_DIR"
mv "$tmp/$asset" "$INSTALL_DIR/mfw"
chmod +x "$INSTALL_DIR/mfw"
echo "installed mfw $VERSION to $INSTALL_DIR/mfw (no fixup run)"

case ":$PATH:" in
*":$INSTALL_DIR:"*) ;;
*) echo "note: $INSTALL_DIR is not on your PATH yet" ;;
esac
