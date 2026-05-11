#!/usr/bin/env bash
# DSphere CLI installer for macOS / Linux / WSL.
#
# Usage:
#   curl -fsSL https://dsphere.ai/install.sh | bash
#   curl -fsSL https://dsphere.ai/install.sh | bash -s -- --no-setup --dry-run
#
# Flags:
#   --no-setup        Skip running "dsphere setup" after install
#   --dry-run         Print actions without executing
#   --version <tag>   npm version or dist-tag (default: latest)
#   --help            Show this help

set -euo pipefail

VERSION="latest"
NO_SETUP=0
DRY_RUN=0

while [[ $# -gt 0 ]]; do
    case "$1" in
        --version)    VERSION="$2"; shift 2 ;;
        --no-setup)   NO_SETUP=1; shift ;;
        --dry-run)    DRY_RUN=1; shift ;;
        --help|-h)
            sed -n '2,/^$/p' "$0" | sed 's/^# \?//'
            exit 0
            ;;
        *) echo "[dsphere] Unknown flag: $1"; exit 1 ;;
    esac
done

# ── Helpers ──

step()  { printf '\n\033[36m[dsphere]\033[0m %s\n' "$1"; }
ok()    { printf '  \033[32m[OK]\033[0m %s\n' "$1"; }
warn()  { printf '  \033[33m[WARN]\033[0m %s\n' "$1"; }
err()   { printf '  \033[31m[ERROR]\033[0m %s\n' "$1"; }

has_cmd() { command -v "$1" >/dev/null 2>&1; }

node_major() {
    if has_cmd node; then
        node --version 2>/dev/null | sed 's/v\([0-9]*\).*/\1/'
    else
        echo 0
    fi
}

detect_os() {
    case "$(uname -s)" in
        Darwin) echo "macos" ;;
        Linux)  echo "linux" ;;
        *)      echo "unknown" ;;
    esac
}

detect_pkg_manager() {
    if has_cmd apt-get; then echo "apt"
    elif has_cmd dnf;    then echo "dnf"
    elif has_cmd yum;    then echo "yum"
    elif has_cmd pacman; then echo "pacman"
    else echo "unknown"
    fi
}

# ── Node.js install ──

install_node_macos() {
    if has_cmd brew; then
        step "Installing Node.js via Homebrew..."
        if [[ $DRY_RUN -eq 1 ]]; then echo "  [DRY-RUN] brew install node@22"; return 0; fi
        brew install node@22 || brew install node
        return 0
    fi

    step "Homebrew not found. Installing Homebrew first..."
    if [[ $DRY_RUN -eq 1 ]]; then echo "  [DRY-RUN] Install Homebrew + node@22"; return 0; fi
    /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

    # shellcheck disable=SC2016
    if [[ -f /opt/homebrew/bin/brew ]]; then
        eval "$(/opt/homebrew/bin/brew shellenv)"
    elif [[ -f /usr/local/bin/brew ]]; then
        eval "$(/usr/local/bin/brew shellenv)"
    fi

    brew install node@22 || brew install node
}

install_node_linux() {
    local pkg_mgr
    pkg_mgr=$(detect_pkg_manager)

    if [[ "$pkg_mgr" == "apt" ]]; then
        step "Installing Node.js 22 via NodeSource (apt)..."
        if [[ $DRY_RUN -eq 1 ]]; then echo "  [DRY-RUN] NodeSource setup + apt install nodejs"; return 0; fi
        curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
        sudo apt-get install -y nodejs
        return 0
    fi

    if [[ "$pkg_mgr" == "dnf" ]]; then
        step "Installing Node.js 22 via NodeSource (dnf)..."
        if [[ $DRY_RUN -eq 1 ]]; then echo "  [DRY-RUN] NodeSource setup + dnf install nodejs"; return 0; fi
        curl -fsSL https://rpm.nodesource.com/setup_22.x | sudo -E bash -
        sudo dnf install -y nodejs
        return 0
    fi

    if [[ "$pkg_mgr" == "yum" ]]; then
        step "Installing Node.js 22 via NodeSource (yum)..."
        if [[ $DRY_RUN -eq 1 ]]; then echo "  [DRY-RUN] NodeSource setup + yum install nodejs"; return 0; fi
        curl -fsSL https://rpm.nodesource.com/setup_22.x | sudo -E bash -
        sudo yum install -y nodejs
        return 0
    fi

    if [[ "$pkg_mgr" == "pacman" ]]; then
        step "Installing Node.js via pacman..."
        if [[ $DRY_RUN -eq 1 ]]; then echo "  [DRY-RUN] pacman -S nodejs npm"; return 0; fi
        sudo pacman -S --noconfirm nodejs npm
        return 0
    fi

    return 1
}

