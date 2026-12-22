import { MoneyFlow } from "./flow/MoneyFlow";
import { sampleJob, samplePerson } from "./flow/sample";
import { SavedData } from "./SavedData";

export function App() {
  return (
    <main>
      <h1>Comp calculator</h1>
      <MoneyFlow person={samplePerson} job={sampleJob} />
      <SavedData />
    </main>
  );
}
