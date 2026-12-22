import fs from "node:fs";
import path from "node:path";

const SKILLS_DIR = "src/pages/build-with-ai";
const RAW_SKILLS_DIR = "public/skills";
const RAW_BASE = "https://raw.githubusercontent.com/scaffold-eth/scaffold-eth-2/main/templates/base/.agents/skills";
const LOCKFILE_URL =
  "https://raw.githubusercontent.com/scaffold-eth/scaffold-eth-2/main/templates/base/skills-lock.json";
const GITHUB_API = "https://api.github.com/repos/scaffold-eth/scaffold-eth-2/contents/templates/base/.agents/skills";

export type Skill = {
  name: string;
  title: string;
  shortDesc: string;
};

// Title the page from the skill's own heading, minus the tail every skill repeats.
function skillTitle(name: string, body: string): string {
  const heading = body.match(/^#\s+(.+)$/m)?.[1]?.trim();
  if (!heading) return name;
  return heading.replace(/(?:\s+Integration)?\s+for Scaffold-ETH 2$/i, "").trim() || name;
}

// One-line summary for the overview table and the page meta.
function whenToUse(description: string): string {
  if (/^Use when /i.test(description)) {
    return description
      .replace(/^Use when\s+/i, "")
      .replace(/^the user wants( to)?\s+/i, (_, to) => (to ? "you want to " : "you want "))
      .split(/\.\s/)[0]
      .replace(/\.$/, "");
  }
  return description.split(". Use when")[0];
}

async function getExternalSkillNames(): Promise<Set<string>> {
  const res = await fetch(LOCKFILE_URL);
  if (res.status === 404) return new Set();
  if (!res.ok) {
    throw new Error(`Failed to fetch skills-lock.json (${res.status})`);
  }
  const lock = (await res.json()) as { skills?: Record<string, unknown> };
  return new Set(Object.keys(lock.skills ?? {}));
}

async function getSkillNames(): Promise<string[]> {
  const [res, externalSkills] = await Promise.all([fetch(GITHUB_API), getExternalSkillNames()]);
  if (!res.ok) return [];
  const dirs = (await res.json()) as { name: string; type: string }[];
  return dirs.filter((d) => d.type === "dir" && !externalSkills.has(d.name)).map((d) => d.name);
}

async function fetchAndWriteSkill(name: string): Promise<Skill | null> {
  const res = await fetch(`${RAW_BASE}/${name}/SKILL.md`);
  if (!res.ok) return null;

  const raw = await res.text();

  // Extract original frontmatter and body
  const fmMatch = raw.match(/^---\n([\s\S]*?)\n---\n*/);
  const originalFrontmatter = fmMatch ? fmMatch[1] : "";
  const body = raw.replace(/^---[\s\S]*?---\n*/, "");

  // Extract description for Vocs meta
  const descMatch = raw.match(/description:\s*"([^"]+)"/);
  const shortDesc = descMatch ? whenToUse(descMatch[1]) : `${name} skill for Scaffold-ETH 2`;
  // The table header supplies "Use it when"; the page meta stands alone, so it needs it too
  const metaDesc = descMatch && /^Use when /i.test(descMatch[1]) ? `Use it when ${shortDesc}` : shortDesc;

  const title = skillTitle(name, body);

  // Vocs frontmatter for page meta, original frontmatter as visible code block
  fs.writeFileSync(
    path.join(SKILLS_DIR, `${name}.md`),
    `---\ntitle: "${title}"\ndescription: "${metaDesc}"\n---\n\n\`\`\`yaml\n---\n${originalFrontmatter}\n---\n\`\`\`\n\n${body}`,
  );

  // Raw, untouched SKILL.md for agent discovery index (/.well-known/agent-skills)
  const rawDir = path.join(RAW_SKILLS_DIR, name);
  fs.mkdirSync(rawDir, { recursive: true });
  fs.writeFileSync(path.join(rawDir, "SKILL.md"), raw);

  return { name, title, shortDesc };
}

