#!/bin/bash
# @copyright Tomda (https://www.tomda.top)
# @copyright UIED技术团队 (https://fsuied.com)
# @author UIED技术团队
# @createDate 2026-06-09

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
VERSION_FILE="$ROOT_DIR/VERSION"
DEFAULT_VERSION="$(tr -d '[:space:]' < "$VERSION_FILE")"
VERSION="${UIED_RELEASE_VERSION:-$DEFAULT_VERSION}"
OUTPUT_DIR="${UIED_RELEASE_OUTPUT_DIR:-$ROOT_DIR/release/客户部署包}"
OUTPUT_DIR_EXPLICIT=0
PACKAGE_ROOT="uied-nav-${VERSION}"
PACKAGE_KIND="customer-source"
NO_LICENSE_MODE=0
WORK_DIR="$OUTPUT_DIR/.package-work"
STAGE_DIR="$WORK_DIR/$PACKAGE_ROOT"
PACKAGE_FILE="$OUTPUT_DIR/uied-nav-${VERSION}-customer-source.tgz"
SHA_FILE="$PACKAGE_FILE.sha256"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m'

# 输出信息日志。
log_info() {
  echo -e "${CYAN}[INFO]${NC} $1"
}

# 输出成功日志。
log_ok() {
  echo -e "${GREEN}[OK]${NC} $1"
}

# 输出警告日志。
log_warn() {
  echo -e "${YELLOW}[WARN]${NC} $1"
}

# 输出错误日志。
log_err() {
  echo -e "${RED}[ERR]${NC} $1"
}

# 打印脚本帮助。
print_help() {
  cat <<EOF
UIED-NAV 客户源码包构建脚本

用法:
  ./scripts/build-customer-source-package.sh [选项]

选项:
  --version 1.1.4       显式确认版本号，必须与根目录 VERSION 一致
  --output /abs/path    指定输出目录，默认 release/客户部署包
  --no-license          生成免授权源码包，默认使用 Free 能力集且不要求激活
  -h, --help            显示帮助

说明:
  - 会排除 node_modules、release、.git、根目录 data、运行时导出数据、本地授权文件、实际环境配置、密钥、日志和本地数据库备份。
  - 保留公开的环境配置示例，生成 .tgz 与 .sha256，并检查归档内容。
EOF
}

# 解析命令行参数。
parse_args() {
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --version)
        VERSION="${2:-$VERSION}"
        PACKAGE_ROOT="uied-nav-${VERSION}"
        if [[ "$OUTPUT_DIR_EXPLICIT" -eq 0 ]]; then
          OUTPUT_DIR="${UIED_RELEASE_OUTPUT_DIR:-$ROOT_DIR/release/客户部署包}"
        fi
        WORK_DIR="$OUTPUT_DIR/.package-work"
        STAGE_DIR="$WORK_DIR/$PACKAGE_ROOT"
        PACKAGE_FILE="$OUTPUT_DIR/uied-nav-${VERSION}-customer-source.tgz"
        SHA_FILE="$PACKAGE_FILE.sha256"
        shift 2
        ;;
      --output)
        OUTPUT_DIR="${2:-$OUTPUT_DIR}"
        OUTPUT_DIR_EXPLICIT=1
        WORK_DIR="$OUTPUT_DIR/.package-work"
        STAGE_DIR="$WORK_DIR/$PACKAGE_ROOT"
        PACKAGE_FILE="$OUTPUT_DIR/uied-nav-${VERSION}-customer-source.tgz"
        SHA_FILE="$PACKAGE_FILE.sha256"
        shift 2
        ;;
      --no-license)
        NO_LICENSE_MODE=1
        PACKAGE_KIND="unlicensed-source"
        shift
        ;;
      -h|--help)
        print_help
        exit 0
        ;;
      *)
        log_err "未知参数: $1"
        print_help
        exit 1
        ;;
    esac
  done
  PACKAGE_FILE="$OUTPUT_DIR/uied-nav-${VERSION}-${PACKAGE_KIND}.tgz"
  SHA_FILE="$PACKAGE_FILE.sha256"
}

# 清理本次构建临时目录，限定在输出目录内，避免误删项目文件。
cleanup_workdir() {
  if [[ -n "${WORK_DIR:-}" && "$WORK_DIR" == "$OUTPUT_DIR/.package-work" && -d "$WORK_DIR" ]]; then
    rm -rf "$WORK_DIR"
  fi
}

# 检查基础命令是否可用。
check_dependencies() {
  for cmd in node rsync tar shasum; do
    if ! command -v "$cmd" >/dev/null 2>&1; then
      log_err "缺少命令: $cmd"
      exit 1
    fi
  done
}

