import assert from "node:assert/strict";
import { TypedDataEncoder, getBytes, id, sha256, verifyMessage } from "ethers";
import { decodeBolt11Invoice } from "../../lib/bolt11.mjs";
import { validateRegtestFullFillInvoice } from "../../lib/invoice-policy.mjs";
import { invoiceDigest } from "../../lib/lnd-rest-client.mjs";
import {
  RFQ_OFFER_TYPES, ZERO_BYTES32, buildReceivedQuoteBook, rfqDomain, selectReceivedQuote,
} from "../../lib/rfq.mjs";
import { deriveSettlementSchedule, TREE_SWAP_SETTLEMENT_POLICY_V1 as policy } from "../../lib/settlement-policy.mjs";
import { createBolt11Invoice, testBolt11Payee } from "../../tests/bolt11-fixture.mjs";
import { amounts } from "./evidence.mjs";

export function fixtureInvoice(hash, now) {
  const paymentHash = sha256(hash("fixture-proof"));
  return {
    paymentHash, expectedPayee: testBolt11Payee(), height: 900000,
    rawInvoice: createBolt11Invoice({
      amountSats: amounts.lightningSats, network: "regtest", timestamp: now,
      expirySeconds: 10800, paymentHash, paymentSecret: hash("fixture-secret"),
    }),
  };
}

export async function quote({ hash, user, solver, competitor, direction, now, invoice, contract, scenario }) {
  const { rawInvoice, paymentHash, expectedPayee, height } = invoice;
  const digest = invoiceDigest(rawInvoice);
  const reverse = direction === "lightning-to-bit";
  const request = {
    requestId: hash("request"), direction, user: user.address, beneficiary: user.address,
    chainId: 31337, verifyingContract: contract, nonce: 1n, expiresAt: now + 120,
    paymentHash: reverse ? ZERO_BYTES32 : paymentHash, invoiceDigest: reverse ? ZERO_BYTES32 : digest,
    exactBitOutputWei: reverse ? BigInt(amounts.bitWei) - BigInt(amounts.feeBitWei) : 0n,
    exactLightningOutputSats: reverse ? 0n : BigInt(amounts.lightningSats),
    maxRoutingFeeSats: 10n, maxFeeBps: 100n,
  };
  // Two local signers. The losing reverse offer commits only a synthetic invoice.
  const envelopes = await Promise.all([competitor, solver].map(async (wallet, i) => {
    const other = i === 0;
    const offer = {
      requestId: request.requestId, direction: id(direction), user: request.user, beneficiary: request.beneficiary,
      solver: wallet.address, offerId: hash("offer-" + i), offerNonce: 1n, requestNonce: request.nonce,
      paymentHash: reverse && other ? hash("other-payment") : paymentHash,
      invoiceDigest: reverse && other ? hash("other-invoice") : digest,
      grossBitAmount: BigInt(amounts.bitWei) + (other && !reverse ? 1000000000000000000n : 0n),
      feeBitAmount: BigInt(amounts.feeBitWei), lightningAmountSats: BigInt(amounts.lightningSats) + (other && reverse ? 1n : 0n),
      capacityEpoch: 1, expiresAt: request.expiresAt, maxRoutingFeeSats: 10n,
    };
    return {
      offer, receivedAt: now, source: "local-" + i,
      signature: await wallet.signTypedData(rfqDomain(request), RFQ_OFFER_TYPES, offer),
    };
  }));
  const bookAt = time => buildReceivedQuoteBook({
    request, envelopes, now: time,
    policy: { maxClockSkewSeconds: 5, maxQuoteTtlSeconds: 120, maxSourceLength: 64,
      minimumIndependentSolvers: 2, maxOffersPerRequest: 2 },
  });
  const book = bookAt(now);
  const best = book.offers[0].offer;
  const quoteDigest = TypedDataEncoder.hash(rfqDomain(request), RFQ_OFFER_TYPES, best);
  const evidence = { paymentHash, invoiceDigest: digest, quoteDigest };
  if (scenario === "quote-expired") {
    assert.throws(() => bookAt(request.expiresAt), /not enough independent valid/);
    return { evidence, rejected: true };
  }
  if (scenario === "cancel-quote") return { evidence, rejected: true };
  const { selected } = selectReceivedQuote(book, best.offerId);
  assert.equal(selected.offer.solver.toLowerCase(), solver.address.toLowerCase());
  assert.equal(best.paymentHash, paymentHash);
  assert.equal(best.invoiceDigest, digest);
  assert.equal(String(best.grossBitAmount), amounts.bitWei);
  assert.equal(String(best.feeBitAmount), amounts.feeBitWei);
  assert.equal(String(best.lightningAmountSats), amounts.lightningSats);
  const reservation = id("TreeSwap validation reservation/" + book.receiptDigest + quoteDigest);
  const approval = await user.signMessage(getBytes(reservation));
  assert.equal(verifyMessage(getBytes(reservation), approval), user.address);
  const decoded = decodeBolt11Invoice(rawInvoice, { maximumInvoiceLength: 8192 });
  assert.equal(decoded.network, "regtest");
  const validation = validateRegtestFullFillInvoice({
    now, rawInvoice, registry: { reservedPaymentHashes: [], consumedPaymentHashes: [] },
    policy: { allowHashedDescriptions: false, maxExpirySeconds: 10800, maxInvoiceLength: 8192,
      maxRouteHints: 16, maximumFinalCltvDelta: 144, minimumFinalCltvDelta: 18, minimumRemainingSeconds: 900 },
    request: {
      invoiceDigest: best.invoiceDigest, paymentHash: best.paymentHash, childIndex: null, parentIntentId: null,
      amountSats: best.lightningAmountSats + (scenario === "invoice-amount" ? 1n : 0n),
      fillAmountSats: best.lightningAmountSats, totalAmountSats: best.lightningAmountSats,
      expectedPayee: scenario === "invoice-payee" ? user.signingKey.compressedPublicKey.slice(2) : expectedPayee,
    },
  });
  if (scenario === "invoice-payee" || scenario === "invoice-amount") {
    assert.equal(validation.valid, false);
    assert.deepEqual(validation.reasons, [scenario === "invoice-payee" ? "invoice payee changed" : "invoice amount changed"]);
    return { evidence, rejected: true };
  }
  assert.equal(validation.valid, true);
  if (scenario === "cancel-invoice") return { evidence, rejected: true };
  const schedule = deriveSettlementSchedule({
    direction, nowSeconds: now, bitcoinHeight: height, policy,
    invoice: { timestamp: decoded.timestamp, expirySeconds: decoded.expirySeconds,
      minFinalCltvExpiryDelta: decoded.minFinalCltvDelta },
  });
  assert.equal(schedule.quoteExpiresAt, best.expiresAt);
  const intentDigest = id("TreeSwap validation execution/" + reservation + paymentHash + digest);
  const confirmation = await user.signMessage(getBytes(intentDigest));
  assert.equal(verifyMessage(getBytes(intentDigest), confirmation), user.address);
  const settlement = {
    settlementId: hash("settlement"), pricingId: request.requestId, direction,
    nonceAuthorityDigest: id(user.address), intentNonce: "1", intentDigest,
    paymentHash, invoiceDigest: digest, amountSats: amounts.lightningSats,
    quoteReceiptDigest: book.receiptDigest, selectedSetDigest: book.receiptDigest,
    selectedOfferId: best.offerId, capacityEpoch: 1, createdAt: now,
  };
  return { evidence, settlement, schedule };
}
