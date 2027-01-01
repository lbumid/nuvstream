# Releasing

| Branch | Merging publishes | Version |
|---|---|---|
| `develop` | Beta (GitHub pre-release) | `0.1.0-beta.1`, `0.1.0-beta.2`, … |
| `main` | Stable (GitHub release) | `0.1.0` |

1. Branch from `develop` and open pull requests against `develop`. Each merge publishes a beta.
2. To release, open a pull request from `develop` to `main` and use **Create a merge commit**.
3. For an urgent fix, branch `hotfix/…` from `main`, merge it into `main`, then merge `main` into a branch for `develop`.

Each release has two APKs: `arm64-v8a` for most phones and `armeabi-v7a` for older 32-bit phones and TV boxes. The app
picks the right one when it updates.

Changes that only touch Markdown or `docs/` publish nothing.

Versions are worked out from the existing tags. `version` in `app.json` is the lowest version to release: after `0.1.0`
the next is `0.1.1` by itself. Edit `app.json` to start a new minor or major version, such as `0.2.0`.

To try the workflow without publishing, run **Release** from the Actions tab with "publish" off.

## Signing key

Every update must be signed with the same key. **If the key or its password is lost, nobody can update again.** Keep
copies in two safe places, never in this repository.

Run in Git Bash, outside the repository. `keytool` asks for a password.

```bash
keytool -genkeypair -storetype PKCS12 -keystore nuvstream-release.p12 -alias nuvstream \
  -keyalg RSA -keysize 4096 -validity 36500 -dname "CN=Nuvstream"

base64 -w0 nuvstream-release.p12 | gh secret set SIGNING_KEYSTORE_BASE64 --env release -R lbumid/nuvstream
gh secret set SIGNING_KEYSTORE_PASSWORD --env release -R lbumid/nuvstream
gh secret set EXPO_PUBLIC_TMDB_API_KEY -R lbumid/nuvstream
gh secret set EXPO_PUBLIC_OMDB_API_KEY -R lbumid/nuvstream
```

The TMDB and OMDb keys are inside every APK, so anyone can read them.

## Development builds

APKs built on a computer are named "Nuvstream Dev", install beside the released app and do not update themselves.
Run `npm run build:apk:clean` once after pulling this change, so that `android/` picks up the new name.
