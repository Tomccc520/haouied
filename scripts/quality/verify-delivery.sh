#!/usr/bin/env bash
# @copyright Tomda (https://www.tomda.top)
# @copyright UIED技术团队 (https://fsuied.com)
# @author UIED技术团队
# @createDate 2026-12-12
# 只在新临时目录构建、打包和演练。Docker、网络探针均使用替身。
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root"
tmp="$(mktemp -d "${TMPDIR:-/tmp}/hao-delivery.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT
src="$tmp/source"
mkdir -p "$src" "$tmp/bin" "$tmp/unpack"
git ls-files --cached --others --exclude-standard -z |
  while IFS= read -r -d '' file; do
    case "$file" in
      server/frontend/*|server/server/app/public/uploads/*|server/server/exports/*|server/server/config/config.local.js|server/server/config/config.prod.js) continue ;;
      docker/.env.example|frontend/.env.example|server/admin/.env.production.example) ;;
      .env|.env.*|*/.env|*/.env.*|*.license|*.key|*.pem) continue ;;
    esac
    if [[ -f "$file" ]]; then printf '%s\0' "$file"; fi
  done > "$tmp/inputs"
rsync -a --from0 --files-from="$tmp/inputs" ./ "$src/"
cd "$src"
# 复用安装好的依赖。用公开配置样例执行打包前检查，不从开发机复制环境文件。
cp server/server/config/config.prod.example.js server/server/config/config.prod.js
export npm_config_offline=true
ln -s "$root/frontend/node_modules" frontend/node_modules
ln -s "$root/server/admin/node_modules" server/admin/node_modules
(cd server/admin && VITE_APP_BASE_PATH=/admin/ npm run build)
node scripts/check-admin-build-assets.js
(cd frontend && GENERATE_SOURCEMAP=false REACT_APP_API_URL=/api npm run build:plain)
unlink frontend/node_modules
unlink server/admin/node_modules
# 预渲染在独立 Node 进程替换 fetch，绝不读取真实站点数据。
cat > "$tmp/manifest.cjs" <<'JS'
/** 用旧版清单验证 404 的覆盖和正常页面的保留。 */
global.fetch = async () => new Response(JSON.stringify({
  siteInfo: { siteName: '验收站' },
  routes: [{ path: '/404', title: '老标题' }, { path: '/category/design', title: '设计' }],
}));
JS
SEO_SITE_ORIGIN=https://example.test SEO_API_ORIGIN=https://example.test \
  node --require "$tmp/manifest.cjs" frontend/scripts/prerender-seo.js
