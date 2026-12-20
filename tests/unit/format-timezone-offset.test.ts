import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatTimezoneOffset } from "../../components/atg/Editor/utils/format-timezone-offset";

describe("formatTimezoneOffset", () => {
  it("formats whole-hour offsets with two digits", () => {
    assert.equal(formatTimezoneOffset(0), "+00:00");
    assert.equal(formatTimezoneOffset(60), "+01:00");
    assert.equal(formatTimezoneOffset(600), "+10:00");
    assert.equal(formatTimezoneOffset(-300), "-05:00");
    assert.equal(formatTimezoneOffset(-480), "-08:00");
  });

  it("formats half-hour and 45-minute offsets", () => {
    assert.equal(formatTimezoneOffset(330), "+05:30"); // India
    assert.equal(formatTimezoneOffset(345), "+05:45"); // Nepal
    assert.equal(formatTimezoneOffset(630), "+10:30"); // Adelaide (DST)
    assert.equal(formatTimezoneOffset(-210), "-03:30"); // Newfoundland
  });
});
