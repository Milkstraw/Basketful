#!/usr/bin/env bash
# The app plus its Netlify functions against the local Supabase stack
# (`npx supabase start` first). Functions run on 9999 and Vite proxies
# /.netlify/functions to them. (`netlify dev` is not used: its proxy applies
# the SPA rewrite in netlify.toml to Vite's module requests.) The
# service-role key is the local stack's demo key, read at startup so it is
# never written to a file.
set -euo pipefail
eval "$(npx supabase status -o env 2>/dev/null | grep -E '^(API_URL|SERVICE_ROLE_KEY)=')"
export SUPABASE_URL="$API_URL" SUPABASE_SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY"
npx -y netlify-cli functions:serve --offline --port 9999 &
trap 'kill $!' EXIT
npm run dev:local
