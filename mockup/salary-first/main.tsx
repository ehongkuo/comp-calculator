import { createRoot } from "react-dom/client";
import "../../src/styles/tokens.css";
import "../../src/styles/global.css";
import "../../src/styles/home.css";
import "../../src/styles/money-flow.css";
import "../first-result/style.css";
import "./style.css";
import { COMPANIES } from "./companies";
import { Page } from "./Page";

// The label sits outside the design. Add ?test to the address to hide it, so visitors in a test see only the design.
const label = document.getElementById("mockup-label");
if (label && !new URLSearchParams(location.search).has("test")) {
  const [first, second] = COMPANIES;
  label.innerHTML = `<span>Mockup for issue 27, salary first. Nothing is saved. Every company, ticker and share price is made up: try “${first?.name.split(" ")[0]}” or “${second?.ticker}”.</span> <a href="">Start over</a>`;
}

createRoot(document.getElementById("root") as HTMLElement).render(<Page />);
