import type { Company } from "../model/pay";
import "./lookup.css";
import { fromWhen } from "./says";
import { type Filled, useLatest } from "./useLatest";

export type UpdatePriceProps = {
  company: Company;
  price: number | null;
  onFill: (filled: Filled) => void;
};

/** Below the share price in the flow, for a company they chose before. Nothing is sent until it's pressed. */
export default function UpdatePrice({ company, price, onFill }: UpdatePriceProps) {
  const { state, get } = useLatest(`${price} ${company.symbol}`, onFill);
  const when = fromWhen(company, price, state.is === "done");
  return (
    <div className="lookup-update">
      <p role="status">
        {state.is === "busy"
          ? "Getting the price…"
          : state.is === "failed"
            ? state.sorry
            : when || company.name}
      </p>
      <button
        type="button"
        className="home-link"
        onClick={() => state.is !== "busy" && get(company)}
      >
        Update price<span className="visually-hidden"> of {company.name}</span>
      </button>
    </div>
  );
}
