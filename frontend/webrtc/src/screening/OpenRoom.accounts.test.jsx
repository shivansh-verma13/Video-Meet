import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../App";

const open = props => render(<MemoryRouter initialEntries={["/screening"]}><App productMode {...props} /></MemoryRouter>);
const unavailableLine = /Live calling isn.t available/;

test("says it is connecting, not that calling is unavailable, while accounts load", () => {
  open({ accountsStatus: "connecting" });
  expect(screen.getByText(/Connecting to VideoMeet accounts/)).toBeInTheDocument();
  expect(screen.queryByText(unavailableLine)).not.toBeInTheDocument();
});

test("offers a retry when the account service cannot be reached", () => {
  const onRetryAccounts = jest.fn();
  open({ accountsStatus: "unavailable", onRetryAccounts });
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(onRetryAccounts).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(unavailableLine)).not.toBeInTheDocument();
});

test("keeps the release notice when nothing is loading", () => {
  open({});
  expect(screen.getByText(unavailableLine)).toBeInTheDocument();
});
