#!/bin/sh
set -eu

node_line=v26
pnpm_version=12.23.0
oldest_macos=14
source_url="https://codeload.github.com/patkam/probevia/tar.gz"

home="${PROBEVIA_HOME:-${HOME:?}/.probevia}"
ref="${PROBEVIA_REF:-main}"
browsers="${PROBEVIA_BROWSERS:-auto}"
edit_path="${PROBEVIA_EDIT_PATH:-1}"
path_mark="# probevia"

say() { printf '%s\n' "$*"; }

fail() {
  printf 'ติดตั้งไม่สำเร็จ: %s\n' "$*" >&2
  exit 1
}

node_is_usable() {
  "$1" -e '
    const [major, minor] = process.versions.node.split(".").map(Number);
    const usable =
      major >= 26 || (major === 24 && minor >= 11) || (major === 22 && minor >= 18);
    process.exit(usable ? 0 : 1);
  ' >/dev/null 2>&1
}

checksum() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | cut -d ' ' -f 1
  else
    shasum -a 256 "$1" | cut -d ' ' -f 1
  fi
}

platform() {
  case "$(uname -s)" in
    Darwin) system=darwin ;;
    Linux) system=linux ;;
    *) fail "script นี้ใช้กับ macOS และ Linux บน Windows ใช้ install.ps1" ;;
  esac
  case "$(uname -m)" in
    arm64 | aarch64) machine=arm64 ;;
    x86_64 | amd64) machine=x64 ;;
    *) fail "ยังไม่รองรับเครื่องแบบ $(uname -m)" ;;
  esac
  printf '%s-%s' "$system" "$machine"
}

check_macos() {
  [ "$(uname -s)" = Darwin ] || return 0
  version="$(sw_vers -productVersion)"
  [ "${version%%.*}" -ge "$oldest_macos" ] ||
    fail "ต้องใช้ macOS $oldest_macos ขึ้นไป เครื่องนี้เป็น macOS $version"
}

install_node() {
  base="https://nodejs.org/dist/latest-$node_line.x"
  target="$(platform)"
  curl -fsSL "$base/SHASUMS256.txt" -o "$work/shasums"
  line="$(grep -E " node-v[0-9.]+-$target\.tar\.gz\$" "$work/shasums")" ||
    fail "ไม่พบ Node.js สำหรับ $target"
  expected="${line%% *}"
  archive="${line##* }"
  say "  ดาวน์โหลด $archive"
  curl -fsSL "$base/$archive" -o "$work/node.tar.gz"
  [ "$(checksum "$work/node.tar.gz")" = "$expected" ] ||
    fail "ไฟล์ Node.js ที่ดาวน์โหลดมาไม่ตรงกับ checksum"
  mkdir "$work/node"
  tar -xzf "$work/node.tar.gz" -C "$work/node" --strip-components 1
  rm -rf "${home:?}/node"
  mv "$work/node" "$home/node"
}

choose_node() {
  if [ -x "$home/node/bin/node" ] && node_is_usable "$home/node/bin/node"; then
    node="$home/node/bin/node"
  elif command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1 &&
    node_is_usable node; then
    node="$(node -p process.execPath)"
  else
    install_node
    node="$home/node/bin/node"
  fi
  PATH="$(dirname "$node"):$PATH"
  export PATH
}

build_app() {
  mkdir "$work/source" "$work/tools"
  curl -fsSL "$source_url/$ref" -o "$work/source.tar.gz" ||
    fail "ดาวน์โหลด Probevia ($ref) ไม่ได้"
  tar -xzf "$work/source.tar.gz" -C "$work/source" --strip-components 1
  (
    npm install --prefix "$work/tools" --no-audit --no-fund \
      "pnpm@$pnpm_version" &&
      pnpm="$work/tools/node_modules/.bin/pnpm" &&
      cd "$work/source" &&
      CI=1 "$pnpm" install --frozen-lockfile \
        --filter probevia-monorepo --filter "probevia..." --store-dir "$work/store" &&
      CI=1 "$pnpm" --filter "probevia..." run build &&
      CI=1 "$pnpm" --filter probevia deploy --prod --legacy \
        --store-dir "$work/store" "$work/app"
  ) >"$work/build.log" 2>&1 || {
    tail -n 40 "$work/build.log" >&2
    fail "สร้าง Probevia ไม่ได้ ดูข้อความด้านบน"
  }
  rm -rf "${home:?}/app"
  mv "$work/app" "$home/app"
}

