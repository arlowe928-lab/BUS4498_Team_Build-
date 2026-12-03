// Run after changing SKILL.md to regenerate the copy shipped with the Edge Function.
const source = new URL("../SKILL.md", import.meta.url);
const target = new URL(
  "../../../../../supabase/functions/_shared/monthly-claim-scoreboard-skill.ts",
  import.meta.url,
);
const markdown = await Deno.readTextFile(source);

await Deno.writeTextFile(
  target,
  "// Generated from the monthly-claim-scoreboard SKILL.md. Edit the Skill and run scripts/bundle.ts.\n" +
    "export const scoreboardSkill = " + JSON.stringify(markdown) + ";\n",
);