grep -q 'noindex,nofollow' frontend/build/404/index.html
grep -q '页面不存在 - 验收站' frontend/build/404/index.html
cmp frontend/public/bg.jpg frontend/build/bg.jpg
mkdir -p server/server/app/public/uploads/image server/server/exports
printf private > server/server/app/public/uploads/image/test.jpg
printf private > server/server/exports/report.csv
bash scripts/build-customer-source-package.sh --output "$tmp/out"
bash scripts/build-admin-hotfix-package.sh --output "$tmp/out" --name offline-check
(cd "$tmp/out" && shasum -a 256 -c ./*.sha256)
mkdir -p "$tmp/hotfix"
tar -xzf "$tmp"/out/*-hotfix-offline-check.tgz -C "$tmp/hotfix"
diff -qr server/frontend "$tmp/hotfix/admin"
tar -xzf "$tmp"/out/*-customer-source.tgz -C "$tmp/unpack"
package="$tmp/unpack/uied-nav-$(tr -d '[:space:]' < VERSION)"
test ! -e "$package/server/server/app/public/uploads"
test ! -e "$package/server/server/exports"
test ! -e "$package/server/server/config/config.prod.js"
diff -qr server/frontend "$package/server/frontend"
diff -qr frontend/build "$package/frontend/build"
node "$package/scripts/check-admin-build-assets.js"
test -f "$package/scripts/haouied.mjs"
cmp scripts/website-url.mjs "$package/scripts/website-url.mjs"
node "$package/scripts/haouied.mjs" --help > /dev/null
test -f "$package/server/server/app/util/navigationSchema.js"
test -f "$package/server/server/app/util/websiteTags.js"
diff -qr -x uploads server/server/app "$package/server/server/app"
for sample in docker/.env.example frontend/.env.example server/admin/.env.production.example; do
  cmp "$sample" "$package/$sample"
done

# 只模拟容器信息、重启及健康结果，依赖比较仍执行正式脚本传入的 Node 程序。
cat > "$tmp/bin/docker" <<'SH'
#!/usr/bin/env bash
set -eu
case "$1" in
  info|logs) exit 0 ;;
  inspect)
    case "${3:-}" in
      *Running*) echo true ;;
      *Mounts*) printf 'bind\t%s\t/app\n' "$LOCAL_BACKEND" ;;
      *) echo '{}' ;;
    esac ;;
  exec) cd "$LOCAL_BACKEND"; node -e "${6//\/app\/package.json/.\/package.json}" ;;
  restart) echo restart >> "$LOCAL_BACKEND/../restarts" ;;
  *) exit 90 ;;
esac
SH
cat > "$tmp/bin/curl" <<'SH'
#!/usr/bin/env bash
set -eu
case "$*" in
  *public-status*) exit 0 ;;
  *sitemap.xml*) printf '%s' "$SITEMAP" > "${!#}" ;;
  *) exit 91 ;;
esac
SH
chmod +x "$tmp/bin/docker" "$tmp/bin/curl"
export PATH="$tmp/bin:$PATH"
[[ "$(command -v docker)" == "$tmp/bin/docker" && "$(command -v curl)" == "$tmp/bin/curl" ]]

# 构造旧版文件、上传目录和配置，逐字节验证成功升级与失败回滚。
exercise_upgrade() {
  local dir="$tmp/$1" item
  export LOCAL_BACKEND="$dir/backend" UIED_BACKUP_ROOT="$dir/backups" SITEMAP="$2"
  mkdir -p "$dir/site/web" "$dir/site/admin" "$LOCAL_BACKEND/app" "$LOCAL_BACKEND/config"
  cp "$package/server/server/package.json" "$LOCAL_BACKEND/"
  if [[ "$1" == changed ]]; then printf '{"dependencies":{"old":"1"}}' > "$LOCAL_BACKEND/package.json"; fi
  printf old > "$dir/site/web/index.html"
  printf old > "$dir/site/admin/index.html"
  printf old > "$LOCAL_BACKEND/app/old.js"
  printf old > "$LOCAL_BACKEND/website-shell.html"
  printf keep > "$dir/site/web/.user.ini"
  local keep=(.env config/config.prod.js config/config.local.js licenses/test.license node_modules/test logs/test run/test exports/test.csv app/public/uploads/image/test.jpg)
  for item in "${keep[@]}"; do
    mkdir -p "$LOCAL_BACKEND/$(dirname "$item")"
    printf keep > "$LOCAL_BACKEND/$item"
  done
  cp -R "$LOCAL_BACKEND" "$dir/before"
  if bash "$package/scripts/deploy/docker/upgrade-existing.sh" --domain example.test --site-root "$dir/site"; then
    [[ "$1" == success ]]
    cmp "$dir/site/web/index.html" "$LOCAL_BACKEND/website-shell.html"
    diff -qr -x .user.ini "$dir/site/web" "$package/frontend/build"
    diff -qr "$dir/site/admin" "$package/server/frontend"
    diff -qr -x uploads "$LOCAL_BACKEND/app" "$package/server/server/app"
  elif [[ "$1" == changed ]]; then
    [[ ! -e "$dir/restarts" && ! -e "$dir/site/shared/last-backup-path" ]]
    diff -qr "$dir/before" "$LOCAL_BACKEND"
    [[ "$(cat "$dir/site/web/index.html")" == old && "$(cat "$dir/site/admin/index.html")" == old ]]
  else
    [[ "$1" == rollback && "$(wc -l < "$dir/restarts")" -eq 2 ]]
    diff -qr "$dir/before" "$LOCAL_BACKEND"
    diff -qr -x .user.ini "$dir/site/web" "$(cat "$dir/site/shared/last-backup-path")/web"
    diff -qr "$dir/site/admin" "$(cat "$dir/site/shared/last-backup-path")/admin"
  fi
  [[ "$(cat "$dir/site/web/.user.ini")" == keep ]]
  for item in "${keep[@]}"; do cmp "$dir/before/$item" "$LOCAL_BACKEND/$item"; done
}
exercise_upgrade success '<urlset/>'
exercise_upgrade rollback '<invalid/>'
exercise_upgrade changed '<urlset/>'
echo '通过离线构建、双包校验、升级、故障回滚和运行数据保护检查'
