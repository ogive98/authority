#!/bin/bash

# Build script for AUTHORITY Desktop pack
# Run from apps/electron directory

set -e

ROOT="../.."
APPS="$ROOT/apps"

echo ""
echo "🏗️  Building AUTHORITY Desktop Pack"
echo ""

# 1. Build API
echo "📦 [1/4] Building API..."
cd "$APPS/api"
npm run build
cd - > /dev/null

# 2. Build Web (Next.js standalone)
echo ""
echo " [2/4] Building Web..."
cd "$APPS/web"

# Temporarily add standalone output
if ! grep -q "output:" next.config.ts; then
  sed -i 's/const nextConfig: NextConfig = {/const nextConfig: NextConfig = {\n  output: '\''standalone'\'',/' next.config.ts
  WEB_MODIFIED=1
else
  WEB_MODIFIED=0
fi

npm run build

# Restore original config
if [ "$WEB_MODIFIED" = "1" ]; then
  sed -i "/output: 'standalone',/d" next.config.ts
fi

cd - > /dev/null

# 3. Build Portal
echo ""
echo " [3/4] Building Portal..."
cd "$APPS/portal-pwa"
npm run build
cd - > /dev/null

# 4. Build X
echo ""
echo "📦 [4/4] Building X..."
cd "$APPS/authority-x"
npm run build
cd - > /dev/null

# 5. Copy builds to electron resources
echo ""
echo "📦 Copying builds to Electron resources..."
ELECTRON_DIR="$APPS/electron"
RESOURCES_DIR="$ELECTRON_DIR/resources"
mkdir -p "$RESOURCES_DIR"

# Copy API dist
if [ -d "$APPS/api/dist" ]; then
  cp -r "$APPS/api/dist" "$RESOURCES_DIR/api"
  echo "  ✓ API dist copied"
fi

# Copy Web standalone
if [ -d "$APPS/web/.next/standalone" ]; then
  cp -r "$APPS/web/.next/standalone" "$RESOURCES_DIR/web"
  if [ -d "$APPS/web/.next/static" ]; then
    mkdir -p "$RESOURCES_DIR/web/.next"
    cp -r "$APPS/web/.next/static" "$RESOURCES_DIR/web/.next/static"
  fi
  echo "  ✓ Web standalone copied"
fi

# Copy Portal out
if [ -d "$APPS/portal-pwa/out" ]; then
  cp -r "$APPS/portal-pwa/out" "$RESOURCES_DIR/portal"
  echo "  ✓ Portal out copied"
fi

# Copy X dist
if [ -d "$APPS/authority-x/dist" ]; then
  cp -r "$APPS/authority-x/dist" "$RESOURCES_DIR/x"
  echo "  ✓ X dist copied"
fi

echo ""
echo "✅ Build complete!"
echo "Resources in: $RESOURCES_DIR"
