import { depositCopy } from "../lib/deposit-copy";

/* Copy-trim rider: the deposit-timeout body must NOT make a determinate claim
   ("It hasn't failed" — the state is indeterminate) nor answer an unasked
   question ("nothing was double-charged"). Guards en + sw against regression. */
describe("deposit timeout copy — indeterminate, no over-claim", () => {
  it("en drops the determinate/unasked phrases but keeps the actionable ask", () => {
    const { timeoutBody } = depositCopy("en");
    expect(timeoutBody).not.toMatch(/hasn't failed/i);
    expect(timeoutBody).not.toMatch(/double-charged/i);
    expect(timeoutBody).toMatch(/check your wallet or tap below/i);
  });

  it("sw drops the same phrases", () => {
    const { timeoutBody } = depositCopy("sw");
    expect(timeoutBody).not.toMatch(/Haijashindwa/i);
    expect(timeoutBody).not.toMatch(/maradufu/i);
    expect(timeoutBody).toMatch(/angalia pochi yako/i);
  });
});
