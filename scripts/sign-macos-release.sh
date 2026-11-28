#!/usr/bin/env bash
set -euo pipefail
umask 077

operation=${1:-}
app=${2:-}
if [[ $operation == preflight || $operation == notary-preflight ]]; then
  expected_arguments=1
else
  expected_arguments=2
fi
if [[ $# -ne $expected_arguments || ( $expected_arguments == 2 && ! -d $app ) ]]; then
  echo "Usage: $0 {preflight|notary-preflight} | {sign|notarize} path/to/application.app" >&2
  exit 2
fi

case "$operation" in
  preflight|sign)
    certificate=${MACOS_CERT_P12:?Missing MACOS_CERT_P12}
    certificate_password=${MACOS_CERT_PASSWORD:?Missing MACOS_CERT_PASSWORD}
    identity=${MACOS_SIGN_IDENTITY:?Missing MACOS_SIGN_IDENTITY}
    if [[ $operation == preflight ]]; then
      team_id=${APPLE_TEAM_ID:?Missing APPLE_TEAM_ID}
    fi
    ;;
  notary-preflight|notarize)
    apple_id=${APPLE_ID:?Missing APPLE_ID}
    team_id=${APPLE_TEAM_ID:?Missing APPLE_TEAM_ID}
    apple_password=${APPLE_APP_PASSWORD:?Missing APPLE_APP_PASSWORD}
    ;;
  *)
    echo "Unknown macOS release operation" >&2
    exit 2
    ;;
esac
unset MACOS_CERT_P12 MACOS_CERT_PASSWORD MACOS_SIGN_IDENTITY APPLE_ID APPLE_TEAM_ID APPLE_APP_PASSWORD
if [[ $operation != sign && ! $team_id =~ ^[A-Z0-9]{10}$ ]]; then
  echo "Invalid Apple Team ID" >&2
  exit 1
fi

work=
work_parent=${RUNNER_TEMP:-${TMPDIR:-/tmp}}
work_parent=${work_parent%/}
child=
keychain=

cleanup() {
  local status=$?
  trap - EXIT
  trap '' INT TERM
  if [[ -n $child ]]; then
    kill -KILL "$child" 2>/dev/null || true
    wait "$child" 2>/dev/null || true
  fi
  if [[ -f $keychain ]] && ! security delete-keychain "$keychain" >/dev/null 2>&1; then
    echo "Could not unregister the temporary signing keychain" >&2
    if (( status == 0 )); then status=1; fi
  fi
  # A keychain write interrupted by cancellation can leave a temporary sibling file.
  if [[ -n $work ]] && { [[ $work != "$work_parent"/jindi-macos-release.?????? ]] || ! rm -rf -- "$work"; }; then
    echo "Could not remove temporary macOS release files" >&2
    if (( status == 0 )); then status=1; fi
  fi
  exit "$status"
}

# Waiting for a background command lets Bash handle cancellation immediately.
run_interruptible() {
  local status=0 interrupted=0
  # Defer cancellation until cleanup knows the background process ID.
  trap 'interrupted=130' INT
  trap 'interrupted=143' TERM
  "$@" &
  child=$!
  trap 'exit 130' INT
  trap 'exit 143' TERM
  if (( interrupted != 0 )); then exit "$interrupted"; fi
  wait "$child" || status=$?
  child=
  return "$status"
}

run_release_step() {
  local phase=$1 step=$2 status=0
  shift 2
  run_interruptible "$@" >/dev/null 2>&1 || status=$?
  if (( status != 0 )); then
    printf 'macOS %s %s failed (exit %d)\n' "$phase" "$step" "$status" >&2
  fi
  return "$status"
}

run_notary_step() {
  run_release_step notarization "$@"
}

developer_requirement() {
  printf '%s\n' "anchor apple generic and certificate 1[field.1.2.840.113635.100.6.2.6] exists and certificate leaf[field.1.2.840.113635.100.6.1.13] exists and certificate leaf[subject.OU] = \"$team_id\""
}

