"use client";

import { useState, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Download } from "lucide-react";
import { api, GuestApiError } from "@/lib/api";
import { formatCurrency, getErrorMessage } from "@/lib/utils";
import { useSessionStore } from "@/stores/useSessionStore";
import type { BillSummary } from "@/types";

const documentTitles: Record<string, string> = {
  TAX_INVOICE: "Tax invoice",
  BILL_OF_SUPPLY: "Bill of supply",
  RETAIL_BILL: "Retail bill",
  ORDER_SUMMARY: "Order summary",
};

const buttonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-100 disabled:opacity-60";

function subscribeToHydration(callback: () => void) {
  return useSessionStore.persist?.onFinishHydration(callback) ?? (() => {});
}

function AmountRow({
  label,
  amount,
  emphasized = false,
}: {
  label: string;
  amount: string | number;
  emphasized?: boolean;
}) {
  return (
    <div
      className={`flex justify-between gap-3 ${emphasized ? "font-semibold text-slate-950" : "text-slate-700"}`}
    >
      <dt className="min-w-0 break-words">{label}</dt>
      <dd className="shrink-0 tabular-nums">{formatCurrency(amount)}</dd>
    </div>
  );
}

function BillPayments({
  bill,
  isRoom,
}: {
  bill: BillSummary;
  isRoom: boolean;
}) {
  const { payment_settings: settings, upi_payment: upi } = bill;
  const [copiedId, setCopiedId] = useState("");
  const [copyFailed, setCopyFailed] = useState(false);
  const settled = bill.status === "PAID" || bill.status === "CLOSED";

  if (settled || Number(bill.balance_due) <= 0) return null;

  return (
    <section
      aria-labelledby="payment-heading"
      className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6"
    >
      <h2 id="payment-heading" className="text-lg font-semibold text-slate-950">
        Payment
      </h2>
      {isRoom ? (
        <p className="mt-2 text-sm text-slate-700">
          Settle this bill with the hotel.
        </p>
      ) : (
        <div className="mt-3 space-y-4 text-sm text-slate-700">
          {settings.accept_cash && (
            <p>
              <strong className="text-slate-950">Cash</strong> · Pay with staff
              or at the counter.
            </p>
          )}
          {settings.accept_card && (
            <p>
              <strong className="text-slate-950">Card</strong> · Ask staff for
              the card terminal.
            </p>
          )}
          {settings.accept_upi && !bill.is_finalized && (
            <p>Direct UPI is available once staff issues the bill.</p>
          )}
          {upi?.uri.startsWith("upi://pay?") && (
            <div className="grid gap-4 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-[auto_1fr] sm:items-center sm:p-4">
              <Image
                unoptimized
                src={upi.qr}
                width={144}
                height={144}
                className="rounded border border-slate-200 bg-white"
                alt="Scan to pay the current balance using UPI"
              />
              <div className="min-w-0 space-y-2">
                <h3 className="font-semibold text-slate-950">Direct UPI</h3>
                {settings.upi_merchant_name && (
                  <p className="break-words">{settings.upi_merchant_name}</p>
                )}
                <p className="break-all font-medium text-slate-900">
                  {settings.upi_id}
                </p>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={upi.uri}
                    className="inline-flex min-h-11 items-center rounded-lg bg-slate-900 px-3 font-semibold text-white hover:bg-slate-700"
                  >
                    Open UPI app
                  </a>
                  <button
                    type="button"
                    className={buttonClass}
                    onClick={async () => {
                      setCopyFailed(false);
                      try {
                        await navigator.clipboard.writeText(settings.upi_id);
                        setCopiedId(settings.upi_id);
                      } catch {
                        setCopyFailed(true);
                      }
                    }}
                  >
                    Copy UPI ID
                  </button>
                </div>
                <p role="status" className="text-xs">
                  {copyFailed
                    ? "Select the UPI ID above to copy it."
                    : copiedId === settings.upi_id
                      ? "UPI ID copied. Staff will confirm payment."
                      : "Staff will confirm payment."}
                </p>
              </div>
            </div>
          )}
          {!settings.accept_cash &&
            !settings.accept_card &&
            !settings.accept_upi && (
              <p>Ask staff which payment methods are available.</p>
            )}
        </div>
      )}
    </section>
  );
}

