// منصة مقاولون — the drawers' number fields type as the app's do (`GroupedDigitsFormatter`,
// board_filters_sheet.dart; its cases are board_filters_test.dart's).
import { describe, expect, it } from "vitest";
import { groupedEdit } from "@/components/boards/DrawerParts";

const type = (text: string, caret = text.length, max = 11) => groupedEdit(text, caret, max);

describe("a number typed into a drawer", () => {
  it("groups, reads Arabic digits, drops leading zeros and anything not a digit", () => {
    expect(type("1250000")?.text).toBe("1,250,000");
    expect(type("١٢٥٠٠٠٠")?.text).toBe("1,250,000");
    expect(type("۱۲۵۰")?.text).toBe("1,250");
    expect(type("0050")?.text).toBe("50");
    expect(type("12a3")?.text).toBe("123");
    expect(type("")?.text).toBe("");
    expect(type("ريال")?.text).toBe("");
  });

  it("refuses a digit past the field's length rather than clamping", () => {
    expect(groupedEdit("9,999,9990", 10, 7)).toBeNull();
    expect(groupedEdit("9,999,999", 9, 7)?.text).toBe("9,999,999");
  });

  it("keeps the caret after the digit it followed", () => {
    // «1,00|0» with a 5 typed at the caret: «1,005|0» → «10,05|0».
    expect(type("1,0050", 5)).toEqual({ text: "10,050", caret: 5 });
    // At the end, after the separator the grouping put in.
    expect(type("1000")).toEqual({ text: "1,000", caret: 5 });
    // At the start: before every digit.
    expect(type("51,000", 0)).toEqual({ text: "51,000", caret: 0 });
    // Leading zeros dropped before the caret move it back with them: «001|50» → «1|50».
    expect(type("00150", 3)).toEqual({ text: "150", caret: 1 });
  });

  it("counts the field's length after the leading zeros are dropped", () => {
    expect(groupedEdit("00001234567", 11, 7)?.text).toBe("1,234,567");
  });
});
