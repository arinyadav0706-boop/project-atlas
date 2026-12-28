import { describe, expect, it } from "vitest";
import { pastedLines } from "./paste-lines";

describe("pastedLines (SUB-11)", () => {
  it("splits on every kind of line break, in order", () => {
    expect(pastedLines("Write tests\nUpdate runbook\r\nPing security\rShip")).toEqual([
      "Write tests",
      "Update runbook",
      "Ping security",
      "Ship",
    ]);
  });

  it("drops blank lines and trims each line", () => {
    expect(pastedLines("\n  Write tests  \n\n \t \nShip\n")).toEqual(["Write tests", "Ship"]);
  });

  it("is one line for text without a break, and none for whitespace", () => {
    expect(pastedLines("Write tests")).toEqual(["Write tests"]);
    expect(pastedLines(" \n \r\n")).toEqual([]);
  });
});
