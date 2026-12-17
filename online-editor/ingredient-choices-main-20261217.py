"""Server-side validation for the cross-client ingredientChoices v1 contract.

The rules mirror the real PWA (chef/book.js) and Android
(IngredientChoices.java) parsers.  Where one client is stricter, the server
uses the intersection so a published catalog remains usable by both clients.
Recipes without ingredientChoices are intentionally untouched.
"""
from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Iterable

ROOT = Path(__file__).resolve().parents[1]

CHOICE_FIELDS = frozenset({"version", "recipeId", "groups"})
GROUP_FIELDS = frozenset({"id", "mode", "default", "options"})
OPTION_FIELDS = frozenset({
    "id", "productId", "iconKey", "name", "quantity", "group", "shopping",
})
RESERVED_IDS = frozenset({"constructor", "prototype"})
CHOICE_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$")
ICON_KEY_RE = re.compile(r"^[a-z][a-z0-9_]{0,63}$")
MAX_GROUPS = 40
MAX_OPTIONS_ONE = 20
MAX_TEXT_CODEPOINTS = 200
_JAVA_TRIM_CHARS = "".join(chr(index) for index in range(0x21))
_JAVA_WHITESPACE = r"[ \t\n\x0b\f\r]"


class ChoiceValidationError(ValueError):
    """Raised when ingredientChoices is not compatible with both clients."""


def _fail(message: str) -> None:
    raise ChoiceValidationError("ingredientChoices: " + message)


def _require_mapping_keys(value: object, expected: frozenset[str], label: str) -> dict:
    if not isinstance(value, dict):
        _fail(label + " must be an object")
    if set(value) != expected:
        missing = sorted(expected - set(value))
        extra = sorted(set(value) - expected)
        details = []
        if missing:
            details.append("missing " + ", ".join(missing))
        if extra:
            details.append("unsupported " + ", ".join(extra))
        _fail(label + " fields: " + "; ".join(details))
    return value


def _choice_id(value: object, label: str) -> str:
    if not isinstance(value, str) or not CHOICE_ID_RE.fullmatch(value):
        _fail("invalid " + label)
    if value in RESERVED_IDS:
        _fail("reserved " + label)
    return value


def _choice_text(value: object, label: str) -> str:
    if not isinstance(value, str) or not value:
        _fail("invalid " + label)
    if len(value) > MAX_TEXT_CODEPOINTS:
        _fail(label + " exceeds 200 code points")
    if all(ch.isspace() or ch == "\ufeff" for ch in value):
        _fail(label + " must not be blank")
    return value


def _integer(value: object, label: str) -> int:
    if type(value) is not int:
        _fail(label + " must be an integer")
    return value


def _android_normalized(value: str) -> str:
    normalized = value.lower().replace("ё", "е").strip(_JAVA_TRIM_CHARS)
    return re.sub(_JAVA_WHITESPACE + "+", " ", normalized)


def _android_collision_name(value: str) -> str:
    stripped = re.sub(_JAVA_WHITESPACE + r"*\([^)]*\)" + _JAVA_WHITESPACE + r"*$", "", _android_normalized(value))
    return stripped.strip(_JAVA_TRIM_CHARS)


def _pwa_collision_name(value: str) -> str:
    return re.sub(r"\s*\([^)]*\)\s*$", "", value.strip().lower()).strip()


def _optional_string(value: object) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    return value if isinstance(value, str) else str(value)


def _has_legacy_alternatives(name: str, quantity: str) -> bool:
    """Mirror RecipePageRules.legacyAlternatives for the explicit one-of marker."""
    normalized_quantity = _android_normalized(quantity.replace("\u00a0", " "))
    if "по вкусу" in normalized_quantity:
        return False
    if "(один вариант)" not in normalized_quantity:
        return False
    split_pattern = _JAVA_WHITESPACE + r"+или" + _JAVA_WHITESPACE + r"+"
    parts = [part.strip(_JAVA_TRIM_CHARS) for part in re.split(split_pattern, name.strip(_JAVA_TRIM_CHARS), flags=re.IGNORECASE)]
    if len(parts) < 2 or any(not part for part in parts):
        return False
    seen: set[str] = set()
    for part in parts:
        normalized = _android_normalized(part)
        if normalized in seen:
            return False
        seen.add(normalized)
    return True


def _is_nonempty_list(value: object) -> bool:
    return isinstance(value, list) and len(value) > 0


