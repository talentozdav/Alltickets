import { CurrencyCode } from '../types';

export interface BitcoinChainCheckResult {
  checked: boolean;
  found: boolean;
  matchesAddress: boolean;
  matchesAmount: boolean;
  confirmed: boolean;
  confirmations: number;
  detectedSats: number;
  note: string;
}

export async function fetchBtcFiatRate(currency: CurrencyCode): Promise<{ rate: number; source: string }> {
  // Primary: Coinbase public spot rates
  try {
    const res = await fetch('https://api.coinbase.com/v2/exchange-rates?currency=BTC', {
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const payload: any = await res.json();
      const rate = Number(payload?.data?.rates?.[currency]);
      if (Number.isFinite(rate) && rate > 0) {
        return { rate, source: 'coinbase' };
      }
    }
  } catch {
    // Fallback below
  }

  // Fallback: Blockchain.info public ticker
  const fallbackRes = await fetch('https://blockchain.info/ticker', {
    signal: AbortSignal.timeout(5000),
  });
  if (!fallbackRes.ok) {
    throw new Error('Exchange rate providers unavailable');
  }
  const ticker: any = await fallbackRes.json();
  const rate = Number(ticker?.[currency]?.last);
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error(`Exchange rate unavailable for ${currency}`);
  }
  return { rate, source: 'blockchain.info' };
}

export async function verifyBitcoinTransactionOnChain(
  txid: string,
  expectedAddress: string,
  expectedBtcAmount: number
): Promise<BitcoinChainCheckResult> {
  const cleanTx = txid.trim().toLowerCase();
  const expectedSats = Math.round(expectedBtcAmount * 1e8);
  const endpoints = [
    `https://mempool.space/api/tx/${encodeURIComponent(cleanTx)}`,
    `https://blockstream.info/api/tx/${encodeURIComponent(cleanTx)}`,
  ];

  let lastStatus = 0;
  for (const url of endpoints) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      lastStatus = res.status;
      if (res.status === 404) {
        return {
          checked: true,
          found: false,
          matchesAddress: false,
          matchesAmount: false,
          confirmed: false,
          confirmations: 0,
          detectedSats: 0,
          note: 'Transaction ID was not found on public Bitcoin explorers yet.',
        };
      }
      if (!res.ok) continue;

      const tx: any = await res.json();
      const outputs: any[] = Array.isArray(tx.vout) ? tx.vout : [];
      const matchingOutputs = outputs.filter(
        (v) => String(v?.scriptpubkey_address || '').trim() === expectedAddress
      );
      const detectedSats = matchingOutputs.reduce(
        (sum, v) => sum + (Number.isFinite(Number(v?.value)) ? Number(v.value) : 0),
        0
      );
      const matchesAddress = matchingOutputs.length > 0;
      const minExpectedSats = Math.floor(expectedSats * 0.985); // 1.5% tolerance for wallet rounding
      const matchesAmount = matchesAddress && detectedSats >= minExpectedSats;
      const confirmed = Boolean(tx?.status?.confirmed);
      let confirmations = confirmed ? 1 : 0;

      if (confirmed && Number.isFinite(Number(tx?.status?.block_height))) {
        try {
          const tipUrl = url.includes('mempool.space')
            ? 'https://mempool.space/api/blocks/tip/height'
            : 'https://blockstream.info/api/blocks/tip/height';
          const tipRes = await fetch(tipUrl, { signal: AbortSignal.timeout(3000) });
          if (tipRes.ok) {
            const tipHeight = Number(await tipRes.text());
            if (Number.isFinite(tipHeight) && tipHeight >= Number(tx.status.block_height)) {
              confirmations = tipHeight - Number(tx.status.block_height) + 1;
            }
          }
        } catch {
          // Keep default 1 confirmation if tip height lookup times out
        }
      }

      const note = !matchesAddress
        ? `Transaction found, but no output pays ${expectedAddress}.`
        : !matchesAmount
          ? `Found ${detectedSats} sats to ${expectedAddress}; expected at least ${minExpectedSats} sats.`
          : confirmed
            ? `Verified on-chain: ${detectedSats} sats to ${expectedAddress} (${confirmations} confirmations).`
            : `Detected in mempool: ${detectedSats} sats to ${expectedAddress} (0 confirmations yet).`;

      return {
        checked: true,
        found: true,
        matchesAddress,
        matchesAmount,
        confirmed,
        confirmations,
        detectedSats,
        note,
      };
    } catch {
      // Try next explorer
    }
  }

  return {
    checked: false,
    found: false,
    matchesAddress: false,
    matchesAmount: false,
    confirmed: false,
    confirmations: 0,
    detectedSats: 0,
    note: `Blockchain explorer check deferred (last HTTP status: ${lastStatus || 'unreachable'}). Verify manually on mempool.space before approval.`,
  };
}
