from pathlib import Path
p=Path(__file__).resolve().parents[1]
src=p/'app/src/main/java/home/gnome/chef'
m=(src/'MainActivity.java').read_text()
s=(src/'RecipeSync.java').read_text()
c=(src/'CookingSessions.java').read_text()
n=(src/'RecipeCatalogNormalize.java').read_text()
assert 'IngredientChoices.validate(r,' in n
assert s.index('RecipeCatalogNormalize.normalize(') < s.index('current=next;')
assert 'IngredientChoices.present(recipe)||!"bundled".equals(RecipeSync.version())' in m
assert 'IngredientChoices.projectRecipe(recipe,' in m
assert 'ingredientV1Controls(recipe);' in m
assert 'ingredientV1Pantry(r,false)' in m
assert 'ingredientV1Pantry(recipe,false)' in m
assert 'IngredientChoices.reconcile(localArray(key),desired,' in m
assert 'settings.put("ingredientChoicesV1",IngredientChoices.freeze(' in c
assert 'sessionSetting(id,"ingredientChoicesV1",null)' in m
assert not (p/'app/src/main/assets/recipe-ui-preview.json').exists()
print('PASS source integration and no main review metadata')
