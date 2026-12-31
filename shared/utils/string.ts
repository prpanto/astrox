export const camelCase = (str: string) => str.charAt(0).toLowerCase() + str.slice(1);
export const pascalCase = (str: string) => str.charAt(0).toUpperCase() + str.slice(1);

export const slugify = (str: string) =>
  str
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "tag";