def load_icon_registry(root: Path | str = ROOT) -> frozenset[str]:
    """Load the canonical product icon registry without inventing extra keys."""
    registry_path = Path(root) / "recipes" / "product-icons" / "index.json"
    try:
        registry = json.loads(registry_path.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, json.JSONDecodeError) as exc:
        raise ChoiceValidationError("product icon registry unavailable") from exc
    if not isinstance(registry, dict):
        raise ChoiceValidationError("product icon registry must be an object")
    for name, aliases in registry.items():
        if not isinstance(name, str) or not ICON_KEY_RE.fullmatch(name):
            raise ChoiceValidationError("invalid product icon registry key")
        if (
            not isinstance(aliases, list)
            or not aliases
            or any(not isinstance(alias, str) or not alias.strip() for alias in aliases)
        ):
            raise ChoiceValidationError("invalid product icon registry aliases for " + name)
    return frozenset(registry)


def _icon_file_exists(root: Path, icon_key: str) -> bool:
    return (root / "recipes" / "product-icons" / (icon_key + ".webp")).is_file()


def _validate_base_ingredients(recipe: dict, ingredients: object) -> tuple[set[str], set[str], set[str]]:
    if not isinstance(ingredients, list):
        _fail("structured ingredients are required")
    base_products: set[str] = set()
    pwa_names: set[str] = set()
    android_names: set[str] = set()
    sources: list[tuple[str, list]] = [("ingredients", ingredients)]

    details_present = "ingredientDetails" in recipe
    details = recipe.get("ingredientDetails")
    if details_present and details is not None and not isinstance(details, list):
        _fail("ingredientDetails must be an array or null")
    if isinstance(details, list):
        if len(details) != len(ingredients):
            _fail("ingredientDetails must match structured ingredients")
        for index, (item, detail) in enumerate(zip(ingredients, details)):
            if not isinstance(item, dict) or not isinstance(detail, dict):
                _fail("ingredientDetails entries must be objects")
            item_name = item.get("name")
            if not isinstance(item_name, str) or not item_name.strip():
                _fail("structured ingredient name is invalid at row " + str(index))
            if detail.get("name") != item_name:
                _fail("ingredientDetails name mismatch at row " + str(index))
            quantity = detail.get("quantity")
            if isinstance(quantity, dict) and quantity.get("raw", item.get("quantity")) != item.get("quantity"):
                _fail("ingredientDetails quantity mismatch at row " + str(index))
        sources.append(("ingredientDetails", details))

    for index, row in enumerate(ingredients):
        if not isinstance(row, dict):
            _fail("structured ingredient must be an object at row " + str(index))
        name = row.get("name")
        if not isinstance(name, str) or not name.strip():
            _fail("structured ingredient name is invalid at row " + str(index))
        if not isinstance(row.get("quantity", ""), str):
            _fail("structured ingredient quantity must be a string at row " + str(index))

    for field, rows in sources:
        for row in rows:
            product_id = row.get("productId")
            if product_id is not None:
                rendered_product = _optional_string(product_id)
                if rendered_product:
                    base_products.add(rendered_product)
            row_id = row.get("id")
            if row_id is not None:
                rendered_id = _optional_string(row_id)
                if rendered_id:
                    base_products.add(rendered_id)
            name = _optional_string(row.get("name"))
            quantity = _optional_string(row.get("quantity"))
            android_names.add(_android_collision_name(name))
            if field == "ingredients":
                pwa_names.add(_pwa_collision_name(name))
            if (
                _is_nonempty_list(row.get("alternatives"))
                or _is_nonempty_list(row.get("alternatives32"))
                or _has_legacy_alternatives(name, quantity)
                or "(по желанию)" in _android_normalized(name)
                or _android_normalized(quantity) == "по желанию"
            ):
                _fail("legacy optional or alternative ingredient requires explicit migration")
    return base_products, pwa_names, android_names


