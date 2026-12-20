#!/bin/bash
cd "$(dirname "$0")"
echo "Starting HomeExchange viewer at http://localhost:3011"
node scripts/serve-viewer.mjs
