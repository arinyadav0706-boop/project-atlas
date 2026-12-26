import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { parseDeliveryQuery, parseDeliveryQueryLeniently } from "./delivery.schemas";

const q = (s: string) => new URLSearchParams(s);

describe("delivery query (11_reports BR-10)", () => {
  it("defaults to 12 weeks, every project and every team", () => {
    expect(parseDeliveryQuery(q(""))).toEqual({ weeks: 12 });
  });

  it("reads a range and the two filters; a blank filter is none", () => {
    expect(parseDeliveryQuery(q("weeks=26&projectId=p1&teamId="))).toEqual({ weeks: 26, projectId: "p1" });
  });

  it("refuses a range it doesn't offer (422 at the API)", () => {
    expect(() => parseDeliveryQuery(q("weeks=52"))).toThrow(ZodError);
    expect(() => parseDeliveryQuery(q("weeks=abc"))).toThrow(ZodError);
  });

  it("opens a page link with a bad range on the default, keeping its filters", () => {
    expect(parseDeliveryQueryLeniently(q("weeks=52&teamId=t1"))).toEqual({ weeks: 12, teamId: "t1" });
  });
});
