# Development notes

An overview for people who want to modify Leadsman. The detailed records are in Japanese:
[開発メモ.md](開発メモ.md) and [src-tauri/README.md](../src-tauri/README.md).

## Run and check

```powershell
npm ci
npm run dev           # browser version (Edge or Chrome) at http://localhost:5173
npm run tauri dev     # desktop version
npx tsc -b            # type check
npx vitest run        # tests
npx oxlint            # lint
```

The desktop version needs Rust (`stable-msvc`), Visual Studio Build Tools with the C++ workload, and WebView2.

## Layout

| Place | What is there |
| --- | --- |
| `src/App.tsx` | The main screen: opening, saving, and everything that ties the parts together |
| `src/components/` | Parts of the screen |
| `src/lib/` | Logic without a screen. Tests sit next to it as `*.test.ts` |
| `src/lib/vault.ts` | The interface to a folder of manuscripts. `tauriVault.ts` is the desktop version, `fsAccess.ts` the browser version |
| `src/lib/docx/` | Word export. The file is built directly, without Word |
| `src-tauri/` | The desktop shell (Tauri 2), including a patched `wry` in `src-tauri/vendor/` |

## Principles to keep

- **Never lose text.** Every save is read back and compared (`safeSave.ts`), earlier versions are kept (`backup.ts`),
  and a file changed outside the app is never silently overwritten (`externalChange.ts`)
- **The manuscript stays plain text.** Line endings and the BOM are written back as they were found
- **Nothing extra goes in the manuscript folder.** Backups live in the app’s own folder
- Text sizes use `rem`, and every control works from the keyboard with a visible focus outline

## Interface languages

Write both languages where the text is used: `L("日本語", "English")` (`src/lib/i18n.ts`).
`L` returns the current language at the time of the call, so constants at the top of a module must be getters or functions.
`src/lib/i18n.test.ts` fails if Japanese text bypasses `L`. Words stored on disk, such as backup file names, are not translated.

## If you distribute your own version

- Change `identifier`, and the update address and public key (`plugins.updater`), in `src-tauri/tauri.conf.json`,
  and `REPO_URL` in `src/lib/appInfo.ts`. Otherwise your version will look for updates here
- Generate your own update key with `npx tauri signer generate`. If you lose it, you can no longer update existing installations
- `.github/workflows/release.yml` builds a draft release when you push a tag such as `v0.1.1`.
  It needs the repository secret `TAURI_SIGNING_PRIVATE_KEY`
- After adding or updating dependencies, run `npm run notices` to regenerate the license list