def validate_ingredient_choices(
    recipe: object,
    icons: Iterable[str] | None = None,
    *,
    root: Path | str = ROOT,
    require_icons: bool = True,
) -> None:
    """Validate ingredientChoices or do nothing when the field is absent.

    ``icons`` may be supplied to avoid re-reading the registry.  When omitted,
    the registry is loaded lazily only for recipes that actually use choices.
    ``require_icons=False`` is the draft/inventory mode: it still validates the
    complete v1 structure and collisions, while leaving missing artwork files
    as pending ART-06 targets. Final preflight and publication keep the strict
    default and must also verify the files and registry.
    """
    if not isinstance(recipe, dict):
        raise ChoiceValidationError("recipe must be an object")
    if "ingredientChoices" not in recipe:
        return

    root_path = Path(root)
    choices = _require_mapping_keys(recipe["ingredientChoices"], CHOICE_FIELDS, "ingredientChoices")
    recipe_id = _integer(recipe.get("id"), "recipe id")
    if recipe_id < 1:
        _fail("recipe id must be positive")
    version = _integer(choices.get("version"), "version")
    if version != 1:
        _fail("unsupported version")
    if _integer(choices.get("recipeId"), "recipeId") != recipe_id:
        _fail("recipeId must match recipe id")

    portions = _integer(recipe.get("basePortions"), "basePortions")
    if not 1 <= portions <= 60:
        _fail("basePortions must be between 1 and 60 when choices are present")

    for field in ("methodGroups", "methods"):
        value = recipe.get(field)
        if field in recipe and value is not None and not isinstance(value, list):
            _fail("invalid structured " + field)
        if isinstance(value, list) and value:
            # Android's combined contract requires conditionalInstructions, while
            # the current PWA/shop projection has no such instructions contract.
            # Block cross-client publication until both clients implement it.
            _fail("choice groups with methods require cross-client conditionalInstructions support")

    base_products, pwa_base_names, android_base_names = _validate_base_ingredients(
        recipe, recipe.get("ingredients")
    )

    groups = choices.get("groups")
    if not isinstance(groups, list) or not 1 <= len(groups) <= MAX_GROUPS:
        _fail("groups must contain between 1 and 40 entries")

    known_icons = frozenset(icons) if icons is not None else None
    seen_groups: set[str] = set()
    seen_options: set[str] = set()
    used_products = set(base_products)

    for group in groups:
        group = _require_mapping_keys(group, GROUP_FIELDS, "choice group")
        group_id = _choice_id(group.get("id"), "group id")
        if group_id in seen_groups:
            _fail("duplicate group id: " + group_id)
        seen_groups.add(group_id)

        mode = group.get("mode")
        options = group.get("options")
        default = group.get("default")
        if not isinstance(options, list):
            _fail("choice options must be an array")
        if mode == "optional":
            if len(options) != 1 or default is not None:
                _fail("optional group requires one option and null default")
        elif mode == "one":
            if not 2 <= len(options) <= MAX_OPTIONS_ONE or not isinstance(default, str):
                _fail("one group requires 2-20 options and a string default")
        else:
            _fail("unsupported choice mode")

        local_options: set[str] = set()
        for option in options:
            option = _require_mapping_keys(option, OPTION_FIELDS, "choice option")
            option_id = _choice_id(option.get("id"), "option id")
            if option_id in seen_options or option_id in local_options:
                _fail("duplicate option id: " + option_id)
            local_options.add(option_id)
            seen_options.add(option_id)

            product_id = _choice_id(option.get("productId"), "productId")
            if product_id in used_products:
                _fail("duplicate or conflicting productId: " + product_id)
            used_products.add(product_id)

            icon_key = option.get("iconKey")
            if not isinstance(icon_key, str) or not ICON_KEY_RE.fullmatch(icon_key):
                _fail("invalid iconKey")
            if require_icons:
                if known_icons is None:
                    known_icons = load_icon_registry(root_path)
                if icon_key not in known_icons or not _icon_file_exists(root_path, icon_key):
                    _fail("unknown or missing iconKey: " + icon_key)

            name = _choice_text(option.get("name"), "option name")
            _choice_text(option.get("quantity"), "option quantity")
            _choice_text(option.get("group"), "option group")
            if type(option.get("shopping")) is not bool:
                _fail("shopping must be a boolean")

            if _pwa_collision_name(name) in pwa_base_names or _android_collision_name(name) in android_base_names:
                _fail("option name collides with a base ingredient")

        if mode == "one" and default not in local_options:
            _fail("unknown default option")


def validate_catalog(
    recipes: object,
    icons: Iterable[str] | None = None,
    *,
    root: Path | str = ROOT,
    require_icons: bool = True,
) -> None:
    """Validate ingredientChoices in a canonical recipe array."""
    if not isinstance(recipes, list):
        raise ChoiceValidationError("catalog must be an array")
    known_icons = frozenset(icons) if icons is not None else None
    for recipe in recipes:
        if not isinstance(recipe, dict):
            continue
        if require_icons and known_icons is None and "ingredientChoices" in recipe:
            known_icons = load_icon_registry(root)
        try:
            validate_ingredient_choices(
                recipe,
                known_icons,
                root=root,
                require_icons=require_icons,
            )
        except ChoiceValidationError as exc:
            raise ChoiceValidationError(f"Recipe {recipe.get('id')}: {exc}") from exc
