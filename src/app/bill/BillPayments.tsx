"use client";

import { useId } from "react";
import { useMutation } from "@tanstack/react-query";
import Image from "next/image";
import { api } from "@/lib/api";
import { formatCurrency, getErrorMessage } from "@/lib/utils";
import type { BillSummary } from "@/types";

export function BillPayments({
  bill,
  isRoom,
  guestToken,
  refresh,
}: {
  bill: BillSummary;
  isRoom: boolean;
  guestToken: string;
  refresh: () => Promise<unknown>;
}) {
  const group = useId();
  const settings = bill.payment_settings;
  const options = [
    {
      id: "CASH",
      title: "Cash",
      description: "Pay with staff or at the counter.",
      enabled: settings.accept_cash,
    },
    {
      id: "CARD",
      title: "Card",
      description: "Ask staff for the card terminal.",
      enabled: settings.accept_card,
    },
    {
      id: "UPI",
      title: "UPI",
      description: "Scan the bill QR or open your UPI app.",
      enabled: settings.accept_upi,
    },
  ].filter((option) => option.enabled);
  const choice = options.find(
    (option) => option.id === bill.requested_payment_method,
  )?.id;
  const update = useMutation({
    mutationFn: (method: string) => api.requestBill(guestToken, method),
    onSuccess: refresh,
  });
  const upi = bill.upi_payment;

  if (
    ["CLOSED", "PAID", "CANCELLED"].includes(bill.status) ||
    Number(bill.balance_due) <= 0
  )
    return null;

  return (
    <section
      className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-6"
      aria-label="Bill payment"
    >
      <h2 className="text-lg font-semibold">Payment</h2>
      {isRoom ? (
        <p className="text-sm text-slate-700">
          Settle this bill with the hotel.
        </p>
      ) : (
        <>
          {options.length > 0 ? (
            <fieldset className="space-y-2" disabled={update.isPending}>
              <legend className="mb-2 text-sm font-semibold">
                Payment method
              </legend>
              {options.map((option) => (
                <label
                  key={option.id}
                  className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 has-checked:border-slate-800 has-checked:bg-slate-50"
                >
                  <input
                    className="size-4 shrink-0 accent-slate-900"
                    type="radio"
                    name={group}
                    value={option.id}
                    checked={choice === option.id}
                    onChange={() => update.mutate(option.id)}
                  />
                  <span className="min-w-0 text-sm">
                    <span className="block font-semibold">{option.title}</span>
                    <span className="block text-slate-700">
                      {option.description}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>
          ) : (
            <p className="text-sm">
              Ask staff which payment methods are available.
            </p>
          )}
          {choice === "UPI" && !bill.is_finalized && (
            <p className="text-sm">
              Your bill QR appears after staff issues the bill.
            </p>
          )}
          {choice === "UPI" && upi?.uri.startsWith("upi://pay?") && (
            <div className="flex flex-wrap items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <Image
                unoptimized
                src={upi.qr}
                width={144}
                height={144}
                alt="Scan to pay the issued bill by UPI"
              />
              <div className="min-w-0 space-y-2 text-sm">
                <p className="break-words font-semibold">
                  {settings.upi_merchant_name || bill.restaurant.name}
                </p>
                <p className="tabular-nums">
                  {formatCurrency(bill.balance_due)}
                </p>
                <a
                  href={upi.uri}
                  className="inline-flex min-h-11 items-center rounded-lg bg-slate-900 px-3 font-semibold text-white"
                >
                  Open UPI app
                </a>
                <p className="text-slate-700">
                  If you pay by UPI, ask staff to confirm receipt before paying
                  another way.
                </p>
              </div>
            </div>
          )}
          {update.error && (
            <p role="alert" className="text-sm text-red-800">
              {getErrorMessage(
                update.error,
                "Could not change payment method.",
              )}
            </p>
          )}
        </>
      )}
    </section>
  );
}
