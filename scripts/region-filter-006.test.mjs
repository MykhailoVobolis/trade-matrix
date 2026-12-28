import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import ts from "typescript";

const dimensions = [
  "buyers",
  "suppliers",
  "buyerRegions",
  "products",
  "uktzed",
];
const selectionByDimension = {
  buyers: "buyerTaxNumbers",
  suppliers: "supplierTaxNumbers",
  buyerRegions: "buyerRegionCodes",
  products: "products",
  uktzed: "uktzed",
};

const modules = [
  {
    name: "overview",
    apiPath: "src/lib/overview/overview-api.ts",
    queryPath: "src/lib/overview/overview-query.ts",
    route: "/api/analytics/filter-options",
    requestName: "getOverviewFilterOptionsRequest",
    builderName: "buildOverviewFilterOptionsSearchParams",
    keyName: "overviewQueryKeys",
  },
  {
    name: "products",
    apiPath: "src/lib/products/products-api.ts",
    queryPath: "src/lib/products/products-query.ts",
    route: "/api/analytics/products/filter-options",
    requestName: "getProductsFilterOptionsRequest",
    builderName: "buildProductsFilterOptionsSearchParams",
    keyName: "productsQueryKeys",
  },
  {
    name: "buyers",
    apiPath: "src/lib/buyers/buyers-api.ts",
    queryPath: "src/lib/buyers/buyers-query.ts",
    route: "/api/analytics/buyers/filter-options",
    requestName: "getBuyersFilterOptionsRequest",
    builderName: "buildBuyersFilterOptionsSearchParams",
    keyName: "buyersQueryKeys",
  },
  {
    name: "suppliers",
    apiPath: "src/lib/suppliers/suppliers-api.ts",
    queryPath: "src/lib/suppliers/suppliers-query.ts",
    route: "/api/analytics/suppliers/filter-options",
    requestName: "getSuppliersFilterOptionsRequest",
    builderName: "buildSuppliersFilterOptionsSearchParams",
    keyName: "suppliersQueryKeys",
  },
];

