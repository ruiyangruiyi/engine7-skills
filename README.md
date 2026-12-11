# engine7-skills

Practical skills for your personal AI assistant — annotate screenshots,
grade homework, send email over IMAP/SMTP. Drop-in SKILL.md format that
works with Claude Code and Engine7.

## Why

AI assistants are only as useful as the skills you give them. These are
the skills we actually use every day on our own assistant — genericized — stripped of internal references —
and released under MIT so anyone can take them apart and
make them better.

## Skills (Batch 1)

| Skill | What it does |
|---|---|
| [screenshot-annotate](skills/screenshot-annotate/) | Annotate screenshots with arrows, boxes and callouts — ready to share |
| [grade-homework](skills/grade-homework/) | Grade a child's homework from a photo: read the answers, check them, return a structured report |
| [email](skills/email/) | Read, search and send email over IMAP/SMTP |

More skills are being added gradually — watch the repo.

## Install

Copy the skill folder into your agent's skills directory:

- **Claude Code**: `~/.claude/skills/<name>/`
- **Engine7**: place under your workspace skills path 

Most skills are zero-dependency. Two exceptions: `email` needs
`npm install` inside its folder, and `screenshot-annotate` needs
`pip install pillow`.

## Format

Every skill is a folder with a `SKILL.md`:

```markdown
---
name: screenshot-annotate
description: Annotate screenshots with arrows, boxes and callouts
version: 1.0.0
license: MIT
---
<step-by-step instructions>
```

Every skill carries `version` and `license` in its frontmatter.
`skills.json` (generated at release) lists everything with versions and
licenses, so tools can enumerate the collection programmatically.

## Contributing

PRs welcome — a skill is just a folder. Please include a `SKILL.md` with
name/description/version/license, and only submit work that is yours to license
(see our license rule: no copied proprietary skills).

## Links

- [Engine7](https://engine7.ai) — the self-hosted AI companion these skills were built for
- [Documentation](https://github.com/ruiyangruiyi/engine7-docs)

## License

MIT