# 校验包名版本与当前源码版本一致，防止仅改压缩包名称造成版本串线。
validate_release_version() {
  if [[ ! "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z.-]+)?$ ]]; then
    log_err "非法版本号: $VERSION"
    exit 1
  fi
  if [[ "$VERSION" != "$DEFAULT_VERSION" ]]; then
    log_err "指定版本 $VERSION 与当前源码 VERSION=$DEFAULT_VERSION 不一致，已停止打包。"
    exit 1
  fi
}

# 执行发布体检，任何版本、构建产物或交付边界失败项都会阻止打包。
run_release_preflight() {
  log_info "执行 UIED-NAV ${VERSION} 发布体检"
  if ! node "$ROOT_DIR/scripts/release-doctor.js" --json-only >/dev/null; then
    log_err "发布体检未通过，请先修复 fail 项。"
    exit 1
  fi
  log_ok "发布体检通过"
}

# 复制源码到 staging 目录，并排除客户包不应该携带的本地文件。
sync_source_to_stage() {
  mkdir -p "$STAGE_DIR"
  log_info "同步源码到 staging: $STAGE_DIR"
  rsync -a --delete \
    --exclude '.git/' \
    --exclude '.DS_Store' \
    --exclude '._*' \
    --exclude '__MACOSX/' \
    --exclude '.AppleDouble/' \
    --exclude '.LSOverride' \
    --exclude '.agents/' \
    --exclude '.claude/' \
    --exclude '.codex/' \
    --exclude '.codebuddy/' \
    --exclude '.cursor/' \
    --exclude '.kiro/' \
    --exclude '.playwright-cli/' \
    --exclude '.trae/' \
    --exclude '.windsurf/' \
    --exclude '.vscode/' \
    --exclude '.workbuddy/' \
    --exclude '项目检查报告-*.md' \
    --exclude 'node_modules/' \
    --exclude '*/node_modules/' \
    --exclude 'release/' \
    --exclude 'output/' \
    --exclude '/data/' \
    --exclude 'coverage/' \
    --exclude 'test-results/' \
    --exclude 'frontend/test-results/' \
    --exclude '/server/admin/dist/' \
    --exclude 'server/licenses/' \
    --exclude 'server/server/licenses/' \
    --exclude 'server/license' \
    --exclude 'server/server/license' \
    --exclude 'license/' \
    --exclude 'licenses/' \
    --exclude '*.license' \
    --include '/docker/.env.example' \
    --include '/frontend/.env.example' \
    --include '/server/admin/.env.production.example' \
    --exclude '.env' \
    --exclude '.env.*' \
    --exclude 'server/server/config/config.local.js' \
    --exclude 'server/server/config/config.prod.js' \
    --exclude '*.pem' \
    --exclude '*.key' \
    --exclude '*.log' \
    --exclude 'server/server/run/' \
    --exclude 'server/server/logs/' \
    --exclude '/server/server/app/public/uploads/' \
    --exclude '/server/server/exports/' \
    --exclude 'server/server/typings/' \
    --exclude 'docs/API/reports/*.json' \
    --exclude 'docs/API/1.0.7版本客户安装部署指引-2026-03-17.md' \
    --exclude 'docs/部署文档/生产部署SOP-hao.uied.cn.md' \
    --exclude 'uied_nav_prod_*.sql' \
    --exclude 'uied_ainav_*.sql' \
    --exclude 'uied_nav_mysql56_compatible_*.sql' \
    --exclude '*_mysql_data_*.sql' \
    --exclude '*mysql_backup*.sql' \
    --exclude '*backup*.sql' \
    --exclude '*dump*.sql' \
    --exclude '*.sql.gz' \
    --exclude 'tmp.*.spec.js' \
    "$ROOT_DIR/" "$STAGE_DIR/"
}

# 清理 staging 中的 macOS 扩展属性，避免 Linux 解压时出现 LIBARCHIVE.xattr 警告。
strip_macos_metadata_from_stage() {
  if command -v xattr >/dev/null 2>&1; then
    xattr -cr "$STAGE_DIR"
  fi
}

# 将免授权发行包的部署模板切换为 Free 免激活模式，不改变商业版默认模板。
configure_no_license_stage() {
  if [[ "$NO_LICENSE_MODE" -ne 1 ]]; then return; fi
  local env_file
  for env_file in \
    "$STAGE_DIR/docker/uied-api.env.example" \
    "$STAGE_DIR/scripts/deploy/baota/uied-api.env.example"; do
    if [[ -f "$env_file" ]]; then
      sed -i.bak 's/^UIED_REQUIRE_PAID_LICENSE_ACTIVATION=true$/UIED_REQUIRE_PAID_LICENSE_ACTIVATION=false/' "$env_file"
      rm -f "$env_file.bak"
    fi
  done
}

# 写入客户包清单，方便客户和交付人员核对。
write_package_manifest() {
  local package_title package_note
  if [[ "$NO_LICENSE_MODE" -eq 1 ]]; then
    package_title="免授权客户源码包"
    package_note="- 运行模式：Free，无需授权码、授权文件或远程激活"
  else
    package_title="客户源码包"
    package_note="- 包类型：customer-source"
  fi
  cat > "$STAGE_DIR/RELEASE-PACKAGE.md" <<EOF
# UIED-NAV ${VERSION} ${package_title}

- 生成时间：$(date '+%Y-%m-%d %H:%M:%S')
- ${package_note#- }
- 默认排除：node_modules、release、.git、根目录 data、运行时导出数据、本地授权文件、.env、密钥、日志、数据库备份

## 部署提醒

1. 宝塔 Docker 统一入口：\`scripts/deploy/docker/deploy.sh\`，已有 \`uied-api\` 自动原地升级，全新环境才构建镜像。
2. PM2 兼容入口：\`scripts/deploy/baota/deploy.sh\`。
3. 全新空数据库初始化：\`scripts/deploy/baota/init-database.sh\`，老客户禁止执行。
4. 通用包客户部署后按交付约定放入授权文件；免授权包不需要放置任何授权文件。
5. 老客户只补星流短链可执行：\`server/sql/patch_2026_0609_seo_xingliu_redirect.sql\`。
6. 客户站不要配置签发端密钥，不要开启本地自签：\`UIED_ENABLE_LOCAL_LICENSE_SIGN=false\`。
7. 发包前可执行：\`node scripts/release-doctor.js --scan-release-archives\`。
EOF
}

# 覆盖源码包根安装说明，避免客户被旧开发文档或签发端密钥说明误导。
write_customer_install_docs() {
  if [[ "$NO_LICENSE_MODE" -eq 1 ]]; then
    cat > "$STAGE_DIR/INSTALL.md" <<EOF
# UIED-NAV ${VERSION} 免授权源码包安装入口

本包是 Free 免授权发行版，客户部署后不需要授权码、许可证文件或远程激活。

## 快速步骤

1. 解压源码包：\`tar -xzf uied-nav-${VERSION}-unlicensed-source.tgz\`。
2. 创建全新 MySQL 数据库，字符集使用 \`utf8mb4\`。
3. 执行：\`./scripts/deploy/docker/deploy.sh --domain 你的域名\`。
4. 首次运行填写数据库配置后，再次执行同一条命令；已有 \`uied-api\` 的客户使用原地安全升级模式。
5. 将生成的 Nginx 配置应用到宝塔站点并重载 Nginx。

## 免授权运行规则

- 环境变量必须设置：\`UIED_REQUIRE_PAID_LICENSE_ACTIVATION=false\`。
- 保持：\`UIED_ENABLE_LOCAL_LICENSE_SIGN=false\`。
- 不需要配置 \`UIED_LICENSE_ACTIVATE_TOKEN\`、\`UIED_LICENSE_SIGN_SECRET\` 或 \`UIED_LICENSE_API_SIGN_SECRET\`。
- 不需要创建或上传 \`shared/licenses/*.license\`。
- 本包使用 Free 能力集；Pro/Enterprise 专属功能不会因免授权而开放。

> \`server/sql/install.sql\` 包含 DROP TABLE。老客户升级禁止运行数据库初始化脚本，只执行版本对应补丁。
EOF
    return
  fi
  cat > "$STAGE_DIR/INSTALL.md" <<EOF
# UIED-NAV ${VERSION} 客户安装入口

本文件是客户源码包的安装入口。源码内历史开发文档仅供研发参考，宝塔部署请以 \`docs/部署文档/宝塔命令行部署-${VERSION}.md\` 为准。

## 快速步骤

1. 解压源码包：\`tar -xzf uied-nav-${VERSION}-customer-source.tgz\`。
2. 创建全新 MySQL 数据库，字符集使用 \`utf8mb4\`。
3. 执行统一命令：\`./scripts/deploy/docker/deploy.sh --domain 你的域名\`。
4. 已有 \`uied-api\` 会自动原地安全升级，不填写新环境文件、不拉基础镜像、不执行 \`npm install\`。
5. 全新环境才会生成 \`shared/uied-api.env\`；填写后执行全新数据库初始化脚本，再次运行统一命令构建后端镜像。
6. 全新安装将生成 \`deploy/uied-nav.nginx.conf\`，应用到宝塔站点前先检查并重载 Nginx。

已有 Docker 容器升级时会先比较生产依赖；依赖未变化直接复用现有 \`node_modules\`，依赖变化则在修改线上文件前停止。已经稳定使用 PM2 的客户可改用 \`scripts/deploy/baota/deploy.sh\`。

> \`server/sql/install.sql\` 包含 DROP TABLE。老客户升级禁止运行数据库初始化脚本，只执行版本对应补丁。

## 授权说明

- 通用客户源码包不包含真实 \`.license\` 文件。
- 客户部署后通过后台授权中心激活授权码，或按交付约定放入正式授权文件。
- 客户站必须保持 \`UIED_ENABLE_LOCAL_LICENSE_SIGN=false\`。
- 客户站不要配置签发端密钥；签发密钥只属于授权中心，不属于客户站部署参数。

## 安全边界

- 本包已排除本地授权、\`.env\`、本机 \`config.prod.js/config.local.js\`、密钥、日志、根目录 \`data/\`、运行时导出 JSON 和数据库备份。
- 如果客户已有正式数据，执行 SQL 前必须先备份数据库。
EOF
}

# 创建 tgz 包和 sha256 校验文件。
create_archive() {
  local package_name
  local sha_name
  package_name="$(basename "$PACKAGE_FILE")"
  sha_name="$(basename "$SHA_FILE")"
  log_info "创建客户源码包: $PACKAGE_FILE"
  mkdir -p "$OUTPUT_DIR"
  COPYFILE_DISABLE=1 tar --no-xattrs -czf "$PACKAGE_FILE" -C "$WORK_DIR" "$PACKAGE_ROOT"
  (
    cd "$OUTPUT_DIR"
    shasum -a 256 "$package_name" > "$sha_name"
  )
}

# 检查归档文件内是否仍包含敏感授权、本地配置或数据库备份文件。
verify_archive_safe() {
  local list_file runtime_env_pattern
  list_file="$WORK_DIR/archive-list.txt"
  tar -tzf "$PACKAGE_FILE" > "$list_file"

  # 仅放行三个公开示例，其他环境文件仍按运行时配置拦截。
  runtime_env_pattern='^[^/]+/(docker/\.env\.example|frontend/\.env\.example|server/admin/\.env\.production\.example)$'
  if grep -E '(^|/)[^/]+\.license$|(^|/)customer-license\.json$|(^|/)\.env($|\.)|(^|/)[^/]+\.(pem|key)$|(^|/)licenses?/|/server/server/config/config\.(local|prod)\.js$|(^|/)\.(workbuddy|codex)/|(^|/)项目检查报告-' "$list_file" | grep -Ev "$runtime_env_pattern" > "$WORK_DIR/runtime-config-risk.txt"; then
    log_err "客户包内仍发现授权文件、运行时配置、环境变量或密钥风险："
    head -n 20 "$WORK_DIR/runtime-config-risk.txt"
    exit 1
  fi

  if grep -E '^[^/]+/data/|^[^/]+/server/server/(exports|app/public/uploads)/|(^|/)([^/]*mysql_backup[^/]*|[^/]*backup[^/]*|[^/]*dump[^/]*|[^/]*mysql_data[^/]*|uied_nav_prod_[^/]*)\.sql(\.gz)?$|(^|/)export_[0-9]{8}[^/]*\.json$' "$list_file" > "$WORK_DIR/data-risk.txt"; then
    log_err "客户包内仍发现本地数据、上传文件或导出文件风险："
    head -n 20 "$WORK_DIR/data-risk.txt"
    exit 1
  fi

  if grep -E '(^|/)(__MACOSX|\.AppleDouble)(/|$)|(^|/)\._[^/]+$|(^|/)\.DS_Store$|(^|/)\.LSOverride$' "$list_file" >/dev/null; then
    log_err "客户包内仍发现 macOS 元数据文件："
    grep -E '(^|/)(__MACOSX|\.AppleDouble)(/|$)|(^|/)\._[^/]+$|(^|/)\.DS_Store$|(^|/)\.LSOverride$' "$list_file" | head -n 20
    exit 1
  fi

  log_ok "归档安全检查通过：未发现授权文件、运行时配置、数据库备份、运行时导出数据或 macOS 元数据文件"
}

# 主流程入口。
main() {
  parse_args "$@"
  check_dependencies
  validate_release_version
  run_release_preflight
  mkdir -p "$OUTPUT_DIR"
  trap cleanup_workdir EXIT
  cleanup_workdir
  sync_source_to_stage
  strip_macos_metadata_from_stage
  configure_no_license_stage
  write_package_manifest
  write_customer_install_docs
  create_archive
  verify_archive_safe
  cleanup_workdir
  log_ok "客户源码包已生成: $PACKAGE_FILE"
  log_ok "SHA256: $SHA_FILE"
}

main "$@"
