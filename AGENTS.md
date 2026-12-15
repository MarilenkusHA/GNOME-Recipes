# GNOME CHEF

For every recipe addition or import, follow [RECIPE_STANDARD.md](RECIPE_STANDARD.md) in full. Read current main/data.json. New recipes must include all required metadata and all original artwork; run python3 recipes/validate.py. Do not alter approved layout or existing recipes without instruction, and do not claim sync or visual verification without evidence.

## Recipe commands (AGENT-01 / AGENT-02)
For «Гном, добавь рецепт в кулинарную книгу» or equivalent, read main/recipes/agent-settings.json and execute [RECIPE_AGENT_WORKFLOW.md](RECIPE_AGENT_WORKFLOW.md). New recipes default to draft, not main: assemble incomplete materials in recipe/work-NNN-slug; only transfer the full verified candidate to recipe/agent-NNN-slug and let the owner publish it from GNOME CHEF EDITOR. Only explicitly configured publish mode permits direct publishing of new recipes. For «Гном, измени рецепт …» prepare the requested edit and ask «Публиковать?»; publish only after affirmative confirmation, never create a user-facing draft for these edits. Do not stop at incomplete materials if more can be done. Report verified results and blockers honestly.

## Artwork completion is part of every add command
Build the complete ART-02 artwork queue before generating anything; generate and transfer every required original, including every alternative route. Continue with the next missing asset while tools permit. An assembly inventory SUCCESS is never a finished recipe. Read §10 of RECIPE_AGENT_WORKFLOW.md. Do not claim completion at 2/N or with visual/product-icon review pending. Preserve and resume actual files rather than restarting.
