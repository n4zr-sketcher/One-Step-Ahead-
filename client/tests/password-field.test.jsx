// @vitest-environment jsdom
import { afterEach, expect, test } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PasswordField } from "../src/components/PasswordField.jsx";

afterEach(cleanup);

test("the eye button shows and hides the password", () => {
  render(
    <PasswordField label="New password" value="secret" onChange={() => {}} />,
  );
  const input = screen.getByLabelText("New password");
  expect(input.getAttribute("type")).toBe("password");

  fireEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(input.getAttribute("type")).toBe("text");

  fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
  expect(input.getAttribute("type")).toBe("password");
});
