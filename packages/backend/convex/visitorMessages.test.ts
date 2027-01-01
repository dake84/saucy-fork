import { describe, expect, it } from "vitest";
import {
  readVisitorMessage,
  VISITOR_MESSAGES,
  visitorMessage,
  type VisitorMessage,
} from "./visitorMessages";

describe("messages for visitors", () => {
  it("are recognized again, with their number", () => {
    for (const key of Object.keys(VISITOR_MESSAGES) as VisitorMessage[]) {
      const numbered = VISITOR_MESSAGES[key].includes("{n}");
      expect(readVisitorMessage(visitorMessage(key, 7))).toEqual({
        key,
        n: numbered ? 7 : 0,
      });
    }
  });

  it("are not seen in other texts", () => {
    expect(readVisitorMessage("Server Error")).toBeNull();
    expect(readVisitorMessage("A name has 1 to many characters.")).toBeNull();
  });
});