function loadTypeScriptModule(relativePath, mockedModules) {
  const source = readFileSync(resolve(process.cwd(), relativePath), "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const commonJsModule = { exports: {} };
  const requireMock = (moduleName) => {
    if (Object.hasOwn(mockedModules, moduleName)) {
      return mockedModules[moduleName];
    }

    throw new Error(`Unexpected module import in test: ${moduleName}`);
  };

  new Function("require", "module", "exports", outputText)(
    requireMock,
    commonJsModule,
    commonJsModule.exports,
  );

  return commonJsModule.exports;
}

function createState(overrides = {}) {
  return {
    dateFrom: "2026-01-01",
    dateTo: "2026-12-27",
    comparisonMode: "PREVIOUS_PERIOD",
    compareDateFrom: "2025-01-01",
    compareDateTo: "2025-12-27",
    buyerTaxNumbers: ["10000001"],
    supplierTaxNumbers: ["20000002"],
    buyerRegionCodes: ["UA-12"],
    uktzed: ["2710"],
    products: ["Engine oil"],
    timeGrain: "MONTH",
    table: {
      page: 1,
      limit: 50,
      sortBy: "amount",
      sortDirection: "desc",
    },
    ...overrides,
  };
}

for (const moduleInfo of modules) {
  test(`${moduleInfo.name}: filter-options scope matches request parameters`, async () => {
    const requests = [];
    const api = loadTypeScriptModule(moduleInfo.apiPath, {
      "@/lib/api/http-client": {
        requestJson: (request) => {
          requests.push(request);
          return Promise.resolve({});
        },
        requestBlob: (request) => {
          requests.push(request);
          return Promise.resolve({ blob: new Blob(), headers: new Headers() });
        },
      },
    });
    const query = loadTypeScriptModule(moduleInfo.queryPath, {
      "@tanstack/react-query": {
        useInfiniteQuery: () => undefined,
        useQuery: (options) => options,
      },
      [`@/lib/${moduleInfo.name}/${moduleInfo.name}-api`]: api,
    });

    for (const dimension of dimensions) {
      const selectedKey = selectionByDimension[dimension];
      const baseState = createState();
      const changedPeriodAndSelfSelection = createState({
        dateFrom: "2024-01-01",
        dateTo: "2024-12-31",
        comparisonMode: "NONE",
        compareDateFrom: null,
        compareDateTo: null,
        timeGrain: "YEAR",
        [selectedKey]: ["different-self-selection"],
      });
      const requestArgs = {
        state: baseState,
        dimension,
        search: "Не визначено",
        page: 1,
        limit: 50,
      };
      const baseParams = api[moduleInfo.builderName](requestArgs);
      const changedParams = api[moduleInfo.builderName]({
        ...requestArgs,
        state: changedPeriodAndSelfSelection,
      });
      const baseKey = query[moduleInfo.keyName].filterOptions({
        ...requestArgs,
        page: 1,
        limit: 50,
      });
      const changedKey = query[moduleInfo.keyName].filterOptions({
        ...requestArgs,
        state: changedPeriodAndSelfSelection,
        page: 1,
        limit: 50,
      });

      assert.equal(baseParams.toString(), changedParams.toString());
      assert.deepEqual(baseKey, changedKey);
      assert.equal(baseParams.has("dateFrom"), false);
      assert.equal(baseParams.has("dateTo"), false);
      assert.equal(baseParams.has(selectedKey), false);

      for (const scopeChange of [
        { search: "another search" },
        { page: 2 },
        { limit: 100 },
      ]) {
        const changedScopeKey = query[moduleInfo.keyName].filterOptions({
          ...requestArgs,
          ...scopeChange,
        });

        assert.notDeepEqual(baseKey, changedScopeKey);
      }

      const otherSelectionKey =
        selectedKey === "buyerTaxNumbers"
          ? "supplierTaxNumbers"
          : "buyerTaxNumbers";
      const changedOtherSelection = api[moduleInfo.builderName]({
        ...requestArgs,
        state: createState({ [otherSelectionKey]: ["changed-company"] }),
      });

      assert.notEqual(baseParams.toString(), changedOtherSelection.toString());
    }

    await api[moduleInfo.requestName]({
      state: createState(),
      dimension: "buyerRegions",
      search: "Не визначено",
      page: 1,
      limit: 50,
      accessToken: "test-token",
    });

    assert.equal(requests.length, 1);
    assert.equal(requests[0].path.startsWith(moduleInfo.route), true);
    const requestUrl = new URL(requests[0].path, "http://localhost");
    assert.equal(requestUrl.searchParams.has("dateFrom"), false);
    assert.equal(requestUrl.searchParams.has("dateTo"), false);
    assert.equal(requestUrl.searchParams.get("search"), "Не визначено");

    if (moduleInfo.name === "buyers" || moduleInfo.name === "suppliers") {
      const entityName =
        moduleInfo.name[0].toUpperCase() + moduleInfo.name.slice(1);
      const noSelectionState = createState({
        buyerTaxNumbers: [],
        supplierTaxNumbers: [],
        buyerRegionCodes: [],
        products: [],
        uktzed: [],
      });
      const dashboardQuery = query[`use${entityName}DashboardQuery`]({
        state: noSelectionState,
        accessToken: "test-token",
      });
      const tableQuery = query[`use${entityName}TableQuery`]({
        state: noSelectionState,
        accessToken: "test-token",
      });

      assert.equal(dashboardQuery.enabled, true);
      assert.equal(tableQuery.enabled, true);
      await dashboardQuery.queryFn();
      await tableQuery.queryFn();

      const regionOnlyQuery = query[`use${entityName}DashboardQuery`]({
        state: createState({
          buyerTaxNumbers: [],
          supplierTaxNumbers: [],
          buyerRegionCodes: ["unknown"],
          products: [],
          uktzed: [],
        }),
        accessToken: "test-token",
      });
      const regionOnlyTableQuery = query[`use${entityName}TableQuery`]({
        state: createState({
          buyerTaxNumbers: [],
          supplierTaxNumbers: [],
          buyerRegionCodes: ["unknown"],
          products: [],
          uktzed: [],
        }),
        accessToken: "test-token",
      });

      assert.equal(regionOnlyQuery.enabled, true);
      assert.equal(regionOnlyTableQuery.enabled, true);
      await regionOnlyQuery.queryFn();
      await regionOnlyTableQuery.queryFn();

      const dashboardRequest = requests.find((request) =>
        request.path.startsWith(
          `${moduleInfo.route.replace("/filter-options", "")}?`,
        ),
      );
      const tableRequest = requests.find((request) =>
        request.path.startsWith(
          `${moduleInfo.route.replace("/filter-options", "")}/table?`,
        ),
      );

      assert.ok(dashboardRequest);
      assert.ok(tableRequest);
      const regionOnlyRequest = requests.find((request) => {
        const url = new URL(request.path, "http://localhost");
        return (
          request.path.startsWith(
            `${moduleInfo.route.replace("/filter-options", "")}?`,
          ) && url.searchParams.get("buyerRegionCodes") === "unknown"
        );
      });
      const regionOnlyTableRequest = requests.find((request) => {
        const url = new URL(request.path, "http://localhost");
        return (
          request.path.startsWith(
            `${moduleInfo.route.replace("/filter-options", "")}/table?`,
          ) && url.searchParams.get("buyerRegionCodes") === "unknown"
        );
      });
      assert.ok(regionOnlyRequest);
      assert.ok(regionOnlyTableRequest);

      for (const request of [dashboardRequest, tableRequest]) {
        const url = new URL(request.path, "http://localhost");
        assert.equal(url.searchParams.has("buyerTaxNumbers"), false);
        assert.equal(url.searchParams.has("supplierTaxNumbers"), false);
        assert.equal(url.searchParams.has("buyerRegionCodes"), false);
        assert.equal(url.searchParams.has("products"), false);
        assert.equal(url.searchParams.has("uktzed"), false);
        assert.equal(url.searchParams.has("dateFrom"), true);
        assert.equal(url.searchParams.has("dateTo"), true);
      }

      const regionOnlyUrl = new URL(regionOnlyRequest.path, "http://localhost");
      assert.equal(regionOnlyUrl.searchParams.has("buyerTaxNumbers"), false);
      assert.equal(regionOnlyUrl.searchParams.has("supplierTaxNumbers"), false);
      assert.equal(
        regionOnlyUrl.searchParams.get("buyerRegionCodes"),
        "unknown",
      );
      assert.equal(regionOnlyUrl.searchParams.has("products"), false);
      assert.equal(regionOnlyUrl.searchParams.has("uktzed"), false);
      assert.equal(regionOnlyUrl.searchParams.has("dateFrom"), true);
      assert.equal(regionOnlyUrl.searchParams.has("dateTo"), true);

      const regionOnlyTableUrl = new URL(
        regionOnlyTableRequest.path,
        "http://localhost",
      );
      assert.equal(
        regionOnlyTableUrl.searchParams.has("buyerTaxNumbers"),
        false,
      );
      assert.equal(
        regionOnlyTableUrl.searchParams.has("supplierTaxNumbers"),
        false,
      );
      assert.equal(
        regionOnlyTableUrl.searchParams.get("buyerRegionCodes"),
        "unknown",
      );
      assert.equal(regionOnlyTableUrl.searchParams.has("products"), false);
      assert.equal(regionOnlyTableUrl.searchParams.has("uktzed"), false);
      assert.equal(regionOnlyTableUrl.searchParams.has("dateFrom"), true);
      assert.equal(regionOnlyTableUrl.searchParams.has("dateTo"), true);

      const rankingsQuery = query[`use${entityName}RankingsQuery`]({
        state: noSelectionState,
        dimension: "buyers",
        accessToken: "test-token",
      });
      const rankingsWithCompanyQuery = query[`use${entityName}RankingsQuery`]({
        state: createState(),
        dimension: "buyers",
        accessToken: "test-token",
      });
      assert.equal(rankingsQuery.enabled, false);
      assert.equal(rankingsWithCompanyQuery.enabled, true);
      for (const region of ["23", "unknown"]) {
        const regionState = {
          ...noSelectionState,
          buyerRegionCodes: [region],
          products: ["Selected product"],
          uktzed: ["2710"],
        };
        for (const dimension of [
          moduleInfo.name === "buyers" ? "suppliers" : "buyers",
          "products",
          "regions",
        ]) {
          const ranking = query[`use${entityName}RankingsQuery`]({
            state: regionState,
            dimension,
            page: 2,
            limit: 20,
            accessToken: "test-token",
          });
          assert.equal(ranking.enabled, true);
          await ranking.queryFn();
          const url = new URL(requests.at(-1).path, "http://localhost");
          assert.equal(url.searchParams.get("buyerRegionCodes"), region);
          assert.equal(url.searchParams.get("products"), "Selected product");
          assert.equal(url.searchParams.get("dimension"), dimension);
          assert.equal(url.searchParams.get("page"), "2");
          assert.equal(url.searchParams.get("limit"), "20");
        }
        await api[`export${entityName}Request`]({
          state: regionState,
          format: "csv",
          accessToken: "test-token",
        });
        const exportUrl = new URL(requests.at(-1).path, "http://localhost");
        assert.equal(exportUrl.searchParams.get("buyerRegionCodes"), region);
        assert.equal(
          exportUrl.searchParams.get("products"),
          "Selected product",
        );
      }
    }
  });
}
