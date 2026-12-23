# DE-55 Community files

Add the files GitHub's community checklist asks for. Change no code. Do not commit or push. Write in plain English, no dashes in prose, no emoji. Never put an email address in any file.

1. `.github/ISSUE_TEMPLATE/bug.md`: front matter with `name: Bug`, `about: Something does not work`, `labels: bug`. Sections: What happened, What you expected, Steps, Browser and device, Instrument (guitar, piano, voice, other). Add a note that audio never leaves the device, so there is nothing to attach from the app.
2. `.github/ISSUE_TEMPLATE/wrong-note.md`: `name: Wrong note or chord`, `about: The app named the wrong note or chord`, `labels: engine`. Sections: What you played, What the app showed, Instrument and how it was tuned, Room (quiet, noisy), Browser and device. Ask whether they can share a short recording they made themselves, and say any recording added to the repo needs their permission and a licence.
3. `.github/ISSUE_TEMPLATE/idea.md`: `name: Idea`, `about: A feature or change`, `labels: idea`. Sections: The problem, Your idea, Who it helps.
4. `.github/ISSUE_TEMPLATE/config.yml` with `blank_issues_enabled: false`.
5. `.github/pull_request_template.md`: What changed, Why, How you checked it (with a checkbox for `bun run check` and one for "opened the app in a browser"), and for engine changes a line "Score before and after on recordings" with a link to `CONTRIBUTING.md`.
6. `CODE_OF_CONDUCT.md`: written in your own words, short (under 300 words). Be kind and patient, especially with people who are new to music or code. No harassment, insults or personal attacks. What happens if someone breaks it: the maintainer may remove comments and block people. How to report: open a private security advisory is not right for this, so say "contact the maintainer through GitHub, @howdy-jumaidee". Do not copy any other code of conduct text.
7. `SECURITY.md`: what counts (anything that could leak audio, run code, or trick a user), that the app sends no audio anywhere, and how to report: GitHub's private vulnerability reporting, under the Security tab of the repository, "Report a vulnerability". No email.

## Done when

- The seven files exist.
- Report the list of files.
