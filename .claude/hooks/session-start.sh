#!/bin/bash
# Cloud sessions start without node_modules; install them so the push gate
# (lint, typecheck, test) runs without a setup detour. A SessionStart hook's
# stdout is added to the agent's context, so npm's output is discarded and
# only errors reach stderr.
set -euo pipefail

if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "$CLAUDE_PROJECT_DIR"
npm install --no-audit --no-fund --loglevel=error > /dev/null
