import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

function load(path, mocks = {}) {
  const { outputText } = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const loadedModule = { exports: {} };
  new Function("require", "module", "exports", outputText)(
    (name) => {
      if (!(name in mocks)) throw new Error(`Unexpected import: ${name}`);
      return mocks[name];
    },
    loadedModule,
    loadedModule.exports,
  );
  return loadedModule.exports;
}

function createHooks() {
  let cursor = 0;
  const slots = [];
  let effects = [];
  const same = (left, right) =>
    left &&
    right &&
    left.length === right.length &&
    left.every((value, i) => Object.is(value, right[i]));
  const hooks = {
    useState(initial) {
      const index = cursor++;
      slots[index] ??= {
        value: typeof initial === "function" ? initial() : initial,
      };
      return [
        slots[index].value,
        (next) => {
          slots[index].value =
            typeof next === "function" ? next(slots[index].value) : next;
        },
      ];
    },
    useRef(initial) {
      const index = cursor++;
      slots[index] ??= { current: initial };
      return slots[index];
    },
    useMemo(fn, deps) {
      const index = cursor++;
      if (!same(slots[index]?.deps, deps)) slots[index] = { value: fn(), deps };
      return slots[index].value;
    },
    useCallback(fn, deps) {
      return hooks.useMemo(() => fn, deps);
    },
    useEffect(fn, deps) {
      const index = cursor++;
      if (!same(slots[index]?.deps, deps)) {
        slots[index]?.cleanup?.();
        effects.push(() => {
          slots[index] = { deps, cleanup: fn() };
        });
      }
    },
  };
  return {
    hooks,
    render(fn) {
      cursor = 0;
      effects = [];
      const result = fn();
      effects.forEach((effect) => effect());
      return result;
    },
  };
}

test("product chips do not cross accounts, including in-memory state and legacy storage", async () => {
  const previousWindow = globalThis.window;
  const values = new Map();
  globalThis.window = {
    sessionStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
    },
  };
  try {
    let userId = "account-a";
    const runtime = createHooks();
    const hook = load(
      "src/components/overview/use-persisted-filter-search.ts",
      {
        react: runtime.hooks,
        "next/navigation": { useSearchParams: () => new URLSearchParams() },
        "@/lib/auth/auth-session-store": {
          useAuthSessionStore: (selector) =>
            selector({ currentUser: userId ? { id: userId } : null }),
        },
        "@/lib/overview/overview-drilldown": {
          DASHBOARD_FILTER_NAVIGATION_DRILLDOWN: "drilldown",
          DASHBOARD_FILTER_NAVIGATION_PARAM: "filterNavigation",
          DASHBOARD_FILTER_NAVIGATION_SIDEBAR: "sidebar",
        },
      },
    );
    values.set(
      "product-filter-search-terms:overview:region=23",
      JSON.stringify([
        {
          term: "legacy",
          options: [{ value: "private legacy", label: "private legacy" }],
        },
      ]),
    );
    const render = () =>
      runtime.render(() => hook.useProductSearchTerms("overview", "region=23"));
    assert.deepEqual(render().options, []);
    await Promise.resolve();
    let result = render();
    result.addSearchTerm("oil", [
      { value: "A private product", label: "A private product" },
    ]);
    result = render();
    assert.equal(result.options[0].value, "A private product");
    userId = "account-b";
    assert.deepEqual(render().options, []); // Immediate render, before hydration effects.
    await Promise.resolve();
    result = render();
    assert.deepEqual(result.searchTerms, []);
    result.addSearchTerm("oil", [
      { value: "B private product", label: "B private product" },
    ]);
    render();
    userId = null;
    assert.deepEqual(render().options, []);
    await Promise.resolve();
    userId = "account-a";
    result = render();
    assert.equal(result.options[0].value, "A private product");
    assert.equal(
      result.options.some((option) => option.value === "B private product"),
      false,
    );
  } finally {
    globalThis.window = previousWindow;
  }
});

test("batch status follows all IDs across server pages without the visible table filters", async () => {
  const requests = [];
  const ids = ["1", "2", "3", "4", "5", "6"];
  const api = load("src/lib/tables/registry-import-query.ts", {
    "@tanstack/react-query": { queryOptions: (options) => options },
    "@/lib/tables/tables-api": {
      getRegistryImportsRequest: async (args) => {
        requests.push(args);
        return args.page === 1
          ? {
              items: Array.from({ length: 100 }, (_, i) => ({
                id: i < 5 ? String(i + 1) : `other-${i}`,
                status: "completed",
              })),
              total: 101,
            }
          : {
              items: [
                { id: "6", status: "failed", failureCode: "DUPLICATE_FILE" },
              ],
              total: 101,
            };
      },
    },
  });
  const options = api.getRegistryImportBatchQueryOptions("token", ids, 1);
  const data = await options.queryFn({ signal: new AbortController().signal });
  assert.deepEqual(
    data.map((item) => item.id),
    ids,
  );
  assert.equal(data.at(-1).failureCode, "DUPLICATE_FILE");
  assert.equal(requests.length, 2);
  assert.ok(
    requests.every(
      (request) => request.search === undefined && request.status === undefined,
    ),
  );
  assert.equal(options.refetchInterval({ state: { data } }), false);
  assert.equal(
    options.refetchInterval({ state: { data: data.slice(0, 5) } }),
    15000,
  );
  assert.equal(
    options.refetchInterval({
      state: { data: [{ id: "6", status: "processing" }] },
    }),
    2000,
  );
});

test("mapping expiry requests reconciliation without dismissing re-upload guidance", () => {
  const { getRegistryMappingStatusAction: action } = load(
    "src/lib/tables/tables-mapping.ts",
  );
  assert.equal(
    action({ status: "failed", failureCode: "MAPPING_EXPIRED" }),
    "recheck",
  );
  assert.equal(action({ status: "awaiting_mapping" }), "keep");
  assert.equal(action(undefined), "keep");
  assert.equal(action({ status: "processing" }), "close");
  assert.equal(action({ status: "completed" }), "close");
  assert.equal(
    action({ status: "failed", failureCode: "DUPLICATE_FILE" }),
    "close",
  );
});
