# GNOME CHEF

For recipe additions read RECIPE_STANDARD.md, RECIPE_AGENT_WORKFLOW.md and recipes/agent-settings.json. Preserve existing recipes and clients. Draft mode uses recipe/work-* for checkpoints and recipe/agent-* for a complete verified candidate. Existing edits require owner confirmation before publication.

## Artwork handoff (ART-06)
Do not generate images. Inventory existing assets and product icons, then provide the owner with individual prompts for every missing original using recipes/agent_artwork_queue.py. Include paths, dimensions, transparency, exact WebP filenames and target keys inside each copyable prompt. Require the validated remote work checkpoint and committed .agent/recipe-work manifest before handing off prompts. Save the agreed recipe in the work branch. await-user-artwork is a normal handoff, never quota evidence or permission to publish partially. On upload inspect, convert to WebP, verify blobs and checkpoint. Resume using actual files.

## Completion
Run recipes/agent_completion.py and follow §9 of the workflow. Finish visual and client review and exact-head strict preflight before marking a draft ready. Never invent receipts, quota evidence or device verification. Preserve progress on real blockers. No new confirmation is required for an authorized addition.
