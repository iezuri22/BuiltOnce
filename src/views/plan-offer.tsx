import type { MaintenanceTier } from "../lib/settings";
import { formatMoney, lines, parseMoneyToCents } from "../lib/util";
import { LinesField } from "./admin-layout";

/** The tier picker for offering a care plan, used on a project's Maintenance tab and on a client's page. */
export function PlanTierFields({ tiers, compact = false }: { tiers: MaintenanceTier[]; compact?: boolean }) {
  return (
    <>
      <div class="tier-pick">
        {tiers.map((t, i) => (
          <label class="tier-option">
            <input type="radio" name="tier" value={t.id} checked={i === 1} />
            <span>
              <strong>{t.name}</strong> · {formatMoney(t.monthly_cents)}/mo · {t.hours_included}h
              {!compact && <span class="muted small">{t.scope.join(" · ")}</span>}
            </span>
          </label>
        ))}
        <label class="tier-option">
          <input type="radio" name="tier" value="custom" />
          <span>
            <strong>Custom</strong>
            <span class="muted small">Set the price, hours and scope below.</span>
          </span>
        </label>
      </div>
      <div class="row">
        <label>
          Custom price ($/mo)
          <input name="custom_price" inputmode="decimal" />
        </label>
        <label>
          Custom hours
          <input name="custom_hours" type="number" step="0.5" min="0" />
        </label>
      </div>
      <LinesField name="custom_scope" label="Custom scope" items={[]} add="Add a line" rows={3} />
    </>
  );
}

export interface PlanOffer {
  tier: string;
  name: string;
  monthlyCents: number;
  hoursIncluded: number;
  scope: string;
}

/** Read the tier picker. Returns an error message when a custom plan has no price. */
export function planOfferFromForm(form: Record<string, unknown>, tiers: MaintenanceTier[]): PlanOffer | string {
  const val = (k: string) => (typeof form[k] === "string" ? (form[k] as string).trim() : "");
  const tierId = val("tier");
  if (tierId === "custom") {
    const price = parseMoneyToCents(val("custom_price"));
    if (!price) return "Set a monthly price for the custom plan.";
    return {
      tier: "custom",
      name: "Custom",
      monthlyCents: price,
      hoursIncluded: Math.max(0, Number(val("custom_hours")) || 0),
      scope: lines(val("custom_scope")).join("\n"),
    };
  }
  const t = tiers.find((x) => x.id === tierId) ?? tiers[0]!;
  return { tier: t.id, name: t.name, monthlyCents: t.monthly_cents, hoursIncluded: t.hours_included, scope: t.scope.join("\n") };
}
