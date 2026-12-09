import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createSiweMessage } from "viem/siwe";

const testAccount = privateKeyToAccount(generatePrivateKey());

export const testEvmAddress = testAccount.address;

export async function signInWithTestEvmWallet(auth, origin, userAgent = "Wallet browser") {
  const account = testAccount;
  const nonceResponse = await auth.handler(new Request(`${origin}/api/auth/siwe/nonce`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Origin: origin,
      "User-Agent": userAgent,
      "x-nodezuno-client-ip": "203.0.113.20",
    },
    body: "{}",
  }));
  if (!nonceResponse.ok) throw new Error(`Wallet nonce failed: ${nonceResponse.status}`);
  const { nonce } = await nonceResponse.json();
  const issuedAt = new Date();
  const message = createSiweMessage({
    address: account.address,
    chainId: 1,
    domain: new URL(origin).host,
    scheme: new URL(origin).protocol.slice(0, -1),
    nonce,
    uri: origin,
    version: "1",
    statement: "Sign in to Nodezuno. This request does not create a transaction or cost gas.",
    issuedAt,
    expirationTime: new Date(issuedAt.getTime() + 5 * 60 * 1000),
  });
  const response = await auth.handler(new Request(`${origin}/api/auth/siwe/verify`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Origin: origin,
      "User-Agent": userAgent,
      "x-nodezuno-client-ip": "203.0.113.20",
    },
    body: JSON.stringify({ message, signature: await account.signMessage({ message }) }),
  }));
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Wallet sign-in failed: ${response.status} ${body}`);
  }
  return response.headers.getSetCookie().join("; ");
}

export function cookieHeader(setCookie) {
  return setCookie.split(/,\s*(?=[^;,]+=)/).map((part) => part.split(";", 1)[0]).join("; ");
}