function writeSkillsOverview(skills: Skill[]) {
  const rows = skills.map((s) => `| [**${s.title}**](/build-with-ai/${s.name}) | ${s.shortDesc} |`).join("\n");

  fs.writeFileSync(
    path.join(SKILLS_DIR, "skills.md"),
    `---
title: Skills
description: Agent skills for Scaffold-ETH 2, bundled alongside ETHSkills (replaces deprecated Extensions).
---

# Skills

Skills are markdown files (\`SKILL.md\`) that teach AI agents how to add specific features to your SE-2 project. Each one covers the prerequisites, implementation patterns, common gotchas of smart contracts / frontend, and how the feature connects to SE-2's hooks and components. They live in your project at \`.agents/skills/<name>/SKILL.md\`, and your agent reads them before implementing a feature so it follows proven patterns instead of guessing.

## Available Skills

| Skill | Use it when |
|-------|-------------|
${rows}

:::info
The orchestrator skill is hosted at [\`docs.scaffoldeth.io/SKILL.md\`](https://docs.scaffoldeth.io/SKILL.md). This is the entry point AI agents use to scaffold a new SE-2 project.
:::

## Creating your own Skills

For project-specific workflows, add a \`SKILL.md\` in \`.agents/skills/<your-skill>/\`. Coding agents automatically discover skills in \`.agents/skills/\`.

### Integrating a protocol or library

Publish a standard skill for your protocol or library. Every Scaffold-ETH 2 project ships with the \`skills\` CLI, so developers can install it directly with:

\`\`\`bash
yarn skills add <owner/repo>
\`\`\`

You don't need a Scaffold-ETH 2 extension, or even a Scaffold-ETH-specific skill. Because every SE-2 project already ships \`AGENTS.md\` and core Ethereum skills, the agent handles wiring your integration into the stack on its own.

Only write a Scaffold-ETH-specific skill if your flow depends on SE-2 primitives or you have an encoded preference for how the wired-up app should look and fit into the workspace (see the [Ponder skill](/build-with-ai/ponder) for an example).

## Skills vs Extensions

:::warning[Deprecated]
Extensions have been migrated in favor of Skills and are now deprecated.
:::

Existing starter extensions have been translated into the Skills above. They live in \`.agents/skills/\` alongside \`AGENTS.md\` and [ETHSkills](https://ethskills.com), so your coding agent can pull in integrations and adapt them directly to your codebase. If you are integrating a protocol or library, see [Creating your own Skills](#creating-your-own-skills).
`,
  );
}

function readExistingSkills(): Skill[] | null {
  // If skills.md already exists, pages were already generated this run
  const skillsFile = path.join(SKILLS_DIR, "skills.md");
  if (!fs.existsSync(skillsFile)) return null;

  // Read sidebar info from existing files
  const files = fs
    .readdirSync(SKILLS_DIR)
    .filter((f) => f.endsWith(".md") && !["skills.md", "agents-md.md"].includes(f));

  if (files.length === 0) return null;

  // Require the raw SKILL.md mirrors to exist too — they feed the agent-skills
  // discovery index. If any are missing, bust the cache and re-fetch.
  const allRawPresent = files.every((f) => {
    const name = f.replace(".md", "");
    return fs.existsSync(path.join(RAW_SKILLS_DIR, name, "SKILL.md"));
  });
  if (!allRawPresent) return null;

  return files.map((f) => {
    const name = f.replace(".md", "");
    // Read the title back from the fetched page so cached runs match cold ones.
    const page = fs.readFileSync(path.join(SKILLS_DIR, f), "utf8");
    const frontmatter = page.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "";
    const title = frontmatter.match(/^title:\s*"(.*)"$/m)?.[1] || name;
    return { name, title, shortDesc: "" };
  });
}

export async function fetchSkills(): Promise<Skill[]> {
  const existing = readExistingSkills();
  if (existing) return existing;

  try {
    fs.mkdirSync(SKILLS_DIR, { recursive: true });

    const names = await getSkillNames();
    const results = await Promise.all(names.map(fetchAndWriteSkill));
    const skills = results.filter(Boolean) as Skill[];

    if (skills.length > 0) {
      writeSkillsOverview(skills);
      console.log(`✅ Fetched ${skills.length} skills from GitHub`);
    }

    return skills;
  } catch (err) {
    console.warn("⚠️  Failed to fetch skills from GitHub:", err);
    return [];
  }
}
