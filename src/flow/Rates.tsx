import { sourcesFor } from "../math/officialSources";
import type { Year } from "./flow";
import { billText, billTitle, lineText } from "./rateWords";
import { dollars } from "./words";

/** The rates that made up each tax, and the official pages they came from. */
export function Rates({ year }: { year: Year }) {
  const bills = year.bills.filter((b) => b.lines.length);
  return (
    <div className="flow-rates">
      <p className="money-flow-quiet">
        Amounts are for the whole year, to the dollar. The amounts above are rounded.
      </p>
      {bills.map((bill) => {
        const title = billTitle(bill, year);
        const lines = bill.lines.map((line) => ({
          text: lineText(line),
          tax: Math.round(line.tax),
        }));
        const sources = sourcesFor(bill, year.taxYear);
        return (
          <section key={title} aria-label={title}>
            <h3>{title}</h3>
            <p className="money-flow-quiet">{billText(bill, year)}</p>
            <table>
              <tbody>
                {lines.map(({ text, tax }) => (
                  <tr key={text}>
                    <th scope="row">{text}</th>
                    <td>{dollars(tax)}</td>
                  </tr>
                ))}
                <tr>
                  <th scope="row">Total for the year</th>
                  <td>{dollars(lines.reduce((n, l) => n + l.tax, 0))}</td>
                </tr>
              </tbody>
            </table>
            {sources.length > 0 && (
              <ul aria-label={`Official sources for ${title}`}>
                {sources.map(({ name, url }) => (
                  <li key={url}>
                    <a href={url} target="_blank" rel="noreferrer">
                      {name}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
