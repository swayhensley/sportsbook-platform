import { fireEvent, render, screen } from "@testing-library/react-native";
import { OtpInput } from "../components/auth/OtpInput";

describe("OtpInput", () => {
  it("fires onComplete when a 6-digit code is pasted into the first box", () => {
    const onComplete = jest.fn();
    const onChange = jest.fn();
    render(<OtpInput onComplete={onComplete} onChange={onChange} />);

    // Paste distributes across the boxes and completes.
    fireEvent.changeText(screen.getByTestId("otp-input-0"), "123456");

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledWith("123456");
    expect(screen.getByTestId("otp-input-5")).toHaveProp("value", "6");
  });

  it("strips non-digits and does not complete on a partial code", () => {
    const onComplete = jest.fn();
    render(<OtpInput onComplete={onComplete} />);

    fireEvent.changeText(screen.getByTestId("otp-input-0"), "12ab");

    expect(onComplete).not.toHaveBeenCalled();
    expect(screen.getByTestId("otp-input-0")).toHaveProp("value", "1");
    expect(screen.getByTestId("otp-input-1")).toHaveProp("value", "2");
  });
});
