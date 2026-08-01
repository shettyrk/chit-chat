#!/usr/bin/env bash
#
# Carves parts of this monorepo out into standalone repositories, preserving the
# commit history for each path via `git subtree split`.
#
#   ./scripts/split-repos.sh                      # create local split branches
#   ./scripts/split-repos.sh --push git@github.com:you  # also push each one
#
# The monorepo is the source of truth. This exists so that if a part ever needs
# to live on its own — a client team with its own release cadence, or open
# sourcing just the SDK — the history comes with it rather than starting at
# "initial commit".
#
# Note: a split repo is NOT independently buildable as-is. apps/web and
# apps/mobile import @chitchat/* by workspace path, so after splitting those
# packages have to be published to a registry and the manifests repointed. See
# docs/architecture.md.

set -Eeuo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$repo_root"

push_base=""
if [ "${1:-}" = "--push" ]; then
  push_base="${2:?--push requires a remote base, e.g. git@github.com:you}"
fi

# "<prefix>:<repo name>"
splits=(
  "services:chit-chat-backend"
  "apps/web:chit-chat-web"
  "apps/mobile:chit-chat-mobile"
  "packages:chit-chat-packages"
  "infra:chit-chat-infra"
)

if [ -n "$(git status --porcelain)" ]; then
  printf 'ERROR: working tree is dirty. Commit or stash first.\n' >&2
  exit 1
fi

for entry in "${splits[@]}"; do
  prefix="${entry%%:*}"
  name="${entry##*:}"
  branch="split/${name}"

  if [ ! -d "$prefix" ]; then
    printf 'SKIP: %s does not exist\n' "$prefix" >&2
    continue
  fi

  printf '\n==> %s -> %s\n' "$prefix" "$branch"
  # -b recreates the branch each run so repeated splits stay reproducible.
  git branch -D "$branch" >/dev/null 2>&1 || true
  git subtree split --prefix="$prefix" -b "$branch"

  commits="$(git rev-list --count "$branch")"
  printf '    %s commits of history preserved\n' "$commits"

  if [ -n "$push_base" ]; then
    remote_url="${push_base}/${name}.git"
    printf '    pushing to %s\n' "$remote_url"
    git push "$remote_url" "${branch}:main"
  fi
done

printf '\nDone. Inspect a split with:  git log split/chit-chat-backend\n'
if [ -z "$push_base" ]; then
  printf 'Re-run with --push <base> to publish, e.g.\n'
  printf '  ./scripts/split-repos.sh --push git@github.com:shettyrk\n'
fi