export default function BillPage() {
  const hydrated = useSyncExternalStore(
    subscribeToHydration,
    () => useSessionStore.persist?.hasHydrated() ?? true,
    () => false,
  );
  const guestToken = useSessionStore((state) => state.guestToken);
  const scanCode = useSessionStore((state) => state.scanCode);
  const isRoom = useSessionStore(
    (state) => state.contextType === "ROOM_SERVICE",
  );
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const query = useQuery({
    queryKey: ["guest-bill", guestToken],
    queryFn: ({ signal }) => api.getBillSummary(signal),
    enabled: hydrated && !!guestToken,
    retry: false,
    gcTime: 0,
    refetchInterval: (query) => {
      const bill = query.state.data;
      const error = query.state.error;
      return bill &&
        !(
          error instanceof GuestApiError && [401, 403].includes(error.status)
        ) &&
        !["PAID", "CLOSED", "CANCELLED"].includes(bill.status)
        ? 8_000
        : false;
    },
  });
  const expired =
    query.error instanceof GuestApiError &&
    [401, 403].includes(query.error.status);
  const bill = expired ? undefined : query.data;
  const title = bill?.is_finalized
    ? bill.bill_number
      ? (documentTitles[bill.bill_type] ?? "Restaurant bill")
      : "Bill summary"
    : "Bill preview";

  async function downloadBill() {
    if (!bill) return;
    setDownloading(true);
    setDownloadError("");
    try {
      const url = URL.createObjectURL(await api.downloadBill());
      const link = document.createElement("a");
      link.href = url;
      link.download = `${bill.bill_number ?? bill.reference}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch (error) {
      setDownloadError(getErrorMessage(error, "Could not download the bill."));
    } finally {
      setDownloading(false);
    }
  }

  return (
    <main className="min-h-dvh bg-slate-50 px-3 py-5 text-slate-900 sm:px-6 sm:py-8">
      <div className="mx-auto max-w-3xl space-y-4">
        <Link
          href="/tracking"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-700 hover:text-slate-950"
        >
          <ArrowLeft size={16} aria-hidden="true" /> Back to order
        </Link>
        {!hydrated || (guestToken && query.isPending) ? (
          <p
            role="status"
            className="rounded-xl border border-slate-200 bg-white p-5"
          >
            Loading bill…
          </p>
        ) : !guestToken || expired ? (
          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
            <h1 className="text-xl font-semibold">Bill unavailable</h1>
            <p>Scan your table or room QR code to open your bill.</p>
            {scanCode && (
              <Link
                href={`/scan/${encodeURIComponent(scanCode)}`}
                className={buttonClass}
              >
                Reopen QR code
              </Link>
            )}
          </section>
        ) : !bill ? (
          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
            <h1 className="text-xl font-semibold">Could not load the bill</h1>
            <p role="alert">
              {getErrorMessage(query.error, "Please try again.")}
            </p>
            <button
              type="button"
              className={buttonClass}
              onClick={() => void query.refetch()}
            >
              Retry
            </button>
          </section>
        ) : (
          <>
            <article
              aria-label={title}
              className="rounded-xl border border-slate-200 bg-white p-4 sm:p-7"
            >
              <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                <div className="min-w-0">
                  <h1 className="text-2xl font-bold tracking-tight text-slate-950">
                    {title}
                  </h1>
                  <p className="mt-2 break-words font-semibold">
                    {bill.restaurant.name}
                  </p>
                  {bill.restaurant.legal_name &&
                    bill.restaurant.legal_name !== bill.restaurant.name && (
                      <p className="break-words text-sm text-slate-700">
                        {bill.restaurant.legal_name}
                      </p>
                    )}
                  {bill.restaurant.address && (
                    <p className="break-words text-sm text-slate-700">
                      {bill.restaurant.address}
                    </p>
                  )}
                  {bill.restaurant.gstin && (
                    <p className="break-all text-sm text-slate-700">
                      GSTIN {bill.restaurant.gstin}
                    </p>
                  )}
                  {bill.restaurant.fssai_licence_number && (
                    <p className="break-all text-sm text-slate-700">
                      FSSAI {bill.restaurant.fssai_licence_number}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={downloading}
                  className={buttonClass}
                  onClick={() => void downloadBill()}
                >
                  <Download size={16} aria-hidden="true" />{" "}
                  {downloading ? "Downloading…" : "Download PDF"}
                </button>
              </header>
              {downloadError && (
                <p role="alert" className="mt-3 text-sm text-red-800">
                  {downloadError}
                </p>
              )}
              <dl className="grid grid-cols-2 gap-3 py-4 text-sm sm:grid-cols-4">
                {bill.bill_number && (
                  <div>
                    <dt className="text-slate-600">Bill number</dt>
                    <dd className="break-words font-medium">
                      {bill.bill_number}
                    </dd>
                  </div>
                )}
                <div>
                  <dt className="text-slate-600">Order</dt>
                  <dd className="break-words font-medium">{bill.reference}</dd>
                </div>
                <div>
                  <dt className="text-slate-600">
                    {isRoom ? "Room" : "Table"}
                  </dt>
                  <dd className="break-words font-medium">
                    {bill.table_number}
                  </dd>
                </div>
                {bill.created_at && (
                  <div>
                    <dt className="text-slate-600">Date</dt>
                    <dd className="font-medium">
                      <time dateTime={bill.created_at}>
                        {new Intl.DateTimeFormat("en-IN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                          timeZone: "Asia/Kolkata",
                        }).format(new Date(bill.created_at))}
                      </time>
                    </dd>
                  </div>
                )}
              </dl>
              <table className="w-full table-fixed text-sm">
                <thead className="border-y border-slate-200 bg-slate-50">
                  <tr>
                    <th scope="col" className="px-2 py-2 text-left">
                      Item
                    </th>
                    <th
                      scope="col"
                      className="w-24 px-2 py-2 text-right sm:w-32"
                    >
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {bill.items.map((item) => (
                    <tr key={item.id}>
                      <td className="break-words px-2 py-2.5">
                        <p className="font-medium">
                          {item.name}
                          {item.variant && ` · ${item.variant}`}
                        </p>
                        <p className="text-xs text-slate-700">
                          {item.quantity} × {formatCurrency(item.unit_price)}
                        </p>
                        {item.sac_hsn && (
                          <p className="text-xs text-slate-700">
                            Tax code {item.sac_hsn}
                          </p>
                        )}
                      </td>
                      <td className="break-words px-2 py-2.5 text-right align-top font-medium tabular-nums">
                        {formatCurrency(item.line_total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <dl className="mt-3 space-y-2 border-t border-slate-200 pt-3 text-sm sm:ml-auto sm:max-w-sm">
                <AmountRow label="Subtotal before tax" amount={bill.subtotal} />
                {Number(bill.discount_total) > 0 && (
                  <AmountRow
                    label="Discount"
                    amount={-Number(bill.discount_total)}
                  />
                )}
                {bill.taxes
                  .filter((tax) => Number(tax.amount) !== 0)
                  .map((tax) => (
                    <AmountRow
                      key={`${tax.name}:${tax.rate}`}
                      label={`${tax.name} (${tax.rate}%)`}
                      amount={tax.amount}
                    />
                  ))}
                {Number(bill.extra_charge_total) !== 0 && (
                  <AmountRow
                    label="Other charges"
                    amount={bill.extra_charge_total}
                  />
                )}
                {Number(bill.tip_total) !== 0 && (
                  <AmountRow label="Tip" amount={bill.tip_total} />
                )}
                <div className="border-t border-slate-200 pt-2">
                  <AmountRow
                    label="Bill total"
                    amount={bill.grand_total}
                    emphasized
                  />
                </div>
                {Number(bill.amount_paid) > 0 && (
                  <AmountRow label="Amount paid" amount={bill.amount_paid} />
                )}
                <div className="rounded-lg bg-slate-100 px-3 py-2.5">
                  <AmountRow
                    label="Balance due"
                    amount={bill.balance_due}
                    emphasized
                  />
                </div>
              </dl>
              {bill.statutory_note && (
                <p className="mt-4 text-xs text-slate-700">
                  {bill.statutory_note}
                </p>
              )}
            </article>
            {query.isRefetchError ? (
              <div
                className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"
                role="status"
              >
                The latest balance could not be checked. Refresh before paying.{" "}
                <button
                  type="button"
                  className="min-h-11 font-semibold underline"
                  onClick={() => void query.refetch()}
                >
                  Refresh bill
                </button>
              </div>
            ) : (
              <BillPayments bill={bill} isRoom={isRoom} />
            )}
            <Link href="/thank-you" className={buttonClass}>
              Leave feedback
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
