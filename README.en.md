# Leadsman

[日本語](README.md) ｜ **English**

Leadsman is a small Windows editor for writing fiction in Japanese. Like Notepad, it saves straight to `.txt` (or `.md`).
It supports vertical and horizontal text, ruby (reading aids), previews at the same line length as Japanese web-novel sites,
and export to Word (.docx) for submissions.

- Your manuscript is **an ordinary text file in your own folder**. There is no special format to lock you in
- No account, no AI, no cloud. **Your manuscript never leaves your computer**
- Free. The source is in this repository (MIT License)
- The interface is available in Japanese and English

## Install

1. Download `leadsman_(version)_x64-setup.exe` from [Releases](../../releases/latest)
2. When you open it, a blue window says “**Windows protected your PC**”.
   Choose “**More info**”, then “**Run anyway**”
3. Follow the steps. Administrator rights are not needed

### Why is there a warning?

The installer does not carry a paid code-signing certificate, because this is a free app by an individual.
The warning means that Windows cannot verify the publisher. It does not mean that something was found in the file.

You can check that your download is the genuine file. The notes of each release give its **SHA-256**.
Run this in PowerShell; if the value is the same, it is the file distributed here.

```powershell
Get-FileHash .\leadsman_0.1.0_x64-setup.exe -Algorithm SHA256
```

Runs on Windows 10 / 11 (64-bit). Mac and phones are not supported.

## How to use

1. On first start, choose “**Start a new work**” or “**Choose a folder**”. Each work uses one folder
2. Pick a chapter from the list on the left and write on the right. It saves by itself shortly after you stop typing (`Ctrl+S` also saves)
3. “Preview” shows the text as readers see it, with ruby and emphasis dots

| Notation | Meaning |
| --- | --- |
| `｜漢字《かんじ》` | Ruby (same as Shosetsuka ni Naro and Kakuyomu) |
| `《《強く》》` | Emphasis dots (same as Kakuyomu) |
| `# Heading` | Heading |
| `---` | Scene break |

You can paste what you write directly into those sites. The same table is under “Notation” in Settings (⚙).

To change the language, open Settings (⚙) and use “言語 / Language” at the top.

## Where your manuscript and backups are

- **Manuscript**: in the folder you chose. It stays there even if you uninstall the editor
- **Backups (earlier versions)**: from time to time, saving also keeps a copy of the previous text in
  `%LOCALAPPDATA%\jp.leadsman.editor\控え` (for each chapter, the newest 20, plus 30 days’ worth).
  Restore one from “More” → “View / restore earlier versions”. **Backups stay even if you delete the manuscript**,
  so on a shared computer, delete them or turn them off under “Backups” in Settings (⚙)
- Deleted chapters go to the Windows Recycle Bin

There is no warranty. Please keep your own copy of important manuscripts somewhere else.

## Network use

The app goes online for only two things. It collects no usage data.

- **Checking for a new version**: at startup it looks at the Releases of this repository.
  If there is a new version it tells you, and it updates only when you press “Save and update”
- **Showing illustrations**: if your text contains a Shosetsuka ni Naro illustration tag, the preview fetches that image

## Known limits

- If you edit the same chapter in **two windows at once**, the one saved last overwrites the other
- Manuscripts must be UTF-8. For files in Shift_JIS and similar encodings, the app makes a UTF-8 copy and opens that (the original is not changed)
- Typing becomes slow when one chapter exceeds several hundred thousand characters. Use one file per chapter

## Reporting problems

Please use [Issues](../../issues), in Japanese or English. Anyone can read them, so **do not paste your manuscript**.
It helps if you include the version number shown under “About this app” in Settings (⚙).

## License

**You are free to modify and redistribute it. Please reshape it to suit the way you work.**

[MIT License](LICENSE). The included components and their licenses are listed in
[THIRD-PARTY-NOTICES.txt](public/licenses/THIRD-PARTY-NOTICES.txt), which you can also read from the app’s settings.
The included fonts (Shippori Mincho and BIZ UDMincho) are under the SIL Open Font License.

## Building it yourself

You need Node.js 22 or later and Rust (MSVC).

```powershell
npm ci
npx tauri build --no-bundle
```

See the [development notes](docs/development.en.md) for how the code is organized.