read_notary_string() {
  # Preserve invalid control bytes as '?' before command substitution can strip them.
  /usr/bin/plutil -extract "$1" raw -expect string -n -o - "$2" 2>/dev/null |
    LC_ALL=C /usr/bin/tr -c '[:alnum:] -' '?'
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [[ $operation == notary-preflight ]]; then
  run_release_step 'notarization preflight' 'credential check' xcrun notarytool history \
    --apple-id "$apple_id" --team-id "$team_id" --password "$apple_password" --output-format json
  echo "Apple notarization credentials verified"
  exit 0
fi

work=$(mktemp -d "$work_parent/jindi-macos-release.XXXXXX")
p12="$work/certificate.p12"
keychain="$work/release.keychain-db"
archive="$work/notarize.zip"

if [[ $operation != notarize ]]; then
  phase=signing
  if [[ $operation == preflight ]]; then phase='signing preflight'; fi
  if ! printf '%s' "$certificate" | base64 --decode > "$p12" 2>/dev/null; then
    echo "macOS certificate decoding failed" >&2
    exit 1
  fi
  unset certificate
  keychain_password=$(openssl rand -hex 24)
  run_release_step "$phase" 'keychain creation' security create-keychain -p "$keychain_password" "$keychain"
  run_release_step "$phase" 'keychain unlock' security unlock-keychain -p "$keychain_password" "$keychain"
  run_release_step "$phase" 'certificate import' security import "$p12" -k "$keychain" -P "$certificate_password" -T /usr/bin/codesign
  unset certificate_password
  rm -f -- "$p12"
  run_release_step "$phase" 'key access configuration' security set-key-partition-list -S apple-tool:,apple: -s -k "$keychain_password" "$keychain"
  unset keychain_password
  if [[ $operation == preflight ]]; then
    probe="$work/signing-probe"
    run_release_step "$phase" 'probe copy' cp /usr/bin/true "$probe"
    run_release_step "$phase" 'probe signature' codesign --force --options runtime --timestamp=none --keychain "$keychain" --sign "$identity" "$probe"
    run_release_step "$phase" 'Developer ID check' codesign --verify --strict -R="$(developer_requirement)" "$probe"
  else
    run_release_step "$phase" 'application signature' codesign --force --deep --options runtime --timestamp --keychain "$keychain" --sign "$identity" "$app"
    run_release_step "$phase" 'signature verification' codesign --verify --deep --strict "$app"
  fi
else
  run_notary_step 'Developer ID check' codesign --verify --deep --strict -R="$(developer_requirement)" "$app"
  run_notary_step 'archive creation' ditto -c -k --keepParent "$app" "$archive"
  response="$work/notary-response.json"
  submit_status=0
  # The hosted log only gets the validated response fields and the exit status below.
  run_interruptible xcrun notarytool submit "$archive" --apple-id "$apple_id" --team-id "$team_id" \
    --password "$apple_password" --wait --output-format json > "$response" 2>/dev/null || submit_status=$?
  unset apple_password
  if submission_id=$(read_notary_string id "$response") &&
     [[ $submission_id =~ ^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$ ]]; then
    printf 'Apple notarization submission ID: %s\n' "$submission_id"
  fi
  notary_status=$(read_notary_string status "$response") || notary_status=
  case "$notary_status" in
    Invalid|Rejected|"In Progress") printf 'Apple notarization status: %s\n' "$notary_status" >&2 ;;
  esac
  if (( submit_status != 0 )); then
    printf 'Apple notarization request failed (notarytool exit %d)\n' "$submit_status" >&2
    exit "$submit_status"
  fi
  if [[ $notary_status != Accepted ]]; then
    echo "Apple did not accept this notarization submission" >&2
    exit 1
  fi
  echo "Apple accepted this notarization submission"
  run_notary_step 'ticket stapling' xcrun stapler staple "$app"
  run_notary_step 'ticket validation' xcrun stapler validate "$app"
  run_notary_step 'final signature verification' codesign --verify --deep --strict "$app"
fi
