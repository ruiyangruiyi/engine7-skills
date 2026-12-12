# engine7-skills

Practical skills for your personal AI assistant — annotate screenshots,
grade homework, send email over IMAP/SMTP. Drop-in SKILL.md format that
works with Claude Code and Engine7.

## Why

AI assistants are only as useful as the skills you give them. These are
the skills we actually use every day on our own assistant — cleaned up and
released under MIT so anyone can take them apart and make them better.

## Skills (Batch 1)

| Skill | What it does |
|---|---|
| [screenshot-annotate](skills/screenshot-annotate/) | Annotate screenshots with arrows, boxes and callouts — ready to share |
| [grade-homework](skills/grade-homework/) | Grade a child's homework from a photo: read the answers, check them, return a structured report |
| [email](skills/email/) | Read, search and send email over IMAP/SMTP |

## Skills (Batch 2)

| Skill | What it does |
|---|---|
| [content-creation-emotion](skills/content-creation-emotion/) | Decide if a content idea will actually move your audience before you make it — emotion is what drives traffic |
| [drama-prompt](skills/drama-prompt/) | Turn a script into shootable shots with dense, film-grade Chinese video-generation prompts — five-layer coverage, self-check tables, and a quality gate script |
| [creator-cover](skills/creator-cover/) | Blogger-style cover trio (neon oversized title + highlight block + person cutout) in 3 sizes, rendered from HTML via headless Chrome |

Example covers rendered by creator-cover (neon title, highlight block, hook tag and a code shot — 3:4 shown; 16:9 and 1:1 in [skills/creator-cover/examples/](skills/creator-cover/examples/)):

<p align="left"><img src="skills/creator-cover/examples/demo_cover_3x4.png" width="320" alt="creator-cover 3:4 example cover"></p>

More skills are being added gradually — watch the repo.

## Install

Copy the skill folder into your agent's skills directory:

- **Claude Code**: `~/.claude/skills/<name>/`
- **Engine7**: place under your workspace skills path

Most skills are zero-dependency. Exceptions: `email` needs
`npm install` inside its folder, `screenshot-annotate` needs
`pip install pillow`, and `creator-cover` needs headless
Chrome/Chromium on PATH (plus optional `ffmpeg` and `rembg` —
see its SKILL.md for the honest dependency list).
Each skill's SKILL.md states its own dependencies too.

**Permissions note**: some skills declare `allowed-tools: Bash(*)` (they
run shell commands as part of their workflow — e.g. `drama-prompt` runs
its quality-gate script). Review what a skill executes before granting it
shell access in your agent.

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
