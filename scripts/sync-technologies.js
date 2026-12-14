const fs = require("node:fs");
const path = require("node:path");
const Wappalyzer = require("../wappalyzer");

const root = path.resolve(__dirname, "..");
const shards = [..."_abcdefghijklmnopqrstuvwxyz"];

function readCatalog(file) {
  const data = JSON.parse(fs.readFileSync(file, "utf8"));

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`Expected a catalog object in ${file}`);
  }

  return data;
}

function syncTechnologies(checkout) {
  const upstream = path.resolve(checkout, "src");
  const categoriesFile = path.join(root, "categories.json");
  const categories = readCatalog(categoriesFile);
  const upstreamCategories = readCatalog(path.join(upstream, "categories.json"));
  const files = shards.map((shard) => `technologies/${shard}.json`);
  const localCatalogs = files.map((file) => readCatalog(path.join(root, file)));
  const technologies = new Map(localCatalogs.flatMap(Object.entries));
  const updates = new Map();
  let addedTechnologies = 0;
  let addedCategories = 0;

  for (const [index, file] of files.entries()) {
    const source = readCatalog(path.join(upstream, file));
    const additions = Object.entries(source).filter(
      ([name]) => !technologies.has(name)
    );

    if (!additions.length) {
      continue;
    }

    for (const [name, technology] of additions) {
      const { cats, requiresCategory = [] } = technology;

      for (const id of [...cats, ...[requiresCategory].flat()]) {
        const upstreamCategory = upstreamCategories[id];
        const localCategory = categories[id];

        if (!upstreamCategory) {
          throw new Error(`${name} references unknown upstream category ${id}`);
        }

        if (!localCategory) {
          categories[id] = upstreamCategory;
          addedCategories++;
        } else if (localCategory.name !== upstreamCategory.name) {
          throw new Error(`${name} references category ${id} with a conflicting name`);
        }
      }

      technologies.set(name, technology);
      addedTechnologies++;
    }

    // Match the catalog's case-sensitive name ordering.
    const merged = { ...localCatalogs[index], ...Object.fromEntries(additions) };
    const sorted = Object.keys(merged)
      .sort()
      .map((name) => [name, merged[name]]);
    updates.set(path.join(root, file), Object.fromEntries(sorted));
  }

  // Compile the combined catalog with the same loader the driver uses before writing.
  Wappalyzer.setTechnologies(Object.fromEntries(technologies));
  Wappalyzer.setCategories(categories);

  if (addedCategories) {
    fs.writeFileSync(categoriesFile, JSON.stringify(categories, null, 2));
  }

  for (const [file, data] of updates) {
    fs.writeFileSync(file, JSON.stringify(data, null, 2));
  }

  console.log(`Added ${addedTechnologies} technologies and ${addedCategories} categories.`);
}

try {
  const [checkout] = process.argv.slice(2);

  if (!checkout) {
    throw new Error("Usage: npm run sync:technologies -- <path-to-webappanalyzer>");
  }

  syncTechnologies(checkout);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
