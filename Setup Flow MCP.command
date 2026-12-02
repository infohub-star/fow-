#!/bin/bash
# One-click setup for flow-mcp on a Mac. Double-click it (if macOS says it can't be opened: right-click → Open).
# It installs flow-mcp into ~/flow-mcp, connects it to Claude Code and the Claude app, opens the Flow sign-in
# window, and can then start Claude Code on the "Think with Claude" storyboard images (stills only, 0 credits).
# It never asks for or types your Google password.

REPO="https://github.com/infohub-star/fow-"
DIR="$HOME/flow-mcp"
say() { printf "\n\033[1;35m▶ %s\033[0m\n" "$1"; }
fail() { printf "\n\033[1;31m✖ %s\033[0m\n\n" "$1"; read -r -p "Press Enter to close."; exit 1; }
has() { command -v "$1" >/dev/null 2>&1; }

say "Checking what's installed"
has node || fail "Node.js is missing. Install Node.js 22 or newer from https://nodejs.org (or: brew install node), then run this again."
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
[ "$NODE_MAJOR" -ge 22 ] || fail "Node.js $NODE_MAJOR is too old: flow-mcp needs 22 or newer. Update it from https://nodejs.org, then run this again."
has git || fail "git is missing. Run: xcode-select --install   (or: brew install git), then run this again."
[ -d "/Applications/Google Chrome.app" ] || [ -d "$HOME/Applications/Google Chrome.app" ] || fail "Google Chrome is missing. Install it from https://www.google.com/chrome, then run this again."
has ffmpeg || echo "  FFmpeg not found: joining clips and narration won't work until you run: brew install ffmpeg"
echo "  Node $(node -v), git, Chrome: OK"

say "Getting flow-mcp into $DIR"
if [ -d "$DIR/.git" ]; then
  CURRENT=$(git -C "$DIR" remote get-url origin 2>/dev/null)
  if [ "$CURRENT" != "$REPO" ] && [ "$CURRENT" != "$REPO.git" ]; then
    OLD="$DIR-old-$(date +%Y%m%d-%H%M%S)"
    echo "  $DIR holds a different copy ($CURRENT). Keeping it as $OLD."
    mv "$DIR" "$OLD" || fail "Could not move the old folder out of the way."
    git clone "$REPO" "$DIR" || fail "Could not download flow-mcp."
  else
    git -C "$DIR" pull --ff-only || fail "Could not update $DIR (do you have local changes there?)."
  fi
elif [ -e "$DIR" ]; then
  OLD="$DIR-old-$(date +%Y%m%d-%H%M%S)"
  echo "  $DIR exists but isn't a git copy. Keeping it as $OLD."
  mv "$DIR" "$OLD" || fail "Could not move the old folder out of the way."
  git clone "$REPO" "$DIR" || fail "Could not download flow-mcp."
else
  git clone "$REPO" "$DIR" || fail "Could not download flow-mcp."
fi
cd "$DIR" || fail "Could not open $DIR."

say "Installing and building (a minute or two)"
npm install --no-fund --no-audit || fail "npm install failed. Scroll up for the reason."
npm run build || fail "The build failed. Scroll up for the reason."

say "Connecting flow-mcp to Claude"
if has claude; then
  claude mcp remove --scope user flow >/dev/null 2>&1
  claude mcp add --scope user flow -- node "$DIR/dist/index.js" && echo "  Claude Code: connected (as \"flow\")"
else
  echo "  Claude Code (the claude command) not found: skipped. The Claude app is set up below."
fi
node scripts/connect-claude-app.mjs

say "Opening the Flow window"
npm run login --silent || fail "Chrome could not be opened."
echo
echo "  In that Chrome window: sign in to Google YOURSELF, then open (or create) a Flow project."
echo "  Leave the window open."
read -r -p "  Press Enter when you're signed in and a Flow project is open… "

if has claude; then
  echo
  read -r -p "Make the 11 'Think with Claude' storyboard images in Flow now? Stills only, 0 credits. [y/N] " GO
  if [[ "$GO" =~ ^[Yy] ]]; then
    say "Starting Claude Code in $DIR"
    exec claude "Read storyboards/RUN-IN-FLOW.md and carry out the instructions below its --- line, using only the flow-mcp tools."
  fi
fi

say "All set"
echo "  flow-mcp is in $DIR and connected."
echo "  To make the storyboard images later: open Claude Code in $DIR and paste storyboards/RUN-IN-FLOW.md (below the line)."
echo "  To use this chat with your computer instead: Claude app → Settings → Claude Code → Remote Control → add $DIR."
read -r -p "Press Enter to close."