write_command() {
  mkdir -p "$home/bin"
  cat >"$home/bin/probevia" <<EOF
#!/bin/sh
exec "$node" "$home/app/dist/main.js" "\$@"
EOF
  chmod +x "$home/bin/probevia"
}

shell_profile() {
  case "${SHELL:-}" in
    */zsh) printf '%s' "${ZDOTDIR:-$HOME}/.zshrc" ;;
    */bash)
      if [ "$(uname -s)" = Darwin ]; then
        printf '%s' "$HOME/.bash_profile"
      else
        printf '%s' "$HOME/.bashrc"
      fi
      ;;
    *) printf '%s' "$HOME/.profile" ;;
  esac
}

add_to_path() {
  [ "$edit_path" = 1 ] || return 0
  profile="$(shell_profile)"
  if [ -f "$profile" ] && grep -qF "$path_mark" "$profile"; then return 0; fi
  printf '\nexport PATH="%s/bin:$PATH" %s\n' "$home" "$path_mark" >>"$profile"
  say "  เพิ่ม $home/bin ใน $profile"
}

uninstall() {
  [ -f "$home/installed-by-script" ] || fail "ไม่พบ Probevia ใน $home"
  rm -rf "${home:?}/app" "${home:?}/node" "${home:?}/bin"
  rm -f "${home:?}/installed-by-script"
  rmdir "$home" 2>/dev/null || true
  for profile in "${ZDOTDIR:-$HOME}/.zshrc" "$HOME/.bash_profile" \
    "$HOME/.bashrc" "$HOME/.profile"; do
    if [ -f "$profile" ] && grep -qF "$path_mark" "$profile"; then
      kept="$(grep -vF "$path_mark" "$profile" || true)"
      printf '%s\n' "$kept" >"$profile"
    fi
  done
  say "ถอน Probevia แล้ว"
  say "browser ของ Playwright ยังอยู่ เพราะโปรแกรมอื่นอาจใช้ร่วมกัน ลบเองได้ที่"
  say "  macOS: ~/Library/Caches/ms-playwright"
  say "  Linux: ~/.cache/ms-playwright"
}

main() {
  if [ "${1:-}" = --uninstall ]; then
    uninstall
    return
  fi
  check_macos
  mkdir -p "$home"
  : >"$home/installed-by-script"
  work="$(mktemp -d "$home/work.XXXXXX")"
  trap 'rm -rf "${work:?}"' EXIT
  trap 'exit 1' INT TERM HUP

  say "1/4 เตรียม Node.js"
  choose_node
  say "  ใช้ Node.js $("$node" --version) ที่ $node"
  say "2/4 สร้าง Probevia จาก $ref ใช้เวลาราว 1 ถึง 3 นาที"
  build_app
  say "3/4 เพิ่มคำสั่ง probevia"
  write_command
  add_to_path
  browsers_installed=1
  if [ "$browsers" = none ]; then
    say "4/4 ข้ามการลง browser"
  else
    say "4/4 ลง browser: $browsers"
    # shellcheck disable=SC2086
    "$home/bin/probevia" install-browsers $browsers || browsers_installed=0
  fi

  say ""
  say "ติดตั้ง Probevia $("$home/bin/probevia" --version) ใน $home แล้ว"
  say "เปิด terminal ใหม่ แล้วลอง: probevia init my-tests"
  say "ถอนการติดตั้ง: run script นี้อีกครั้งพร้อม --uninstall"
  [ "$browsers_installed" = 1 ] && return
  retry="$browsers"
  [ "$retry" = auto ] && retry=chromium
  say "" >&2
  say "แต่ลง browser ไม่สำเร็จ ดูข้อความด้านบน test จึงยัง run ไม่ได้" >&2
  say "ลง Chrome หรือ Edge หรือ run อีกครั้งใน terminal ใหม่: probevia install-browsers $retry" >&2
  exit 1
}

main "$@"
