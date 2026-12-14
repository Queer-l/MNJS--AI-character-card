#!/usr/bin/env bash
set -euo pipefail

cd dist
repo="repos/$GITHUB_REPOSITORY"
apk=MNJS-android.apk
sums=SHA256SUMS.txt
signer=c8d64569b27a2f305e5619afda4c6587050ae75bbdda590a210a426b874a2d94
export GH_REPO="$GITHUB_REPOSITORY"

fail() { echo "::error::$*" >&2; exit 1; }
check_tag() {
  [[ "$(gh api "$repo/commits/$TAG" --jq '.sha')" == "$SOURCE_SHA" ]] || fail "Tag changed during build"
}
check_tag
unzip -tq "$ZIP"
[[ "v$(unzip -p "$ZIP" MNJS/resources/app/package.json | jq -r .version)" == "$TAG" ]] || fail "ZIP version mismatch"

# Find the existing draft even when its target is an older tag without this workflow.
id=$(gh api --paginate "$repo/releases?per_page=100" | jq -r --arg tag "$TAG" '.[] | select(.tag_name == $tag) | .id')
if [[ -z "$id" ]]; then
  gh release create "$TAG" --verify-tag --draft --title "MNJS $TAG" --generate-notes
  id=$(gh api "$repo/releases?per_page=100" | jq -r --arg tag "$TAG" '.[] | select(.tag_name == $tag) | .id')
fi
[[ "$id" =~ ^[0-9]+$ ]] || fail "Expected one release for $TAG"
release="$repo/releases/$id"
refresh() {
  info=$(gh api "$release")
  jq -e --arg tag "$TAG" '.draft and .tag_name == $tag' <<<"$info" >/dev/null || fail "Refusing to modify a published release"
}
asset() {
  jq -r --arg name "$1" --arg key "$2" '.assets[] | select(.name == $name) | .[$key]' <<<"$info"
}
verify() {
  local file=$1
  [[ "$(asset "$file" state)" == uploaded && "$(asset "$file" digest)" == "sha256:$(sha256sum "$file" | cut -d' ' -f1)" ]] || fail "Remote checksum mismatch: $file"
  echo "Verified $file"
}
upload() {
  refresh
  # Only replace generated files in this draft. Never overwrite the signed APK.
  if [[ "$(asset "$1" state)" == starter ]]; then
    gh api -X DELETE "$repo/releases/assets/$(asset "$1" id)"
  fi
  gh release upload "$TAG" "$1" --clobber
  refresh
  verify "$1"
}
refresh
if [[ "$(asset "$apk" state)" != uploaded ]]; then
  upload "$ZIP"
  echo "::notice::Windows ZIP ready. Add $apk to the draft and run this workflow again from main with tag $TAG."
  exit 0
fi

gh api -H 'Accept: application/octet-stream' "$repo/releases/assets/$(asset "$apk" id)" > "$apk"
verify "$apk"
tools=$(find "$ANDROID_HOME/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)
echo "Verifying Android package with $tools"
# Hash the certificate bytes directly, independent of the SDK's diagnostic wording.
cert=$("$tools/apksigner" verify --print-certs-pem "$apk")
actual=$(openssl x509 -outform DER <<<"$cert" | sha256sum | cut -d' ' -f1)
[[ "$actual" == "$signer" ]] || fail "APK signer mismatch: $actual"
metadata=$("$tools/aapt2" dump badging "$apk")
grep -Fq "package: name='com.dzmm.workbench' " <<<"$metadata" || fail "Unexpected application ID"
grep -Fq "versionName='${TAG#v}'" <<<"$metadata" || fail "APK version mismatch"

sha256sum "$apk" "$ZIP" > "$sums"
upload "$ZIP"
upload "$sums"
verify "$apk"
verify "$ZIP"
[[ "$(jq '.assets | length' <<<"$info")" == 3 ]] || fail "Check unexpected assets in the draft"
if [[ "$PUBLISH" == true ]]; then
  check_tag
  gh api -X PATCH "$release" -F draft=false -F prerelease=false -f make_latest=true --jq .html_url
else
  echo "Verified draft for $TAG"
fi
