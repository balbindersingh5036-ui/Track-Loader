import test from "node:test";
import assert from "node:assert/strict";
import Banner from "../src/models/Banner.js";
import { getActiveBanners, createBanner } from "../src/controllers/bannerController.js";

const mockRes = () => {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    set(k, v) {
      this.headers[k] = v;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
  return res;
};

test("getActiveBanners builds strict query for customer audience, active, date range, and valid imageUrl", async () => {
  const originalFind = Banner.find;
  let capturedQuery = null;
  let capturedSort = null;

  const mockDocs = [
    { _id: "b1", title: "Cust 1", targetAudience: "customer", sortOrder: 1, imageUrl: "https://example.com/1.png" },
    { _id: "b2", title: "All 2", targetAudience: "all", sortOrder: 2, imageUrl: "https://example.com/2.png" }
  ];

  Banner.find = (query) => {
    capturedQuery = query;
    return {
      sort: async (sortSpec) => {
        capturedSort = sortSpec;
        return mockDocs;
      }
    };
  };

  try {
    const res = mockRes();
    await getActiveBanners({ query: { audience: "Customer" } }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.length, 2);
    assert.equal(capturedQuery.isActive, true);
    assert.deepEqual(capturedQuery.targetAudience, { $in: ["all", "customer"] });
    assert.deepEqual(capturedQuery.imageUrl, { $exists: true, $nin: ["", null] });
    assert.equal(Array.isArray(capturedQuery.$and), true);
    assert.equal(capturedQuery.$and.length, 2);
    assert.deepEqual(capturedSort, { sortOrder: 1, createdAt: -1 });
    assert.equal(res.headers["Cache-Control"], "no-store, no-cache, must-revalidate, private");
  } finally {
    Banner.find = originalFind;
  }
});

test("getActiveBanners rejects invalid audience query with 400", async () => {
  const res = mockRes();
  await getActiveBanners({ query: { audience: "invalid_role" } }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
});

test("createBanner rejects endDate earlier than startDate with 400", async () => {
  const res = mockRes();
  await createBanner({
    body: {
      title: "Bad Dates",
      imageUrl: "https://example.com/b.png",
      startDate: "2026-12-20T00:00:00.000Z",
      endDate: "2026-12-10T00:00:00.000Z"
    }
  }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
  assert.match(res.body.message, /Expiry date/i);
});
