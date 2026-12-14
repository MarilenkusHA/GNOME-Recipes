from pathlib import Path
src=Path(__file__).resolve().parents[1]/"app/src/main/java/home/gnome/chef"
m=(src/"MainActivity.java").read_text()
def body(start,end):
    return m.split(start,1)[1].split(end,1)[0]
assert 'conditionalOverview(recipe,step)' in body('private ArrayList<String> recipePageOverview(', 'private void recipePageTimeline(')
assert 'conditionalStep(recipe,step)' in body('private void showRecipeSteps(', 'private ImageView.ScaleType stepImageScaleType(')
step=body('private void showActiveStep(', 'private View cookStepProgress(')
assert 'JSONObject projected=conditionalStep(recipe,step);' in step
assert 'String instruction=clean(projected.optString("text"))' in step
assert 'readStep(instruction)' in step and 'cookText(instruction,' in step
assert 'cookingAdvice(recipe,adviceStep,selected,keys)' in step
assert 'ConditionalInstructions.adviceStep(recipe,step' in step
assert 'renderAtSameScroll();' in body('private void ingredientV1Controls(', 'private boolean updateIngredientV1Shopping(')
assert 'ConditionalInstructions.validFrozen' in body('private boolean conditionalSelectionReady(', 'private JSONObject conditionalStep(')
assert 'ConditionalInstructions.validate(r);' in (src/'RecipeCatalogNormalize.java').read_text()
assert 'ConditionalInstructions.validate(recipe);' in (src/'RecipeCacheDecode.java').read_text()
assert 'ConditionalInstructions.validSelection(candidate' in (src/'CookingSessions.java').read_text()
print("PASS conditional instructions source wiring; legacy advice renderer guarded separately")
