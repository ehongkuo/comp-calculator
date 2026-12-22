import { createRoot } from "react-dom/client";
import "../../src/styles/tokens.css";
import "../../src/styles/global.css";
import "../../src/styles/home.css";
import "../../src/styles/money-flow.css";
import "./style.css";
import { Page } from "./Page";

// The label sits outside the design. Add ?test to the address to hide it, so visitors in a test see only the design.
const label = document.getElementById("mockup-label");
if (label && !new URLSearchParams(location.search).has("test"))
  label.innerHTML = '<span>Mockup for issue 27. Nothing is saved.</span> <a href="">Start over</a>';

createRoot(document.getElementById("root") as HTMLElement).render(<Page />);