ensure_node() {
    local major
    major=$(node_major)

    if [[ "$major" -ge 20 ]]; then
        ok "Node.js $(node --version) found."
        return 0
    fi

    local os
    os=$(detect_os)

    case "$os" in
        macos)
            install_node_macos
            ;;
        linux)
            if ! install_node_linux; then
                err "Could not install Node.js automatically."
                echo "  Please install Node.js 20+ from: https://nodejs.org/"
                exit 1
            fi
            ;;
        *)
            err "Unsupported OS. Please install Node.js 20+ manually from: https://nodejs.org/"
            exit 1
            ;;
    esac

    major=$(node_major)
    if [[ "$major" -ge 20 ]]; then
        ok "Node.js $(node --version) installed."
    else
        err "Node.js installation may have succeeded but is not on PATH."
        echo "  Please restart your terminal and re-run this script."
        exit 1
    fi
}

ensure_git() {
    if has_cmd git; then
        ok "$(git --version)"
        return 0
    fi

    local os
    os=$(detect_os)

    step "Git not found. Attempting install..."
    if [[ $DRY_RUN -eq 1 ]]; then echo "  [DRY-RUN] Install git"; return 0; fi

    case "$os" in
        macos) xcode-select --install 2>/dev/null || brew install git ;;
        linux)
            local pkg_mgr
            pkg_mgr=$(detect_pkg_manager)
            case "$pkg_mgr" in
                apt)    sudo apt-get install -y git ;;
                dnf)    sudo dnf install -y git ;;
                yum)    sudo yum install -y git ;;
                pacman) sudo pacman -S --noconfirm git ;;
                *)
                    err "Could not install Git automatically."
                    echo "  Please install Git manually."
                    exit 1
                    ;;
            esac
            ;;
    esac

    if has_cmd git; then
        ok "$(git --version)"
    else
        err "Git installation failed. Please install manually."
        exit 1
    fi
}

install_dsphere() {
    step "Installing dsphere-cli@${VERSION}..."
    if [[ $DRY_RUN -eq 1 ]]; then
        echo "  [DRY-RUN] npm install -g dsphere-cli@${VERSION}"
        return 0
    fi

    if npm install -g "dsphere-cli@${VERSION}"; then
        ok "dsphere-cli installed."
    else
        warn "npm install -g failed. Trying with sudo..."
        if sudo npm install -g "dsphere-cli@${VERSION}"; then
            ok "dsphere-cli installed (with sudo)."
        else
            err "npm install -g failed."
            echo "  If you get EACCES errors, see: https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally"
            exit 1
        fi
    fi
}

install_qmd_dependency() {
    step "Installing QMD dependency (@tobilu/qmd)..."

    local major
    major=$(node_major)
    if [[ "$major" -gt 0 && "$major" -lt 22 ]]; then
        warn "Node.js 22+ is recommended for QMD. Current major version: ${major}"
    fi

    if [[ $DRY_RUN -eq 1 ]]; then
        echo "  [DRY-RUN] npm install -g @tobilu/qmd"
        return 0
    fi

    if npm install -g "@tobilu/qmd"; then
        ok "QMD dependency installed."
        return 0
    fi

    warn "npm install -g @tobilu/qmd failed. Trying with sudo..."
    if sudo npm install -g "@tobilu/qmd"; then
        ok "QMD dependency installed (with sudo)."
        return 0
    fi

    err "Failed to install @tobilu/qmd."
    echo "  If you get EACCES errors, see: https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally"
    exit 1
}

# ── Main ──

echo ""
echo "  DSphere CLI Installer"
echo "  ====================="
echo ""

if [[ $DRY_RUN -eq 1 ]]; then warn "Dry-run mode enabled. No changes will be made."; fi

step "Checking Node.js..."
ensure_node

step "Checking Git..."
ensure_git

install_dsphere
install_qmd_dependency

if ! has_cmd dsphere; then
    warn "'dsphere' not found on PATH after install."
    echo "  You may need to restart your terminal, or add the npm global bin to PATH:"
    echo "    export PATH=\"\$(npm config get prefix)/bin:\$PATH\""
fi

if [[ $NO_SETUP -eq 0 && $DRY_RUN -eq 0 ]]; then
    step "Running dsphere setup..."
    dsphere setup || true
elif [[ $DRY_RUN -eq 1 ]]; then
    echo "  [DRY-RUN] dsphere setup"
else
    warn "Skipping setup (--no-setup). Run 'dsphere setup' manually later."
fi

if [[ $DRY_RUN -eq 0 ]]; then
    step "Running dsphere doctor..."
    dsphere doctor || true
else
    echo "  [DRY-RUN] dsphere doctor"
fi

echo ""
printf '  \033[32mInstallation complete!\033[0m\n'
printf '  Run \033[36mdsphere help\033[0m to get started.\n'
echo ""
