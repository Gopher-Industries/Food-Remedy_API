import { normalizeBarcodeCandidate } from "@/server/productBarcode";

describe("canonical server barcode validation", () => {
  it.each([
    ["EAN-8", "96385074"],
    ["UPC-A with a leading zero", "036000291452"],
    ["EAN-13", "4006381333931"],
    ["GTIN-14 with leading zeroes", "00012345600012"],
  ])("accepts a valid %s without converting it to a number", (_name, barcode) => {
    expect(normalizeBarcodeCandidate(`  ${barcode}  `)).toEqual({
      ok: true,
      barcode,
      length: barcode.length,
    });
  });

  it("trims surrounding whitespace while preserving leading zeroes", () => {
    expect(normalizeBarcodeCandidate("  036000291452  ")).toEqual({
      ok: true,
      barcode: "036000291452",
      length: 12,
    });
  });

  it.each([
    "1234567",
    "123456789",
    "4006381333932",
    "03600029145a",
    "036000-291452",
    "036000291453",
    "",
  ])("rejects malformed or unsupported barcode candidates: %s", (barcode) => {
    expect(normalizeBarcodeCandidate(barcode)).toEqual({ ok: false });
  });

  it("rejects numeric values instead of coercing away leading zeroes", () => {
    expect(normalizeBarcodeCandidate(36000291452)).toEqual({ ok: false });
  });
});
