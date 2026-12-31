import type { PredicateFilter, PredicateRule, StarredRepo } from "../types/astral";

function matchString(
  source: string,
  operator: PredicateRule["operator"],
  rawTarget: string,
): boolean {
  const haystack = source.toLowerCase();
  const needle = rawTarget.trim().toLowerCase();

  switch (operator) {
    case "contains":
      return needle.length === 0 || haystack.includes(needle);
    case "not_contains":
      return needle.length === 0 || !haystack.includes(needle);
    case "equals":
      return haystack === needle;
    case "not_equals":
      return haystack !== needle;
    case "is_empty":
      return haystack.trim().length === 0;
    case "is_not_empty":
      return haystack.trim().length > 0;
    default:
      return false;
  }
}

function matchStringList(
  list: string[],
  operator: PredicateRule["operator"],
  rawTarget: string,
): boolean {
  const normalized = list.map((item) => item.toLowerCase());
  const needle = rawTarget.trim().toLowerCase();

  switch (operator) {
    case "contains":
      return needle.length === 0 || normalized.some((item) => item.includes(needle));
    case "not_contains":
      return needle.length === 0 || normalized.every((item) => !item.includes(needle));
    case "equals":
      return normalized.includes(needle);
    case "not_equals":
      return !normalized.includes(needle);
    case "is_empty":
      return normalized.length === 0;
    case "is_not_empty":
      return normalized.length > 0;
    default:
      return false;
  }
}

function matchNumber(
  source: number,
  operator: PredicateRule["operator"],
  rawTarget: string,
): boolean {
  const target = Number(rawTarget);
  if (Number.isNaN(target)) return false;

  switch (operator) {
    case "equals":
      return source === target;
    case "not_equals":
      return source !== target;
    case "gt":
      return source > target;
    case "lt":
      return source < target;
    default:
      return false;
  }
}

export function evaluateRule(star: StarredRepo, rule: PredicateRule): boolean {
  switch (rule.target) {
    case "name":
      return matchString(star.fullName, rule.operator, rule.value);
    case "description":
      return matchString(star.description ?? "", rule.operator, rule.value);
    case "language":
      return matchString(star.language ?? "", rule.operator, rule.value);
    case "license":
      return matchString(
        `${star.license?.name ?? ""} ${star.license?.slug ?? ""}`.trim(),
        rule.operator,
        rule.value,
      );
    case "tag":
      return matchStringList(
        star.tags.flatMap((t) => [t.name, t.slug]),
        rule.operator,
        rule.value,
      );
    case "topic":
      return matchStringList(star.topics, rule.operator, rule.value);
    case "stars":
      return matchNumber(star.stars, rule.operator, rule.value);
    case "forks":
      return matchNumber(star.forks, rule.operator, rule.value);
    case "archived": {
      const expected = rule.value.trim().toLowerCase() !== "false";
      if (rule.operator === "not_equals") return star.archived !== expected;
      return star.archived === expected;
    }
    default:
      return true;
  }
}

export function evaluatePredicate(
  star: StarredRepo,
  predicate: Pick<PredicateFilter, "matchMode" | "rules">,
): boolean {
  if (!predicate.rules.length) return true;
  if (predicate.matchMode === "any") {
    return predicate.rules.some((rule) => evaluateRule(star, rule));
  }
  return predicate.rules.every((rule) => evaluateRule(star, rule));
}

export function matchesSearchQuery(star: StarredRepo, rawQuery: string): boolean {
  const trimmed = rawQuery.trim();
  if (!trimmed) return true;

  const tokens = trimmed.match(/(?:[^\s"]+|"[^"]*")+/g) ?? [];

  for (const rawToken of tokens) {
    const negated = rawToken.startsWith("-") && rawToken.length > 1;
    const token = (negated ? rawToken.slice(1) : rawToken).replaceAll('"', "");
    const colonIdx = token.indexOf(":");

    let matched = false;

    if (colonIdx > 0) {
      const key = token.slice(0, colonIdx).toLowerCase();
      const val = token.slice(colonIdx + 1).toLowerCase();

      if (key === "tag" || key === "t") {
        matched = star.tags.some(
          (t) => t.name.toLowerCase().includes(val) || t.slug.toLowerCase().includes(val),
        );
      } else if (key === "lang" || key === "language" || key === "l") {
        matched = (star.language ?? "").toLowerCase().includes(val);
      } else if (key === "owner" || key === "user") {
        matched = star.owner.username.toLowerCase().includes(val);
      } else if (key === "topic") {
        matched = star.topics.some((topic) => topic.toLowerCase().includes(val));
      } else if (key === "has") {
        if (val === "tags" || val === "tag") matched = star.tags.length > 0;
        else if (val === "homepage") matched = Boolean(star.homepage);
      } else if (key === "is") {
        if (val === "untagged") matched = star.tags.length === 0;
        else if (val === "tagged") matched = star.tags.length > 0;
        else if (val === "archived") matched = star.archived;
      } else {
        matched = matchFreeText(star, token.toLowerCase());
      }
    } else {
      matched = matchFreeText(star, token.toLowerCase());
    }

    if (negated ? matched : !matched) {
      return false;
    }
  }

  return true;
}

function matchFreeText(star: StarredRepo, needle: string): boolean {
  if (star.fullName.toLowerCase().includes(needle)) return true;
  if (star.description?.toLowerCase().includes(needle)) return true;
  if (star.language?.toLowerCase().includes(needle)) return true;
  if (star.topics.some((topic) => topic.toLowerCase().includes(needle))) return true;
  if (star.tags.some((t) => t.name.toLowerCase().includes(needle))) return true;
  return false;
}
